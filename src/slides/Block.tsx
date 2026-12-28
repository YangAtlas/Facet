import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { MoveDiagonal2 } from 'lucide-react'
import { Content } from './Content'
import {
  alignmentOf, clamp, constrain, minHeight, maxHeight, minScale, maxScale, minWidth,
  columnWidth, widthOf, originalSize, type BlockStyle, type StyledBlock,
} from './scale'

type Props = {
  block:StyledBlock; number:number; selected?:boolean; edit?:(event:React.MouseEvent|React.KeyboardEvent)=>void
  resize?:(changes:Partial<BlockStyle>)=>void
}

// A narrow column can overflow into its neighbour without overflowing the slide.
export function contentOverflows(surface:HTMLElement) {
  return surface.scrollHeight>surface.clientHeight+2 || surface.scrollWidth>surface.clientWidth+2 ||
    Array.from(surface.querySelectorAll<HTMLElement>('.sd-block-body')).some(el=>el.scrollWidth>el.clientWidth+2)
}

// A manual height is a target, never a clipping boundary. Reflow at the requested
// font size first. If necessary fit the text, with a legible lower limit.
export function fitBlock(box:HTMLElement) {
  const body = box.firstElementChild as HTMLElement
  const height = Number(box.dataset.height)
  const zoom = Number(box.dataset.zoom)
  function apply(n:number) {
    body.style.zoom = String(n/100)
    body.style.minHeight = height ? height*100/n+'px' : ''
  }
  apply(zoom)
  if (!height || box.offsetHeight<=height+1) return
  let low=Math.min(zoom,50), high=zoom
  while (high-low>1) {
    const mid=Math.floor((low+high)/2)
    apply(mid)
    if (box.offsetHeight<=height+1) low=mid
    else high=mid
  }
  apply(low)
}

export function Block({block,number,selected,edit,resize}: Props) {
  const box=useRef<HTMLDivElement>(null)
  const [preview,setPreview] = useState<Partial<BlockStyle>>()
  const drag = useRef<{x:number;y:number;width:number;height:number;unit:number;pointer:number;uniform:boolean}|undefined>(undefined)
  const frame = {...block,...preview}
  const width = widthOf(frame)
  const align = alignmentOf(frame)
  useLayoutEffect(()=>{
    const el=box.current!
    fitBlock(el)
    if (!frame.height) return
    let live=true
    const observer=new ResizeObserver(()=>fitBlock(el))
    observer.observe(el.parentElement!)
    document.fonts.ready.then(()=>{if (live) fitBlock(el)})
    return ()=>{live=false; observer.disconnect()}
  },[frame.body,frame.percent,frame.height,width,align])

  function begin(e:PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button!==0) return
    e.preventDefault()
    const el=box.current!
    const {width,height} = el.getBoundingClientRect()
    const unit=el.parentElement!.getBoundingClientRect().width/el.parentElement!.offsetWidth
    drag.current = {x:e.clientX,y:e.clientY,width,height,unit,pointer:e.pointerId,uniform:e.shiftKey}
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e:PointerEvent<HTMLButtonElement>,commit=false) {
    const start = drag.current
    if (!start || start.pointer!==e.pointerId) return
    const dx = e.clientX-start.x, dy = e.clientY-start.y
    const changes:Partial<BlockStyle>={}
    if (Math.max(Math.abs(dx),Math.abs(dy))>=2) {
      if (start.uniform || e.shiftKey) {
        const x=!block.free && block.align==='right'?-dx:dx
        const delta = Math.abs(dx)>Math.abs(dy) ? x : dy
        const factor = block.free?1:block.align==='center' || (!block.align && !block.width) ? 2 : 1
        const percent = constrain(block.percent + delta*block.percent*factor/Math.max(start.width,start.height,1))
        changes.percent=percent
        if (block.free || block.width) changes.width=clamp(widthOf(block)*percent/block.percent,block.free?3:minWidth,100)
        if (block.height) changes.height=clamp(block.height*percent/block.percent,minHeight,maxHeight)
      } else {
        const anchor=block.free?'left':alignmentOf(block)
        const factor=anchor==='center'?2:anchor==='right'?-1:1
        if (Math.abs(dx)>=2) {
          changes.width=clamp(widthOf(block)*(1+factor*dx/start.width),block.free?3:minWidth,100)
          if (anchor==='center' && !block.align) changes.align=anchor
        }
        if (Math.abs(dy)>=2) changes.height=clamp((start.height+dy)/start.unit,minHeight,maxHeight)
      }
    }
    if (!commit) {setPreview(changes);return}
    cancel()
    if (Object.keys(changes).length) resize?.(changes)
  }
  function cancel() { drag.current=undefined; setPreview(undefined) }
  return <div ref={box} className={'sd-block'+(selected?' sd-chosen':'')+(preview?' sd-sizing':'')}
    data-block-index={number-1} data-align={frame.align} data-height={frame.height} data-zoom={frame.percent}
    style={{width:frame.free?(preview?.width?preview.width*columnWidth/100+'px':'100%'):width+'%',justifySelf:frame.free?'start':align}}>
    <div className="sd-block-body" onLoadCapture={()=>{if (box.current && frame.height) fitBlock(box.current)}}
      {...(edit && {role:'button',tabIndex:0,'aria-label':'编辑内容 '+number,onClick:edit,
        onMouseDown:(e:React.MouseEvent)=>{if (e.shiftKey || e.ctrlKey || e.metaKey) e.preventDefault()},
        onKeyDown:(e:React.KeyboardEvent)=>{if (e.target===e.currentTarget && ['Enter',' '].includes(e.key)) {e.preventDefault();edit(e)}}})}>
      <Content value={block.body}/>
    </div>
    {resize && <button className="sd-resize" type="button" role="slider" aria-label={'缩放组件 '+number}
      aria-valuemin={minScale} aria-valuemax={maxScale} aria-valuenow={frame.percent}
      aria-valuetext={'宽度 '+width+'%，高度 '+(frame.height || '自动')+'，缩放 '+frame.percent+'%'}
      title="拖动调整宽高 · Shift 等比缩放 · 双击恢复" onPointerDown={begin}
      onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)} onPointerCancel={cancel} onLostPointerCapture={cancel}
      onDoubleClick={()=>resize(originalSize)} onKeyDown={e=>{
        const step=e.shiftKey?10:1
        const values:Record<string,number> = {ArrowUp:frame.percent+step,ArrowRight:frame.percent+step,ArrowLeft:frame.percent-step,ArrowDown:frame.percent-step,Home:minScale,End:maxScale}
        if (e.key==='Enter') {e.preventDefault();resize(originalSize)}
        else if (Object.hasOwn(values,e.key)) { e.preventDefault();resize({percent:constrain(values[e.key])}) }
      }}>
      <MoveDiagonal2 size={17}/>
    </button>}
    {preview && <output className="sd-percent">{preview.percent ? frame.percent+'%' : width+'% × '+(frame.height?frame.height+' px':'自动')}</output>}
  </div>
}
