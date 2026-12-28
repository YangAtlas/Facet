import {snap} from './alignment'
import {useEffect,useRef,useState,type PointerEvent,type RefObject} from 'react'
import {MoveDiagonal2} from 'lucide-react'
import {bounds,distance,measure,members,scaleFactor,type Boxes,type Geometry} from './arrange'
import {surfaceWidth,type StyledBlock} from './scale'

export type Transform=(sizes:Boxes,dx:number,dy:number,factor:number)=>void
type Gesture={pointer:number;x:number;y:number;unit:number;sizes:Boxes;peers:Boxes;margin:number;scale:boolean;moving:boolean}
type Surface=RefObject<HTMLDivElement|null>

// Preview only the rendered slots. A pointer gesture commits one Markdown edit.
export function useTransform(surface:Surface,blocks:StyledBlock[],selected:number[],commit?:Transform) {
  const gesture=useRef<Gesture>(undefined)
  const skipClick=useRef(false)
  function begin(e:PointerEvent<HTMLDivElement>) {
    skipClick.current=false
    if (!commit || !e.isPrimary || e.button!==0 || e.ctrlKey || e.metaKey || e.shiftKey) return
    const el=e.target as Element
    const scale=!!el.closest('.sd-group-resize')
    if (!scale && (!el.closest('.sd-block-body') || el.closest('a,button,input,textarea,select'))) return
    const i=Number(el.closest<HTMLElement>('[data-block-index]')?.dataset.blockIndex)
    if (!scale && !blocks[i]?.free) return
    const ids=scale || (selected.includes(i) && selected.every(id=>blocks[id]?.free)) ? selected : members(blocks,i)
    if (ids.some(id=>blocks[id].locked)) return
    const host=surface.current!
    const unit=host.getBoundingClientRect().width/surfaceWidth
    gesture.current={x:e.clientX,y:e.clientY,pointer:e.pointerId,unit,sizes:measure(host,ids),
      peers:measure(host,blocks.flatMap((_,id)=>ids.includes(id)?[]:[id])),margin:parseFloat(getComputedStyle(host).paddingLeft),scale,moving:false}
    e.preventDefault()
    // Keep the click target for normal clicks, but capture the full drag path.
    const target=scale?el.closest('.sd-group-resize')!:el.closest('.sd-block-body')!
    if (target instanceof HTMLElement) target.focus({preventScroll:true})
    target.setPointerCapture(e.pointerId)
  }
  function move(e:PointerEvent<HTMLDivElement>,end=false) {
    const start=gesture.current
    if (!start || start.pointer!==e.pointerId) return
    const dx=(e.clientX-start.x)/start.unit,dy=(e.clientY-start.y)/start.unit
    if (!start.moving && Math.max(Math.abs(dx),Math.abs(dy))<3) {
      if (end) gesture.current=undefined
      return
    }
    start.moving=true
    const {sizes,scale}=start
    const {x,y,w,h}=bounds(sizes)
    const snapped=scale || e.altKey?undefined:snap(sizes,start.peers,dx,dy,start.margin)
    const delta=scale?{dx:0,dy:0}:snapped??distance(sizes,dx,dy)
    const guides=surface.current!.querySelector<HTMLElement>('.sd-guides')!
    const [vx,hy,out]=Array.from(guides.children) as HTMLElement[]
    vx.style.left=(snapped?.x?.line??-10)+'px'
    hy.style.top=(snapped?.y?.line??-10)+'px'
    const gap=snapped?.x?.gap??snapped?.y?.gap
    out.textContent=gap!==undefined?'等间距 '+Math.round(gap)+' px':''
    guides.hidden=false
    const factor=scale?scaleFactor(sizes,blocks,1+(dx*w+dy*h)/(w*w+h*h)):1
    const host=surface.current!
    function preview(el:HTMLElement,box:Geometry) {
      el.style.transformOrigin='top left'
      el.style.transform='translate('+((box.x-x)*(factor-1)+delta.dx)+'px,'+((box.y-y)*(factor-1)+delta.dy)+'px) scale('+factor+')'
    }
    for (const [id,box] of sizes) {
      const slot=host.querySelector<HTMLElement>('[data-block-index="'+id+'"]')!.parentElement!
      preview(slot,box)
    }
    const frame=host.querySelector<HTMLElement>('.sd-selection-box')
    if (frame && selected.every(id=>sizes.has(id))) preview(frame,{x,y,w,h})
    if (end) {
      cancel()
      skipClick.current=true
      commit?.(sizes,delta.dx,delta.dy,factor)
    }
  }
  function cancel() {
    if (!gesture.current) return
    gesture.current=undefined
    const guides=surface.current?.querySelector<HTMLElement>('.sd-guides')
    if(guides) guides.hidden=true
    surface.current?.querySelectorAll<HTMLElement>('.sd-floating,.sd-selection-box').forEach(el=>el.style.removeProperty('transform'))
  }
  return {onPointerDownCapture:begin,onPointerMove:(e:PointerEvent<HTMLDivElement>)=>move(e),
    onPointerUp:(e:PointerEvent<HTMLDivElement>)=>move(e,true),onPointerCancel:cancel,onLostPointerCapture:cancel,
    onClickCapture:(e:React.MouseEvent)=>{if(skipClick.current && e.detail) {e.stopPropagation();skipClick.current=false}}}
}

export function SelectionBox({surface,selected,blocks}:{surface:Surface;selected:number[];blocks:StyledBlock[]}) {
  const [box,setBox]=useState<Geometry>()
  useEffect(()=>{
    const el=surface.current
    if (!el) return
    const refresh=()=>setBox(bounds(measure(el,selected)))
    refresh()
    const observer=new ResizeObserver(refresh)
    selected.forEach(i=>observer.observe(el.querySelector('[data-block-index="'+i+'"]')!))
    return ()=>observer.disconnect()
  },[selected,blocks,surface])
  if (!box) return null
  return <div className="sd-selection-box" style={{left:box.x,top:box.y,width:box.w,height:box.h}}>
    {!selected.some(i=>blocks[i].locked) && <button type="button" className="sd-group-resize" title="拖动缩放所选组件" aria-label="缩放所选组件"><MoveDiagonal2 size={17}/></button>}
  </div>
}
