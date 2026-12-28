import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {ChevronLeft,ChevronRight,CornerUpLeft,EyeOff,Maximize,Minimize,MonitorPlay,Pause,Play,Pointer,RotateCcw,X,ZoomIn,ZoomOut} from 'lucide-react'
import {Slide} from './Slide'
import {adjacent} from './chapters'
import type {Deck} from './markdown'
import type {Assets} from './assets'

type Props={
  deck:Deck;index:number;images:Assets;initial?:Window|null
  select:(i:number)=>void;close:()=>void
}

export function presenterWindow() {
  const win=window.open('about:blank','facet-presenter','popup,width=1100,height=780')
  if (!win) return null
  try {
    const doc=win.document
    doc.title='Facet · 演讲者视图'
    doc.documentElement.lang='zh-CN'
    const base=doc.createElement('base')
    base.href=document.baseURI
    doc.head.append(base)
    document.head.querySelectorAll('style,link[rel="stylesheet"]').forEach(el=>doc.head.append(el.cloneNode(true)))
    return win
  } catch {
    win.close()
    return null
  }
}

function Timer({since}:{since:number}) {
  const [start,setStart]=useState<number|null>(since)
  const [elapsed,setElapsed]=useState(0)
  const [now,setNow]=useState(()=>performance.now())
  useEffect(()=>{
    if (start===null) return
    const id=setInterval(()=>setNow(performance.now()),250)
    return ()=>clearInterval(id)
  },[start])
  const seconds=Math.max(0,Math.floor((elapsed+(start===null?0:now-start))/1000))
  const two=(n:number)=>String(n).padStart(2,'0')
  function resume() {
    const current=performance.now()
    setNow(current)
    setStart(current)
  }
  return <div className="sd-timer">
    <time aria-label="演讲用时">{seconds>=3600 && two(Math.floor(seconds/3600))+':'}{two(Math.floor(seconds/60)%60)}:{two(seconds%60)}</time>
    <button aria-label={start===null?'继续计时':'暂停计时'} onClick={()=>{
      if (start===null) resume()
      else {setElapsed(elapsed+performance.now()-start);setStart(null)}
    }}>{start===null?<Play/>:<Pause/>}</button>
    <button aria-label="重置计时" onClick={()=>{setElapsed(0);if(start!==null)resume()}}><RotateCcw/></button>
  </div>
}

const original={scale:1,x:0,y:0}
export function Presentation({deck,index,images,initial,select,close}:Props) {
  const page=deck.pages[index]
  const [speaker,setSpeaker]=useState(initial)
  const [since]=useState(()=>performance.now())
  const [overflow,setOverflow]=useState(false)
  const [step,setStep]=useState(0)
  const [count,setCount]=useState(1)
  const [origin,setOrigin]=useState<{index:number;step:number}>()
  const [picker,setPicker]=useState(false)
  const [laser,setLaser]=useState(false)
  const [full,setFull]=useState(false)
  const [zoom,setZoom]=useState(original)
  const screen=useRef<HTMLDivElement>(null)
  const dot=useRef<HTMLDivElement>(null)
  const pointer=useRef<{x:number;y:number}>(null)
  const drag=useRef<{x:number;y:number}>(null)
  const backups=deck.pages.flatMap((p,i)=>p.options?.backup?[i]:[])
  const before=adjacent(deck,index,-1)
  const after=adjacent(deck,index,1)
  const current=Math.min(step,count-1)
  const first=current===0 && before<0
  const last=current===count-1 && after<0
  const enlarged=zoom.scale>1
  function jump(to:number,progress=0) {
    if (!deck.pages[to]) return
    if (deck.pages[to].options?.backup) {
      if (!page.options?.backup) setOrigin({index,step:current})
    } else setOrigin(undefined)
    setStep(progress)
    setZoom(original)
    setPicker(false)
    select(to)
  }
  function advance(direction:-1|1) {
    if (direction>0 ? last : first) return
    setZoom(original)
    if (direction>0 && current===count-1) jump(after)
    else if (direction<0 && current===0) jump(before,Infinity)
    else setStep(current+direction)
  }
  function end() {
    if (document.fullscreenElement) void document.exitFullscreen()
    close()
  }
  function openSpeaker() {
    setPicker(false)
    if (speaker && !speaker.closed) speaker.focus()
    else setSpeaker(presenterWindow())
  }
  useEffect(()=>{
    if (!speaker) return
    const onClose=()=>{setSpeaker(undefined);setPicker(false)}
    speaker.addEventListener('pagehide',onClose)
    return ()=>{
      speaker.removeEventListener('pagehide',onClose)
      if (!speaker.closed) speaker.close()
    }
  },[speaker])
  useEffect(()=>{
    const listener=()=>setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange',listener)
    return ()=>document.removeEventListener('fullscreenchange',listener)
  },[])
  function fullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen?.().catch(()=>{})
  }
  function pan(scale:number,x:number,y:number) {
    const bound=(v:number,max:number)=>Math.min(max,Math.max(-max,v))
    const frame=screen.current!
    setZoom({scale,x:bound(x,frame.clientWidth*(scale-1)/2),y:bound(y,frame.clientHeight*(scale-1)/2)})
  }
  function focus(scale:number,at=pointer.current) {
    if (scale<=1) { setZoom(original);return }
    scale=Math.min(scale,5)
    const rect=screen.current!.getBoundingClientRect()
    const x=at?at.x-rect.x-rect.width/2:0
    const y=at?at.y-rect.y-rect.height/2:0
    pan(scale,x-(x-zoom.x)*scale/zoom.scale,y-(y-zoom.y)*scale/zoom.scale)
  }
  function track(e:PointerEvent<HTMLDivElement>) {
    const x=e.clientX,y=e.clientY
    pointer.current={x,y}
    if (dot.current) {
      dot.current.hidden=false
      dot.current.style.transform='translate('+x+'px,'+y+'px)'
    }
    if (drag.current && e.currentTarget.hasPointerCapture(e.pointerId)) pan(zoom.scale,x-drag.current.x,y-drag.current.y)
  }
  useEffect(()=>{
    function key(e:KeyboardEvent) {
      if (e.altKey || e.metaKey || e.ctrlKey || e.isComposing) return
      const k=e.key.toLowerCase()
      if (k==='escape') {
        if (picker) setPicker(false)
        else if (enlarged) setZoom(original)
        else if (laser) setLaser(false)
        else end()
      } else if (k==='b' && backups.length) setPicker(!picker)
      else if (picker) return
      else if (['arrowright','arrowdown',' ','pagedown'].includes(k)) advance(1)
      else if (['arrowleft','arrowup','pageup'].includes(k)) advance(-1)
      else if (k==='l') setLaser(!laser)
      else if (k==='z') focus(enlarged?1:2)
      else if (k==='+' || k==='=') focus(zoom.scale+.5)
      else if (k==='-') focus(zoom.scale-.5)
      else if (k==='r' && origin) jump(origin.index,origin.step)
      else if (k==='f' && e.view===window) fullscreen()
      else if (k==='p') openSpeaker()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown',key)
    speaker?.addEventListener('keydown',key)
    return ()=>{
      window.removeEventListener('keydown',key)
      speaker?.removeEventListener('keydown',key)
    }
  })
  const controls=<>
    <button aria-label="上一页" title="上一步 · ←" disabled={first} onClick={()=>advance(-1)}><ChevronLeft/></button>
    <span>{index+1} / {deck.pages.length}{count>1 && ' · '+(current+1)+'/'+count+' 步'}</span>
    <button aria-label="下一页" title="下一步 · →" disabled={last} onClick={()=>advance(1)}><ChevronRight/></button>
    {!!backups.length && <button aria-label="备用页" title="备用页 · B" aria-pressed={picker} onClick={()=>setPicker(!picker)}><EyeOff/></button>}
    {origin && <button title="返回原页 · R" onClick={()=>jump(origin.index,origin.step)}><CornerUpLeft/>返回原页</button>}
  </>
  const chooser=<div className="sd-standby" role="dialog" aria-label="选择备用页">
    <header><strong>备用页</strong><button aria-label="关闭备用页" onClick={()=>setPicker(false)}><X/></button></header>
    {backups.map(i=><button key={i} onClick={()=>jump(i)}>{i+1}　{deck.pages[i].title?.value || '未命名'}</button>)}
  </div>
  const exit=<button onClick={end}><X/>退出放映</button>
  return <div className="sd-show">
    <div className={'sd-screen sd-audience'+(laser?' sd-pointing':'')+(enlarged?' sd-zoomed':'')} ref={screen}
      onPointerMove={track} onPointerLeave={()=>{pointer.current=null;if(dot.current)dot.current.hidden=true}}
      onPointerDown={e=>{
        if (!enlarged || e.button!==0) return
        drag.current={x:e.clientX-zoom.x,y:e.clientY-zoom.y}
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onLostPointerCapture={()=>{drag.current=null}}
      onWheel={e=>{if(enlarged) focus(zoom.scale-Math.sign(e.deltaY)*.25,{x:e.clientX,y:e.clientY})}}
      onDoubleClick={e=>{if (!(e.target as Element).closest('a')) focus(enlarged?1:2,{x:e.clientX,y:e.clientY})}}>
      <div style={{transform:'translate('+zoom.x+'px,'+zoom.y+'px) scale('+zoom.scale+')'}}>
        <Slide deck={deck} images={images} index={index} onJump={jump} onOverflow={setOverflow} step={step} onSteps={setCount}/>
      </div>
    </div>
    {laser && <div className="sd-laser" ref={dot} hidden/>}
    <div className="sd-controls">
      {controls}
      <button aria-label="激光笔" aria-pressed={laser} title="激光笔 · L" onClick={()=>setLaser(!laser)}><Pointer/></button>
      <button aria-label="局部放大" aria-pressed={enlarged} title="局部放大 · Z 或双击，拖动平移" onClick={()=>focus(enlarged?1:2)}>
        {enlarged?<ZoomOut/>:<ZoomIn/>}</button>
      <button aria-label="演讲者视图" title="演讲者视图 · P" onClick={openSpeaker}><MonitorPlay/></button>
      <button aria-label={full?'退出全屏':'全屏'} title="全屏 · F" onClick={fullscreen}>{full?<Minimize/>:<Maximize/>}</button>
      {exit}
    </div>
    {picker && !speaker && chooser}
    {speaker===null && <div className="sd-show-warning">请允许弹窗，再按 P 打开演讲者视图。<button onClick={()=>setSpeaker(undefined)}>关闭</button></div>}
    {overflow && <div className="sd-show-warning">此页内容溢出，请返回画布调整</div>}
    {speaker && createPortal(<div className="sd-app sd-speaker">
      <header><strong>演讲者视图</strong><Timer since={since}/>{exit}</header>
      <main>
        <section><h3>当前页 · {index+1}{page.options?.backup && ' · 备用页'}</h3>
          <Slide deck={deck} index={index} images={images} step={step}/>
        </section>
        <section><h3>下一页{after>=0?' · '+(after+1):''}</h3>
          {after>=0?<Slide deck={deck} index={after} images={images}/>:<div className="sd-last">已到最后一页</div>}
        </section>
      </main>
      <section className="sd-speaker-notes">
        <h3>演讲备注</h3><p>{page.options?.notes || '本页没有备注'}</p>
      </section>
      <footer>{controls}</footer>
      {picker && chooser}
    </div>,speaker.document.body)}
  </div>
}
