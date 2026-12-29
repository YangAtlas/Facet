import { Marked } from 'marked'
import { imageBytes, imageHref, imageKey, validImagePath, libraryBytes, references, total, single, type Assets } from './assets'
import { pageFlow, rowAt } from './flow'
import { scaledBlock, formatBlock, position, surfaceHeight, surfaceWidth } from './scale'
import { appendBlock, normalizeEol, parseDeck, slice, type Deck, type Page } from './markdown'

export type PageCopy = {deck:Deck; index:number; images:Assets}
const lexer=new Marked()
const canonical=(key:string)=>key.normalize('NFC').toLowerCase()

export function pageReferences(deck:Deck,page:Page) {
  return Array.from(references({...deck,pages:[page]}).keys())
}

// Only edit image destinations, never ordinary text, code examples, alt text or credits.
function remapImages(raw:string,paths:Map<string,string>) {
  if (!paths.size || !raw.includes('![')) return raw
  const text=normalizeEol(raw,'\n')
  let cursor=0, start=0, output=''
  lexer.walkTokens(lexer.lexer(text),token=>{
    if (!['image','codespan','code','html','escape'].includes(token.type)) return
    const at=text.indexOf(token.raw,cursor)
    if (at<0) return
    cursor=at+token.raw.length
    if (token.type!=='image') return
    const key=paths.get(imageKey(token.href))
    if (!key) return
    const match=/^!\[(?:\\.|[^\]\\])*\]\(\s*<?/.exec(token.raw)
    if (!match || !token.raw.startsWith(token.href,match[0].length)) {
      throw new Error('无法安全更新图片路径，请检查原页中的图片链接。')
    }
    const pos=at+match[0].length
    output+=text.slice(start,pos)+imageHref(key)
    start=pos+token.href.length
  })
  return output+text.slice(start)
}

function copyBody({deck,index}:PageCopy,paths:Map<string,string>,eol:string) {
  const page=deck.pages[index]
  let at=page.start, body=''
  for (const span of page.blocks) {
    body+=deck.source.slice(at,span.start)+remapImages(slice(deck.source,span),paths)
    at=span.end
  }
  return normalizeEol(body+deck.source.slice(at,page.end),eol)
}

function chapter(label:string,eol:string) {
  return (label?'# '+label:'#')+eol
}

// Prepare the entire batch before modifying the current deck or its asset store.
export function copyPages(target:Deck,after:number,images:Assets,selection:PageCopy[]) {
  if (target.issue || !target.pages[after] || !selection.length) throw new Error('请先确认当前页和文稿格式。')
  const topic=target.meta.topic.trim()
  if (selection.some(({deck})=>!topic || topic!==deck.meta.topic.trim())) throw new Error('只能复用同一课题的页面。')
  return insertPages(target,after,images,selection)
}

function imageTransfer(target:Deck,images:Assets) {
  const added:Assets={}
  const reserved=new Set([...Object.keys(images),...references(target).keys()].map(canonical))
  const byContent=new Map(Object.entries(images).map(([key,value])=>[value,key]))
  let bytes=libraryBytes(images)
  function prepare(refs:string[],assets:Assets,index:number) {
    const paths=new Map<string,string>()
    for (const key of refs) {
      const value=assets[key]
      if (!validImagePath(key) || !value || !/^data:image\/(png|jpeg|webp);base64,/.test(value)) {
        throw new Error('第 '+(index+1)+' 页缺少可用图片「'+key+'」，请先在原稿中重新关联。')
      }
      let dest=byContent.get(value)
      if (!dest) {
        const size=imageBytes(value)
        bytes+=size
        if (size>single || bytes>total) throw new Error('图片超过单张 16 MB 或合计 64 MB 的限制，请减少选页。')
        dest=key
        if (reserved.has(canonical(key))) {
          const dot=key.lastIndexOf('.')
          const stem=key.slice(key.lastIndexOf('/')+1,dot).replace(/[^\p{L}\p{N}_-]+/gu,'-').slice(0,54) || 'figure'
          let n=2
          do { dest='assets/'+stem+'-'+(n++)+key.slice(dot) } while (reserved.has(canonical(dest)))
        }
        reserved.add(canonical(dest))
        added[dest]=value
        byContent.set(value,dest)
      }
      if (dest!==key) paths.set(key,dest)
    }
    return paths
  }
  return {added,prepare}
}

function insertPages(target:Deck,after:number,images:Assets,selection:PageCopy[]) {
  const {added,prepare}=imageTransfer(target,images)
  const {source,eol}=target
  const at=target.pages[after].end
  let prefix=source.slice(0,at)
  let suffix=source.slice(at)
  const home=target.pages[after].section
  let section=home
  const expected:string[][]=[]
  for (const copy of selection) {
    const {deck,index}=copy
    const page=deck.pages[index]
    if (!page || deck.issue) throw new Error('来源文稿无法解析，请先检查原稿。')
    const refs=pageReferences(deck,page)
    const paths=prepare(refs,copy.images,index)
    expected.push(refs.map(key=>paths.get(key) || key))
    let body=copyBody(copy,paths,eol)
    const next=page.chapter ? page.section : page.section || home
    if (!page.chapter && next!==section) body=chapter(next,eol)+body
    section=next
    if (prefix && !prefix.endsWith('\n') && prefix!=='\uFEFF') prefix+=eol
    prefix+='---'+eol+body
    if (!prefix.endsWith('\n')) prefix+=eol
  }
  // Restore the target's inherited section after the inserted range.
  const following=target.pages[after+1]
  if (following && !following.chapter && following.section!==section) {
    const boundary=following.start-at
    suffix=suffix.slice(0,boundary)+chapter(following.section,eol)+suffix.slice(boundary)
  }
  const next=prefix+suffix
  if (new TextEncoder().encode(next).length>4*1024*1024) throw new Error('插入后文稿将超过 4 MB，请减少选页。')
  const checked=parseDeck(next)
  if (checked.issue || checked.pages.length!==target.pages.length+selection.length)
    throw new Error('页面边界不完整，已取消插入。请检查原稿的 Markdown。')
  expected.forEach((keys,i)=>{
    const actual=new Set(pageReferences(checked,checked.pages[after+1+i]))
    if (actual.size!==new Set(keys).size || keys.some(key=>!actual.has(key))) throw new Error('图片路径检查失败，已取消插入。')
  })
  return {source:next,index:after+1,added}
}

export type Clip = {text:string; images:Assets; index:number} & (
  {kind:'page'; deck:Deck; indices:number[]} | {kind:'block'; refs:string[]; parts:string[]}
)

// A clipboard snapshot is explicit and may cross topic boundaries. Never keep
// unrelated image payloads alive after the source tab is closed.
export function capture(deck:Deck,index:number,images:Assets,block?:number,selection?:number[]):Clip {
  const page=deck.pages[index]
  const indices=[...new Set(selection || [block ?? index])].sort((a,b)=>a-b)
  if (deck.issue || !page || !indices.length || indices.some(i=>!(block===undefined?deck.pages[i]:page.blocks[i])))
    throw new Error('请先确认文稿格式和选中内容。')
  const refs=block===undefined ? [...new Set(indices.flatMap(i=>pageReferences(deck,deck.pages[i])))]
    : pageReferences(deck,{...page,blocks:indices.map(i=>page.blocks[i])})
  const media:Assets={}
  for (const key of refs) {
    if (!validImagePath(key) || !images[key]) throw new Error('缺少图片「'+key+'」，请先在原稿中重新关联。')
    media[key]=images[key]
  }
  if (block===undefined) {
    // Page settings travel with the internal snapshot. Keep speaker notes
    // out of plain text pasted into another application.
    const text=indices.map(i=>{
      const p=deck.pages[i]
      const marker=p.optionsLine
      return marker ? deck.source.slice(p.start,marker.start)+deck.source.slice(marker.end,p.end) : slice(deck.source,p)
    }).join(deck.eol+'---'+deck.eol)
    return {kind:'page',deck,index,indices,images:media,text}
  }
  const parts=indices.map(i=>{
    const raw=slice(deck.source,page.blocks[i])
    const style=scaledBlock(raw)
    // The review belongs to the source component, not to the new copy.
    style.anchor=undefined
    if (style.split && !indices.includes(i-1)) style.split=undefined
    if (indices.length===1) style.group=undefined
    return formatBlock(style.body,style,deck.eol)
  })
  return {kind:'block',text:parts.join(deck.eol+deck.eol),parts,index,images:media,refs}
}

export function pasteClip(target:Deck,index:number,images:Assets,clip:Clip,block=-1) {
  const page=target.pages[index]
  if (!page || target.issue) throw new Error('请先确认当前页和文稿格式。')
  if (clip.kind==='page') {
    const copies=clip.indices.map(i=>({deck:clip.deck,index:i,images:clip.images}))
    return {...insertPages(target,index,images,copies),editing:undefined,indices:copies.map((_,i)=>index+1+i)}
  }
  const {added,prepare}=imageTransfer(target,images)
  const paths=prepare(clip.refs,clip.images,clip.index)
  const groups=new Map<string,string>()
  const existing=pageFlow(target,page).blocks
  const styles=clip.parts.map(scaledBlock)
  const floating=styles.filter(b=>b.free)
  const overlaps=floating.length && floating.every(({free:p})=>
    existing.some(b=>b.free && b.free.x===p!.x && b.free.y===p!.y))
  // Offset duplicates as a unit, even when only one member is near an edge.
  const dx=overlaps?Math.min(18,...floating.map(b=>surfaceWidth-b.free!.x-b.free!.w)):0
  const dy=overlaps?Math.max(0,Math.min(18,...floating.map(b=>surfaceHeight-b.free!.y-(b.height || 64)))):0
  const parts=styles.map(style=>{
    if (style.group) {
      if (!groups.has(style.group)) groups.set(style.group,crypto.randomUUID())
      style.group=groups.get(style.group)
    }
    const pos=style.free
    if (pos) style.free=position(pos.x+dx,pos.y+dy,pos.w)
    return formatBlock(normalizeEol(remapImages(style.body,paths),target.eol),style,target.eol)
  })
  const text=parts.join(target.eol+target.eol)
  const row=block>=0 && rowAt(pageFlow(target,page),block)
  const at=row ? row.start+(row.split?2:1) : page.blocks.length
  const following=page.blocks[at]
  const source=following
    ? target.source.slice(0,following.start)+text+target.eol+target.eol+target.source.slice(following.start)
    : appendBlock(target,page,text).source
  if (new TextEncoder().encode(source).length>4*1024*1024) throw new Error('粘贴后文稿将超过 4 MB。')
  const checked=parseDeck(source)
  const result=checked.pages[index]
  const editing=result?.blocks[at]
  if (checked.issue || checked.pages.length!==target.pages.length || !editing ||
      result.blocks.length!==page.blocks.length+parts.length || parts.some((part,i)=>slice(source,result.blocks[at+i])!==part))
    throw new Error('无法单独插入此组件，请检查 Markdown 边界。')
  const actual=new Set(pageReferences(checked,{...result,blocks:result.blocks.slice(at,at+parts.length)}))
  const expected=new Set(clip.refs.map(key=>paths.get(key)||key))
  if (actual.size!==expected.size || [...expected].some(key=>!actual.has(key)))
    throw new Error('组件图片路径检查失败，已取消粘贴。')
  return {source,index,added,editing,indices:parts.map((_,i)=>at+i)}
}
