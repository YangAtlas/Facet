// Keep the optional layout on the same Markdown span as the content.
export const minScale = 30
export const maxScale = 160
export const minWidth = 20
export const minHeight = 24
export const maxHeight = 480
export const minColumn = 20
export function clamp(value:number,min:number,max:number) {
  return Math.max(min,Math.min(max,Math.round(value)))
}
export function constrain(value:number) {
  return clamp(value,minScale,maxScale)
}
// Coordinates use the physical slide surface, excluding the navigation and footer.
export const surfaceWidth=1200, surfaceHeight=611, columnWidth=1104
export type Position={x:number;y:number;w:number}
export function position(x:number,y:number,width:number):Position {
  const w=clamp(width,24,surfaceWidth)
  return {x:clamp(x,0,surfaceWidth-w),y:clamp(y,0,surfaceHeight-minHeight),w}
}
export type BlockStyle = {
  anchor?:string
  free?:Position
  group?:string
  z?:number
  locked?:boolean
  percent:number
  align?:'left'|'center'|'right'
  width?:number
  height?:number
  // Only the second block in a row stores the first column's share.
  split?:number
}
export type StyledBlock = BlockStyle & {body:string}
export const widthOf = (style:BlockStyle) => style.free ? Math.round(style.free.w*100/columnWidth) : style.width ?? Math.min(style.percent,100)
export const alignmentOf = (style:BlockStyle) => style.align ?? (style.width===undefined && style.percent<100?'center':'left')
export const originalSize = {percent:100, width:undefined, height:undefined}

const layoutMark = /\r?\n<!-- facet-layout:((?: (?:align=(?:left|center|right)|(?:width|height|split)=\d{1,3}|(?:x|y|w|z)=\d{1,5}|locked=1|(?:group|anchor)=[a-z0-9-]{1,40}))+?) -->$/
export function scaledBlock(raw:string):StyledBlock {
  const layout = layoutMark.exec(raw)
  const style:BlockStyle = {percent:100}
  if (layout?.index) {
    const props = Object.fromEntries(layout[1].trim().split(' ').map(item=>item.split('=')))
    if (props.anchor) style.anchor=props.anchor
    if (props.align) style.align=props.align as BlockStyle['align']
    if (props.width) style.width=clamp(+props.width,minWidth,100)
    if (props.height) style.height=clamp(+props.height,minHeight,maxHeight)
    if (props.split) style.split=clamp(+props.split,minColumn,100-minColumn)
    if (props.x && props.y && props.w) {
      style.free=position(+props.x,+props.y,+props.w)
      if (props.z) style.z=clamp(+props.z,1,99999)
      if (props.locked) style.locked=true
      if (props.group) style.group=props.group
    }
    raw=raw.slice(0,layout.index)
  }
  const mark = /\r?\n<!-- facet-scale:(\d{1,3}) -->$/.exec(raw)
  if (mark?.index) {
    style.percent=constrain(+mark[1])
    raw=raw.slice(0,mark.index)
  }
  return {body:raw,...style}
}
export function withScale(body:string,percent:number,eol:string) {
  if (!body.trim() || constrain(percent)===100) return body
  return body + eol + '<!-- facet-scale:' + constrain(percent) + ' -->'
}
export function formatBlock(body:string,style:BlockStyle,eol:string) {
  if (!body.trim()) return body
  const text = withScale(body,style.percent,eol)
  const fields:string[]=[]
  if (style.anchor) fields.push('anchor='+style.anchor)
  if (style.align) fields.push('align='+style.align)
  if (style.width!==undefined) fields.push('width='+clamp(style.width,minWidth,100))
  if (style.height!==undefined) fields.push('height='+clamp(style.height,minHeight,maxHeight))
  if (style.split!==undefined) fields.push('split='+clamp(style.split,minColumn,100-minColumn))
  if (style.free) {
    const {x,y,w}=position(style.free.x,style.free.y,style.free.w)
    fields.push('x='+x,'y='+y,'w='+w)
    if (style.z) fields.push('z='+clamp(style.z,1,99999))
    if (style.locked) fields.push('locked=1')
    if (style.group) fields.push('group='+style.group)
  }
  return fields.length ? text+eol+'<!-- facet-layout: '+fields.join(' ')+' -->' : text
}

export type BlockRow = {start:number; split?:number}
export function blockRows(blocks:BlockStyle[]) {
  const rows:BlockRow[]=[]
  for (let i=0;i<blocks.length;) {
    const split = blocks[i+1]?.split
    rows.push({start:i,split})
    i+=split ? 2 : 1
  }
  return rows
}
