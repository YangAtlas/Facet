import {orderedPages} from './chapters'
import {normalizeEol, patch, slice, type Deck, type Page} from './markdown'
import {clamp,columnWidth,constrain,formatBlock,maxHeight,minHeight,maxScale,minScale,position,scaledBlock,
  surfaceHeight,surfaceWidth,widthOf,type Position,type StyledBlock,type BlockStyle} from './scale'
import {directive,group} from './catalog'
import {accentValue} from './symbols'
import {figureFields} from './assets'

export type Geometry=Position & {h:number}
export type Boxes=Map<number,Geometry>

export function measure(surface:HTMLElement,ids:number[]):Boxes {
  const rect=surface.getBoundingClientRect()
  const scale=surfaceWidth/rect.width
  const sizes:Boxes=new Map()
  for (const id of ids) {
    const el=surface.querySelector<HTMLElement>('[data-block-index="'+id+'"]')!
    const r=el.getBoundingClientRect()
    const h=Math.ceil(r.height*scale)
    const x=(r.left-rect.left)*scale+surface.scrollLeft
    const y=(r.top-rect.top)*scale+surface.scrollTop
    sizes.set(id,{...position(x,Math.min(y,surfaceHeight-h),r.width*scale),h})
  }
  return sizes
}
export function bounds(sizes:Boxes) {
  const boxes=[...sizes.values()]
  const x=Math.min(...boxes.map(b=>b.x)),y=Math.min(...boxes.map(b=>b.y))
  const w=Math.max(...boxes.map(b=>b.x+b.w))-x
  const h=Math.max(...boxes.map(b=>b.y+b.h))-y
  return {x,y,w,h}
}
export function distance(sizes:Boxes,dx:number,dy:number) {
  const {x,y,w,h}=bounds(sizes)
  return {dx:clamp(dx,-x,surfaceWidth-w-x),dy:clamp(dy,-y,surfaceHeight-h-y)}
}
export function members(blocks:StyledBlock[],i:number) {
  const id=blocks[i]?.group
  return id ? blocks.flatMap((b,n)=>b.group===id?[n]:[]) : [i]
}
export function range(a:number,b:number) {
  return Array.from({length:Math.abs(b-a)+1},(_,i)=>Math.min(a,b)+i)
}
export function toggle(ids:number[],clicked:number[]) {
  const next=new Set(ids)
  const remove=clicked.every(i=>next.has(i))
  clicked.forEach(i=>remove?next.delete(i):next.add(i))
  return [...next].sort((a,b)=>a-b)
}

// Patch each original span once, from the end so other offsets remain valid.
export function revise(deck:Deck,page:Page,ids:number[],update:(block:StyledBlock,i:number)=>StyledBlock|null) {
  let source=deck.source
  for (const i of [...new Set(ids)].sort((a,b)=>b-a)) {
    const span=page.blocks[i]
    const value=update(scaledBlock(slice(deck.source,span)),i)
    source=patch(source,span,value?formatBlock(value.body,value,deck.eol):'')
  }
  return source
}
export function deleteBlocks(deck:Deck,page:Page,ids:number[]) {
  const selected=new Set(ids)
  const affected=page.blocks.flatMap((span,i)=>selected.has(i) || (selected.has(i-1) && scaledBlock(slice(deck.source,span)).split) ? [i] : [])
  return revise(deck,page,affected,(block,i)=>selected.has(i)?null:{...block,split:undefined})
}
export function resizeStyle(block:StyledBlock,changes:Partial<BlockStyle>) {
  if (!block.free || !('width' in changes)) return {...block,...changes}
  const {width,...others}=changes
  const {x,y}=block.free
  const w=(width ?? Math.min(changes.percent ?? 100,100))*columnWidth/100
  return {...block,...others,free:position(x,y,w)}
}
export function scaleFactor(sizes:Boxes,blocks:StyledBlock[],request:number) {
  const {x,y,w,h}=bounds(sizes)
  let low=0,high=Math.min((surfaceWidth-x)/w,(surfaceHeight-y)/h)
  for (const [id,box] of sizes) {
    const {percent,height}=blocks[id]
    low=Math.max(low,minScale/percent,24/box.w,height?minHeight/height:0)
    high=Math.min(high,maxScale/percent,height?maxHeight/height:Infinity)
  }
  return Math.max(low,Math.min(high,request))
}

// Preserve a split only when both neighbours travel together.
export function reorderBlocks(deck:Deck,page:Page,ids:number[],direction:number) {
  const selected=new Set(ids)
  const order=page.blocks.map((_,i)=>i).filter(i=>!selected.has(i))
  const at=direction<0 ? ids[0]-1 : ids[ids.length-1]-ids.length+2
  if (at<0 || at>order.length) return
  order.splice(at,0,...ids)
  let source=deck.source
  for (let i=order.length-1;i>=0;i--) {
    const original=order[i]
    const raw=slice(deck.source,page.blocks[original])
    const block=scaledBlock(raw)
    const paired=block.split && order[i-1]===original-1
    source=patch(source,page.blocks[i],block.split && !paired?
      formatBlock(block.body,{...block,split:undefined},deck.eol):raw)
  }
  return {source,ids:range(at,at+ids.length-1)}
}

export function transform(deck:Deck,page:Page,sizes:Boxes,dx:number,dy:number,scale=1) {
  const {x,y}=bounds(sizes)
  const delta=distance(sizes,dx,dy)
  const factor=scale===1?1:scaleFactor(sizes,page.blocks.map(span=>scaledBlock(slice(deck.source,span))),scale)
  return revise(deck,page,[...sizes.keys()],(block,i)=>{
    const box=sizes.get(i)!
    const free=position(x+(box.x-x)*factor+delta.dx,y+(box.y-y)*factor+delta.dy,box.w*factor)
    return factor===1?{...block,free}:{...block,free,percent:constrain(block.percent*factor),
      height:block.height?clamp(block.height*factor,minHeight,maxHeight):undefined}
  })
}

export function takeFormat(block:StyledBlock) {
  const raw=normalizeEol(block.body,'\n')
  const info=directive(raw)
  return {align:block.align,width:block.free?widthOf(block):block.width,height:block.height,percent:block.percent,
    accent:info?.kind==='card'?accentValue(info.parts[2]):undefined,
    figureWidth:figureFields(raw)?.width}
}
export function paint(block:StyledBlock,style:ReturnType<typeof takeFormat>,eol:string) {
  const {accent,figureWidth,...layout}=style
  const next=resizeStyle(block,layout)
  const raw=normalizeEol(block.body,'\n')
  const info=directive(raw)
  if (accent && info?.kind==='card') {
    const parts=info.parts.slice()
    parts[2]=accent
    next.body=normalizeEol(group('card',...parts),eol)
  }
  if (figureWidth && figureFields(raw)) {
    const comment=figureWidth===100?'':'\n<!-- width:'+figureWidth+' -->'
    next.body=normalizeEol(raw.replace(/\n<!-- width:\d+ -->/,'').replace(/^[^\n]*/,s=>s+comment),eol)
  }
  return next
}

// Multi-page moves use the same separators and front matter as single-page edits.
export function arrangePages(deck:Deck,ids:number[],target?:number) {
  const selected=new Set(ids)
  const kept=deck.pages.map((_,i)=>i).filter(i=>!selected.has(i))
  if (target===undefined && !kept.length) return
  if (target!==undefined && selected.has(target)) return
  const at=target===undefined ? Math.min(ids[0],kept.length-1)
    : kept.indexOf(target)+Number(target>ids[0])
  if (target!==undefined) kept.splice(at,0,...ids)
  return orderedPages(deck,kept,at)
}
