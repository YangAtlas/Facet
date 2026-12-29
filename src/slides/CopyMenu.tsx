import {useLayoutEffect, useRef} from 'react'
import {ClipboardPaste, Copy, Files,MessageSquare} from 'lucide-react'
import type {Clip} from './reuse'

type Props={
  position:{x:number;y:number}
  component:boolean
  clip?:Clip
  copy:()=>void
  paste:()=>void
  duplicate:()=>void
  review:()=>void
  close:()=>void
}

export function CopyMenu({position,component,clip,copy,paste,duplicate,review,close}:Props) {
  const ref=useRef<HTMLDivElement>(null)
  const shortcut=/Mac/.test(navigator.platform)?'⌘':'Ctrl+'
  const label=component?'组件':'幻灯片'
  useLayoutEffect(()=>{
    const menu=ref.current!
    menu.style.left=Math.max(4,Math.min(position.x,innerWidth-menu.offsetWidth-6))+'px'
    menu.style.top=Math.max(4,Math.min(position.y,innerHeight-menu.offsetHeight-6))+'px'
    menu.querySelector('button')?.focus({preventScroll:true})
    function outside(e:Event) {if (!menu.contains(e.target as Node)) close()}
    window.addEventListener('pointerdown',outside,true)
    window.addEventListener('scroll',outside,true)
    window.addEventListener('resize',close)
    window.addEventListener('blur',close)
    return ()=>{
      window.removeEventListener('pointerdown',outside,true)
      window.removeEventListener('scroll',outside,true)
      window.removeEventListener('resize',close)
      window.removeEventListener('blur',close)
    }
  },[position])
  function run(action:()=>void){close();action()}
  return <div className="sd-copy-menu" role="menu" aria-label={label+'操作'} ref={ref}
    onContextMenu={e=>e.preventDefault()}
    onKeyDown={e=>{
      if (e.key==='Enter' || e.key===' ') {e.stopPropagation();return}
      if (e.key==='Escape' || e.key==='Tab') {e.stopPropagation();close();return}
      if (e.key!=='ArrowUp' && e.key!=='ArrowDown') return
      e.stopPropagation()
      e.preventDefault()
      const items=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
      const i=items.indexOf(e.target as HTMLButtonElement)
      items[(i+(e.key==='ArrowUp'?-1:1)+items.length)%items.length].focus()
    }}>
    <button role="menuitem" onClick={()=>run(copy)}><Copy/>复制{label}<kbd>{shortcut}C</kbd></button>
    <button role="menuitem" disabled={!clip} onClick={()=>run(paste)}><ClipboardPaste/>粘贴{clip && (clip.kind==='page'?'幻灯片':'组件')}<kbd>{shortcut}V</kbd></button>
    <button role="menuitem" onClick={()=>run(duplicate)}><Files/>创建副本<kbd>{shortcut}D</kbd></button>
    <button role="menuitem" onClick={()=>run(review)}><MessageSquare/>添加批注</button>
  </div>
}
