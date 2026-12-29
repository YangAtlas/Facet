import JSZip from 'jszip'
import { Marked } from 'marked'
import { type Deck, slice } from './markdown'

export type Assets = Record<string,string>
export function imageBytes(src:string) {
  const length = src.length - src.indexOf(',') - 1
  return length * 3 / 4 - (src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0)
}
export function libraryBytes(images:Assets) {
  return Object.values(images).reduce((n,src) => n + imageBytes(src), 0)
}
export const single = 16 * 1024 * 1024
export const total = 64 * 1024 * 1024
const lexer = new Marked()

async function decodable(src:string) {
  const img = new Image()
  img.src = src
  try { await img.decode(); return true } catch { return false }
}

// Treat truncated files and files beyond the remaining budget as missing references.
export async function linkedImages(result:Assets, existing:Assets = {}) {
  if (result.error) throw new Error(result.error)
  const loaded:Assets = {}
  let remaining = total - libraryBytes(existing)
  for (const [key,src] of Object.entries(result)) {
    const size = imageBytes(src)
    if (size > remaining || !await decodable(src)) continue
    remaining -= size
    loaded[key] = src
  }
  return loaded
}

// Only Markdown destinations are URI-encoded. Disk, ZIP and clipboard
// keys are literal relative paths and may contain a percent sign.
export function validImagePath(key:string) {
  return !/[\\:\0-\x1f]/.test(key) && /\.(png|jpe?g|webp)$/i.test(key) &&
    !key.split('/').some(p=>!p || p.startsWith('.') || /[. ]$/.test(p))
}

export function imageHref(key:string) {
  return key.split('/').map(encodeURIComponent).join('/').replace(/\(/g,'%28').replace(/\)/g,'%29')
}

export function imageKey(href: string) {
  try {
    const key = decodeURIComponent(href.replace(/%(?![\da-f]{2})/gi,'%25')).replace(/^\.\//, '')
    return validImagePath(key) ? key : ''
  } catch { return '' }
}

export function references(deck: Deck) {
  const refs = new Map<string, number[]>()
  deck.pages.forEach((page,i) => {
    for (const block of page.blocks) {
      const raw = slice(deck.source, block)
      if (!raw.includes('![')) continue
      try {
        lexer.walkTokens(lexer.lexer(raw), t => {
          if (t.type !== 'image') return
          const key = imageKey(t.href) || t.href
          const uses = refs.get(key) || []
          uses.push(i + 1)
          refs.set(key,uses)
        })
      } catch { /* Malformed Markdown remains available in source view. */ }
    }
  })
  return refs
}

export function referencedAssets(refs: Map<string,number[]>, images: Assets) {
  return Object.fromEntries([...refs.keys()].filter(k => Object.hasOwn(images,k)).map(k => [k,images[k]]))
}

export function figureLink(key: string, caption = '', credit = '') {
  const path = imageHref(key)
  return '![' + caption.replace(/([\\[\]])/g, '\\$1') + '](' + path +
    (credit ? ' "' + credit.replace(/(["\\])/g, '\\$1') + '"' : '') + ')'
}

// Fractions of the original raster in ten-thousandths. Image bytes never change.
export type Crop={x:number;y:number;w:number;h:number}
export function cropComment(crop?:Crop) {
  return crop?'\n<!-- facet-crop: '+[crop.x,crop.y,crop.w,crop.h].join(' ')+' -->':''
}
export type ImageFrame={w:number;h:number}
export function frameComment(frame?:ImageFrame) {
  return frame?'\n<!-- facet-frame: '+frame.w+' '+frame.h+' -->':''
}
export function figureFields(raw: string) {
  const mark=/\n<!-- facet-crop: (\d{1,5}) (\d{1,5}) (\d{1,5}) (\d{1,5}) -->$/.exec(raw)
  let crop:Crop|undefined
  if (mark) {
    const [x,y,w,h]=mark.slice(1).map(Number)
    if (!w || !h || x+w>10000 || y+h>10000) return
    crop={x,y,w,h}
    raw=raw.slice(0,mark.index)
  }
  const fixed=/\n<!-- facet-frame: ([1-9]\d{0,6}) ([1-9]\d{0,6}) -->$/.exec(raw)
  if (fixed) raw=raw.slice(0,fixed.index)
  const match = /^!\[((?:\\.|[^\]\\])*)\]\((\S+?)(?: "((?:\\.|[^"\\])*)")?\)(?:\n<!-- width:(\d+) -->)?$/.exec(raw)
  if (!match) return
  const key = imageKey(match[2])
  if (!key) return
  return { key, crop, ...(fixed?{frame:{w:+fixed[1],h:+fixed[2]}}:{}),
    caption:match[1].replace(/\\(.)/g,'$1'), credit:(match[3] || '').replace(/\\(.)/g,'$1'),
    width: Math.min(100,Math.max(25,Number(match[4]) || 100)) }
}

export async function raster(blob: Blob) {
  if (blob.size > single) throw new Error('单张图片不能超过 16 MB。')
  const header = new Uint8Array(await blob.slice(0,12).arrayBuffer())
  const bytes = String.fromCharCode(...header)
  const ext = bytes.startsWith('\x89PNG\r\n\x1a\n') ? 'png' : bytes.startsWith('\xff\xd8\xff') ? 'jpg'
    : bytes.startsWith('RIFF') && bytes.slice(8) === 'WEBP' ? 'webp' : ''
  if (!ext) throw new Error('请选择 PNG、JPEG 或 WebP 图片。')
  const src = await new Promise<string>((resolve,reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob.slice(0,blob.size,'image/' + (ext === 'jpg' ? 'jpeg' : ext)))
  })
  if (!await decodable(src)) throw new Error('图片解码失败，请检查文件。')
  return {src, ext}
}

export async function addRaster(images: Assets, file: File, relink?: string) {
  const {src,ext} = await raster(file)
  const existing = Object.keys(images).find(k => images[k] === src)
  if (existing && !relink) return {images,key:existing}
  if (relink && (!validImagePath(relink) || relink.toLowerCase().replace(/\.jpeg$/,'.jpg').split('.').pop() !== ext)) {
    throw new Error('请使用与原路径扩展名相同的图片，或在组件中更换图片。')
  }
  const stem = file.name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0,54) || 'figure'
  const key = relink || 'assets/' + stem + '-' + crypto.randomUUID().slice(0,8) + '.' + ext
  const next = {...images,[key]:src}
  if (libraryBytes(next) > total) throw new Error('图片库超过 64 MB，请压缩图片后重试。')
  return {images:next,key}
}

export async function bundle(name:string, source:string, images:Assets) {
  const zip = new JSZip()
  zip.file(name + '.md',source)
  for (const [key,src] of Object.entries(images)) {
    if (!validImagePath(key)) throw new Error('资源路径无效。')
    zip.file(key,src.slice(src.indexOf(',')+1),{base64:true})
  }
  return zip.generateAsync({type:'uint8array'})
}

function readEntry(entry:JSZip.JSZipObject, limit:number):Promise<Uint8Array<ArrayBuffer>> {
  return new Promise((resolve,reject) => {
    const chunks:Uint8Array[] = []
    let size = 0
    // JSZip's browser stream is available on entries, but omitted by its public declarations.
    const item = entry as JSZip.JSZipObject & {internalStream(type:'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>}
    const stream = item.internalStream('uint8array')
    stream.on('data',chunk => {
      size += chunk.length
      if (size > limit) {
        stream.pause()
        reject(new Error('文稿或图片超过大小限制。'))
      } else chunks.push(chunk)
    })
    stream.on('error',reject)
    stream.on('end',() => {
      const data = new Uint8Array(size)
      let at = 0
      for (const chunk of chunks) { data.set(chunk,at); at+=chunk.length }
      resolve(data)
    })
    stream.resume()
  })
}

export async function openBundle(file:File) {
  if (file.size > total + 5 * 1024 * 1024) throw new Error('项目包过大。')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const docs = Object.values(zip.files).filter(entry => !entry.dir && /^[^/\\]+\.(md|markdown)$/i.test(entry.name))
  if (docs.length !== 1) throw new Error('项目包根目录应有一份 Markdown 文稿。')
  return readProject(zip,docs[0])
}

export async function readProject(zip:JSZip,doc:JSZip.JSZipObject) {
  if (doc.unsafeOriginalName && doc.unsafeOriginalName!==doc.name) throw new Error('项目路径无效。')
  const prefix = doc.name.slice(0,doc.name.lastIndexOf('/')+1)
  const source = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await readEntry(doc,4*1024*1024))
  if (source.includes('\0')) throw new Error('请选择 UTF-8 文本文件。')
  const images: Assets = {}
  let remaining = total
  for (const item of Object.values(zip.files)) {
    if (item.dir || !item.name.startsWith(prefix) || (item.unsafeOriginalName && item.name !== item.unsafeOriginalName)) continue
    const path = item.name.slice(prefix.length)
    if (!validImagePath(path)) continue
    const bytes = await readEntry(item,Math.min(remaining,single))
    remaining -= bytes.length
    const {src,ext} = await raster(new Blob([bytes]))
    if (!item.name.toLowerCase().replace(/\.jpeg$/,'.jpg').endsWith('.'+ext)) throw new Error('图片格式与文件名不符。')
    images[path] = src
  }
  return {name:doc.name.slice(prefix.length),source,images}
}

// Recover the single-draft image store used before the multi-report library.
export async function draftImages(project:string):Promise<Assets> {
  return new Promise((resolve,reject) => {
    const open = indexedDB.open('facet-slide-images',1)
    open.onupgradeneeded = () => open.result.createObjectStore('draft')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      const tx = db.transaction('draft','readonly')
      const table = tx.objectStore('draft')
      const req = table.get('latest')
      tx.oncomplete = () => { db.close(); resolve(req.result?.project === project ? req.result.images : {}) }
      tx.onabort = () => { db.close(); reject(tx.error) }
    }
  })
}
