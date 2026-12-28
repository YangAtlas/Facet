import {normalizeEol, patch, slice, type Deck, type Page} from './markdown'
import {resizeStyle} from './arrange'
import {blockRows, formatBlock, scaledBlock, type BlockStyle} from './scale'

export function pageFlow(deck:Deck,page:Page) {
  const blocks = page.blocks.map(span=>scaledBlock(slice(deck.source,span)))
  const rows = blockRows(blocks)
  return {blocks,rows}
}
export function rowAt({rows}:ReturnType<typeof pageFlow>,index:number) {
  const i = rows.findIndex(row=>row.start===index || (row.split && row.start+1===index))
  if (i<0) return
  return {
    ...rows[i],
    previous:i>0 && !rows[i-1].split,
    next:i<rows.length-1 && !rows[i+1].split,
  }
}
export type Placement = NonNullable<ReturnType<typeof rowAt>>

// Pairing belongs to the two slots. Moving content carries its own size and alignment.
export function swapBlocks(deck:Deck,page:Page,a:number,b:number) {
  const left = page.blocks[Math.min(a,b)], right = page.blocks[Math.max(a,b)]
  if (!left || !right || left===right) return deck.source
  const l=scaledBlock(slice(deck.source,left)), r=scaledBlock(slice(deck.source,right))
  return patch(patch(deck.source,right,formatBlock(l.body,{...l,split:r.split},deck.eol)),
    left,formatBlock(r.body,{...r,split:l.split},deck.eol))
}

export function styleBlock(deck:Deck,page:Page,i:number,changes:Partial<BlockStyle>) {
  const span=page.blocks[i]
  const current=scaledBlock(slice(deck.source,span))
  return patch(deck.source,span,formatBlock(current.body,resizeStyle(current,changes),deck.eol))
}

export function addBeside(deck:Deck,page:Page,i:number,body:string) {
  const at=page.blocks[i].end
  const text=formatBlock(normalizeEol(body,deck.eol),{percent:100,split:50},deck.eol)
  return patch(deck.source,{start:at,end:at},deck.eol+deck.eol+text)
}

export function removeBlock(deck:Deck,page:Page,i:number) {
  const row=rowAt(pageFlow(deck,page),i)
  // Removing the left half must never pair the right half with an unrelated row.
  const source=row?.split && row.start===i ? styleBlock(deck,page,i+1,{split:undefined}) : deck.source
  return patch(source,page.blocks[i],'')
}
