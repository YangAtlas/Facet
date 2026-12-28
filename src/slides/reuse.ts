import { Marked } from 'marked'
import { imageBytes, imageKey, libraryBytes, references, total, single, type Assets } from './assets'
import { normalizeEol, parseDeck, slice, type Deck, type Page } from './markdown'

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
    output+=text.slice(start,pos)+key.split('/').map(encodeURIComponent).join('/')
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
  const added:Assets={}
  const reserved=new Set([...Object.keys(images),...references(target).keys()].map(canonical))
  const byContent=new Map(Object.entries(images).map(([key,value])=>[value,key]))
  const {source,eol}=target
  let bytes=libraryBytes(images)
  const at=target.pages[after].end
  let prefix=source.slice(0,at)
  let suffix=source.slice(at)
  const home=target.pages[after].section
  let section=home
  const expected:string[][]=[]
  for (const copy of selection) {
    const {deck,index}=copy
    const page=deck.pages[index]
    if (!topic || topic!==deck.meta.topic.trim()) throw new Error('只能复用同一课题的页面。')
    if (!page || deck.issue) throw new Error('来源文稿无法解析，请先检查原稿。')
    const paths=new Map<string,string>()
    const refs=pageReferences(deck,page)
    for (const key of refs) {
      const value=copy.images[key]
      if (!imageKey(key) || !value || !/^data:image\/(png|jpeg|webp);base64,/.test(value)) {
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
