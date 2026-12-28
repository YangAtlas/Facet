import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {Check, RotateCcw, X} from 'lucide-react'
import {clamp} from './scale'
import type {Crop} from './assets'

const full={x:0,y:0,w:10000,h:10000}
const formats=[['自由',0],['原比例',1],['1:1',1],['4:3',4/3],['16:9',16/9]] as const
type Props={src:string;initial?:Crop;apply:(crop?:Crop)=>void;close:()=>void}
type Gesture={crop:Crop;x:number;y:number;edge:string}

export function CropDialog({src,initial,apply,close}:Props) {
  const modal=useRef<HTMLDialogElement>(null)
  const image=useRef<HTMLImageElement>(null)
  const gesture=useRef<Gesture>(undefined)
  const [box,setBox]=useState(initial??full)
  const [mode,setMode]=useState('自由')
  const [ratio,setRatio]=useState(0)
  const [ready,setReady]=useState(false)
  useEffect(()=>{modal.current?.showModal()},[])
  function preset(label:string,value:number) {
    const el=image.current!
    const aspect=label==='原比例'?1:value*el.naturalHeight/el.naturalWidth
    setMode(label)
    setRatio(aspect)
    if (!aspect) return
    const w=clamp(10000*aspect,1,10000),h=clamp(10000/aspect,1,10000)
    setBox({x:Math.floor((10000-w)/2),y:Math.floor((10000-h)/2),w,h})
  }
  function begin(e:PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button!==0 || !ready) return
    e.preventDefault()
    const edge=(e.target as HTMLElement).dataset.edge || 'move'
    gesture.current={edge,crop:box,x:e.clientX,y:e.clientY}
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e:PointerEvent<HTMLDivElement>) {
    const start=gesture.current
    if (!start || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const {crop,edge}=start
    const rect=image.current!.getBoundingClientRect()
    const dx=Math.round((e.clientX-start.x)/rect.width*10000)
    const dy=Math.round((e.clientY-start.y)/rect.height*10000)
    if (edge==='move') {
      setBox({...crop,x:clamp(crop.x+dx,0,10000-crop.w),y:clamp(crop.y+dy,0,10000-crop.h)})
      return
    }
    const left=edge.includes('w'),top=edge.includes('n')
    const x=left?crop.x+crop.w:crop.x,y=top?crop.y+crop.h:crop.y
    const maxW=left?x:10000-x,maxH=top?y:10000-y
    let w=clamp(crop.w+(left?-dx:dx),Math.min(150,maxW),maxW)
    let h=clamp(crop.h+(top?-dy:dy),Math.min(150,maxH),maxH)
    if (ratio) {
      const wanted=Math.abs(dx)>Math.abs(dy)*ratio?w:h*ratio
      w=clamp(Math.min(wanted,maxH*ratio),1,maxW)
      h=clamp(w/ratio,1,maxH)
    }
    setBox({x:left?x-w:x,y:top?y-h:y,w,h})
  }
  return createPortal(<dialog className="sd-crop-dialog" ref={modal} aria-label="裁剪图片" onCancel={close}>
    <header className="sd-row"><h3>裁剪图片</h3><button aria-label="关闭裁剪" onClick={close}><X size={16}/></button></header>
    <div className="sd-crop-ratios">{formats.map(([label,value])=>
      <button disabled={!ready} key={label} aria-pressed={mode===label} onClick={()=>preset(label,value)}>{label}</button>)}
      <button onClick={()=>{setMode('自由');setRatio(0);setBox(full)}}><RotateCcw size={14}/>重置</button>
    </div>
    <div className="sd-crop-board">
      <div><img ref={image} src={src} alt="裁剪原图" draggable={false} onLoad={()=>setReady(true)}/>
        <div className="sd-crop-box" style={{left:box.x/100+'%',top:box.y/100+'%',width:box.w/100+'%',height:box.h/100+'%'}}
          onPointerDown={begin} onPointerMove={move} onLostPointerCapture={()=>{gesture.current=undefined}}>
          {['nw','ne','sw','se'].map(edge=><i key={edge} data-edge={edge}/>)}
        </div>
      </div>
    </div>
    <footer><span>拖动选区或四角调整范围，原图保留。</span>
      <button onClick={close}>取消</button>
      <button className="sd-accent" disabled={!ready} onClick={()=>{apply(box.w===10000 && box.h===10000?undefined:box);close()}}>
        <Check size={15}/>应用裁剪
      </button>
    </footer>
  </dialog>,document.querySelector('.sd-app')!)
}
