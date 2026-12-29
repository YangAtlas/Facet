import {randomUUID} from 'node:crypto'
import {appendBlock,linkedCover,normalizeEol,pageAction,parseDeck,patch,setHeading,setName,setSlideOptions,slice,type Deck} from '../slides/markdown'
import {orderedPages} from '../slides/chapters'
import {scaledBlock,formatBlock} from '../slides/scale'

export const limit=4*1024*1024
export function parse(source:string) {
  if (source.includes('\0') || Buffer.byteLength(source)>limit) throw new Error('文稿必须是 4 MB 以内的 UTF-8 文本。')
  const deck=parseDeck(source)
  if (deck.issue) throw new Error(deck.issue)
  return deck
}

export function indexOfPage(value:unknown,count:number,what='页码') {
  if(typeof value!=='number' || !Number.isInteger(value) || value<1 || value>count)
    throw new Error(what+'超出范围，编号从 1 开始。')
  return value-1
}

const fields:Record<string,string[]>={
  title:['text'],chapter:['text'],notes:['text'],comment:['text','block','author'],
  append:['markdown'],replace:['block','markdown'],insert:['text'],move:['to'],
}
function one(deck:Deck,operation:unknown):Deck {
  if(!operation || typeof operation!=='object') throw new Error('需要操作对象。')
  const item=operation as Record<string,unknown>
  const {op,text,markdown,author}=item
  if(typeof op!=='string'||!Object.hasOwn(fields,op)) throw new Error('未知操作。')
  for(const field of Object.keys(item)) {
    if(!['op','page',...fields[op]].includes(field)) throw new Error('不支持字段 '+field)
  }
  const {pages,source,eol}=deck
  const i=indexOfPage(item.page,pages.length)
  const page=pages[i]
  if(op==='move'){
    const target=indexOfPage(item.to,pages.length)
    const order=pages.map((_,n)=>n)
    order.splice(target,0,...order.splice(i,1))
    return parse(orderedPages(deck,order,target).source)
  }
  if(op==='append'||op==='replace'){
    if(typeof markdown!=='string'||!markdown.trim()) throw new Error('需要单个 Markdown 组件。')
    const raw=normalizeEol(markdown.replace(/[\r\n]+$/,''),eol)
    const part=parse(raw)
    const single=part.pages[0].blocks
    if(part.pages.length!==1 || single.length!==1 || slice(raw,single[0])!==raw || scaledBlock(raw).body!==raw)
      throw new Error('每次只写一个组件，标题、分页和布局请单独处理。')
    let next:string
    if(op==='append') next=appendBlock(deck,page,raw).source
    else {
      const span=page.blocks[indexOfPage(item.block,page.blocks.length,'组件编号')]
      const before=scaledBlock(slice(source,span))
      // Keep the existing layout and review anchor exactly as written.
      next=patch(source,{start:span.start,end:span.start+before.body.length},raw)
    }
    const result=parse(next)
    if(result.pages.length!==pages.length || result.pages[i].blocks.length!==page.blocks.length+Number(op==='append'))
      throw new Error('组件改变了文稿结构。')
    return result
  }
  if(typeof text!=='string') throw new Error('需要 text 字段。')
  if(op==='notes') return parse(setSlideOptions(deck,[i],{notes:text}))
  if(op==='comment'){
    if(!text.trim() || text.length>2000 || (author!==undefined && (typeof author!=='string'||author.length>50)))
      throw new Error('批注需要 1 至 2000 字，署名最多 50 字。')
    let target:string|undefined
    if(item.block!==undefined) {
      const span=page.blocks[indexOfPage(item.block,page.blocks.length,'组件编号')]
      const block=scaledBlock(slice(source,span))
      target=block.anchor||randomUUID()
      if(!block.anchor) deck=parse(patch(source,span,formatBlock(block.body,{...block,anchor:target},eol)))
    }
    const review={id:randomUUID(),target,created:Date.now(),text,author:typeof author==='string'&&author.trim()||'AI'}
    return parse(setSlideOptions(deck,[i],{comments:[review,...(page.options?.comments||[])]}))
  }
  if(/[\r\n]/.test(text)) throw new Error('标题只能有一行。')
  if(op==='insert'){
    const inserted=parse(pageAction(deck,i,'insert').source)
    return parse(setHeading(inserted,inserted.pages[i+1],'title',text))
  }
  return parse(op==='title'&&i===0&&linkedCover(deck)?setName(deck,text):
    setHeading(deck,page,op==='title'?'title':'chapter',text))
}

export function apply(deck:Deck,changes:unknown) {
  if(!Array.isArray(changes)||!changes.length) throw new Error('修改文件应为非空 JSON 数组。')
  for(const [n,change] of changes.entries()){
    try {deck=one(deck,change)}
    catch(e){throw new Error('第 '+(n+1)+' 项修改失败，'+(e as Error).message)}
  }
  return deck
}
