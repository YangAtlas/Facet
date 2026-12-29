import JSZip from 'jszip'
import { parseDeck, setMeta } from './markdown'
import { categories, type Category } from './templates'
import { validImagePath, readProject, referencedAssets, references, type Assets } from './assets'

export type DocumentEntry = {
  id:string
  source:string
  updated:number
  created?:number
  trashed?:boolean
  filename?:string
}

export const folders = [...categories,'未分类'] as const
export type Folder = typeof folders[number]
export type Labels = Record<Category,string>
export function folderOf(name:string):Folder {
  return folders.find(c=>c===name) ?? '未分类'
}
export function labelFor(folder:Folder,labels:Labels) {
  return folder==='未分类' ? folder : labels[folder]
}
export function readLabels():Labels {
  let custom:Partial<Labels> = {}
  try { custom = JSON.parse(localStorage.getItem('facet-folder-labels') || '{}') || {} } catch { /* Defaults work offline. */ }
  return Object.fromEntries(categories.map(c=>[c,typeof custom[c]==='string' && custom[c].trim() || c])) as Labels
}

export function presentationDate(date:string,created:number) {
  const match = /^(\d{4})\s*[-./年]\s*(\d{1,2})(?:\s*[-./月]\s*(\d{1,2}))?\s*[月日]?$/.exec(date.trim())
  if (!match) return created
  const [y,m,d] = [Number(match[1]),Number(match[2]),Number(match[3] || 1)]
  const value = new Date(y,m-1,d)
  return value.getFullYear()===y && value.getMonth()===m-1 && value.getDate()===d ? value.getTime() : created
}
export function describe(entry:DocumentEntry) {
  const deck = parseDeck(entry.source)
  const title = deck.title || deck.pages[0].title?.value || entry.filename || '未命名演示'
  const titles = deck.pages.map(page=>page.title?.value || '')
  const created = entry.created ?? entry.updated
  return {...entry, created, title, titles, category:folderOf(deck.meta.category), issue:deck.issue,
    topic:deck.meta.topic.trim(),when:presentationDate(deck.meta.date,created)}
}
export type Report = ReturnType<typeof describe>

// Keep the large image payloads separate. Listing or typing only touches the text store.
let pending:Promise<IDBDatabase> | undefined
function database() {
  if (!pending) {
    pending = new Promise<IDBDatabase>((resolve,reject)=>{
      const req = indexedDB.open('facet-reports',1)
      req.onupgradeneeded = ()=>{
        req.result.createObjectStore('reports',{keyPath:'id'})
        req.result.createObjectStore('pictures')
      }
      req.onsuccess = ()=>{
        const db = req.result
        db.onversionchange = ()=>{ db.close(); pending=undefined }
        resolve(db)
      }
      req.onerror = ()=>reject(req.error)
    })
    pending.catch(()=>{pending=undefined})
  }
  return pending
}

async function read<T>(store:string,request:(table:IDBObjectStore)=>IDBRequest):Promise<T> {
  const db = await database()
  return new Promise((resolve,reject)=>{
    const req = request(db.transaction(store).objectStore(store))
    req.onsuccess = ()=>resolve(req.result)
    req.onerror = ()=>reject(req.error)
  })
}
// Existing desktop installations stay in IndexedDB until the user explicitly
// confirms a folder. Never fall back to a second library on an I/O error.
let custom:Promise<boolean>|undefined
async function diskStore() {
  const library=globalThis.window?.facetDesktop?.library
  if (!library) return
  custom??=library.info().then(location=>location.custom).catch(e=>{custom=undefined;throw e})
  if (await custom) return library
}
export async function picturesFor(id:string) {
  const disk=await diskStore()
  return disk?disk.read({kind:'pictures',id}):read<Assets|undefined>('pictures',table=>table.get(id))
}
export async function entryFor(id:string) {
  const disk=await diskStore()
  return disk?disk.read({kind:'entry',id}):read<DocumentEntry|undefined>('reports',table=>table.get(id))
}
export async function listReports() {
  const disk=await diskStore()
  const entries = disk?await disk.read({kind:'list'}):await read<DocumentEntry[]>('reports',table=>table.getAll())
  return entries.map(describe).sort((a,b)=>b.updated-a.updated)
}
type Stored = {entry:DocumentEntry;pictures?:Assets}
export type FolderEntry=Stored & {title:string}
function folderEntry({entry,pictures}:Stored):FolderEntry {
  const {id,source,updated,created,trashed,filename}=entry
  return {title:describe(entry).title,entry:{id,source,updated,created,trashed,filename},pictures}
}
export async function copyLibrary(id:string,progress:(done:number,total:number)=>void) {
  const library=window.facetDesktop!.library
  const rows=await listReports()
  progress(0,rows.length)
  await library.begin({id,count:rows.length})
  try {
    for (const [i,entry] of rows.entries()) {
      const pictures=await picturesFor(entry.id) || {}
      await library.append({id,item:folderEntry({entry,pictures})})
      progress(i+1,rows.length)
    }
    const location=await library.finish(id)
    custom=Promise.resolve(true)
    return location
  } catch(e) {
    await library.abort(id).catch(()=>{})
    throw e
  }
}
export function writeEntry(entry:DocumentEntry,pictures?:Assets) {
  return writeBatch([{entry,pictures}])
}
async function writeBatch(batch:Stored[]) {
  const disk=await diskStore()
  if (disk) return disk.write(batch.map(folderEntry))
  const db = await database()
  return new Promise<void>((resolve,reject)=>{
    const tx = db.transaction(batch.some(item=>item.pictures) ? ['reports','pictures'] : ['reports'],'readwrite')
    tx.oncomplete = ()=>resolve()
    tx.onabort = ()=>reject(tx.error || new Error('无法保存文稿库。'))
    try {
      for (const {entry,pictures} of batch) {
        const {id,source,updated,created,trashed,filename} = entry
        tx.objectStore('reports').put({id,source,updated,created:created ?? updated,trashed,filename})
        if (pictures) tx.objectStore('pictures').put(pictures,id)
      }
    } catch (e) { tx.abort();reject(e) }
  })
}

// Validate the whole collection first. Imports always receive fresh IDs.
export async function importCollection(file:File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const docs = zip.file(/^(?:[^/\\]+\/){2,3}slides\.md$/)
  if (!docs.length || !zip.file('汇报目录.md')) throw new Error('请选择由文稿库导出的汇总 ZIP。')
  const batch:Stored[] = []
  for (const doc of docs) {
    const {source,images} = await readProject(zip,doc)
    batch.push({entry:{id:crypto.randomUUID(),source,created:doc.date.getTime(),updated:Date.now()},pictures:images})
  }
  await writeBatch(batch)
  return batch.length
}

export function topicNames(rows:Report[]) {
  let saved:string[] = []
  try {
    const list = JSON.parse(localStorage.getItem('facet-topics') || '[]')
    if (Array.isArray(list)) saved = list.filter(s=>typeof s==='string')
  } catch { /* Materialized topics are also discoverable from the documents. */ }
  return [...new Set([...saved,...rows.map(row=>row.topic)].filter(Boolean))]
}
export async function renameTopic(rows:Report[],from:string,to:string) {
  const changes = rows.filter(row=>row.topic===from)
  if (changes.some(row=>row.issue)) throw new Error('请先修复此课题中未闭合的 Markdown，再修改课题名。')
  const batch = changes.map(row=>({entry:{...row,source:setMeta(parseDeck(row.source),'topic',to)}}))
  if (batch.length) await writeBatch(batch)
  return batch.map(r=>describe(r.entry))
}

function pathPart(name:string) {
  const safe = name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^[. ]+|[. ]+$/g,'')
  return Array.from(safe).slice(0,70).join('').trim() || '未命名'
}
function plain(text:string) {
  return text.replace(/[\r\n]/g,' ').replace(/[\\[\]<>*_!]/g,'\\$&')
}

// A portable collection has one folder per report, so repeated names and image paths are safe.
export async function collection(entries:Report[],labels:Labels,load=picturesFor) {
  const reports = entries.filter(r=>!r.trashed)
  const zip = new JSZip()
  const lines = ['# 汇报目录','',reports.length+' 份文稿 · '+reports.reduce((n,r)=>n+r.titles.length,0)+' 页','']
  const topics = [...new Set(reports.map(r=>r.topic))]
  for (const [n,topic] of topics.entries()) {
    const group = reports.filter(r=>r.topic===topic).sort((a,b)=>a.when-b.when)
    const root = (n+1)+' '+pathPart(topic||'未归档')+'/'
    lines.push('## '+plain(topic || '未归档'),'')
    for (const [i,doc] of group.entries()) {
      const name = labelFor(doc.category,labels)
      const dir = root+(folders.indexOf(doc.category)+1)+' '+pathPart(name)+'/'+String(i+1).padStart(2,'0')+' '+pathPart(doc.title)+'/'
      const md = dir+'slides.md'
      zip.file(md,doc.source,{date:new Date(doc.created)})
      const path = encodeURI(md).replace(/[()#]/g,c=>'%'+c.charCodeAt(0).toString(16))
      lines.push('### ['+plain(doc.title)+']('+path+')','',new Date(doc.when).toLocaleDateString('zh-CN')+' · '+plain(name)+' · '+doc.titles.length+' 页','')
      doc.titles.forEach((title,n)=>lines.push((n+1)+'. '+plain(title || '未命名页')))
      const refs = references(parseDeck(doc.source))
      if (refs.size) {
        const images = referencedAssets(refs,await load(doc.id) || {})
        for (const key of refs.keys()) {
          const data = images[key]
          if (!data || !validImagePath(key)) {
            lines.push('','> 图片待关联　'+plain(key))
            continue
          }
          zip.file(dir+key,data.slice(data.indexOf(',')+1),{base64:true})
        }
      }
      lines.push('')
    }
  }
  zip.file('汇报目录.md',lines.join('\n'))
  return zip.generateAsync({type:'uint8array'})
}
