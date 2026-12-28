import { useEffect, useRef, type HTMLAttributes } from 'react'
import { ChevronRight, GripVertical } from 'lucide-react'
import type { Deck } from './markdown'

type Props = {
  deck: Deck
  index: number
  select: (index:number)=>void
  heading: (key:'chapter'|'title',value:string,index:number)=>void
  edit: (index:number)=>void
  dragProps: (index:number)=>HTMLAttributes<HTMLDivElement>
}

export function Outline({deck,index,select,heading,edit,dragProps}:Props) {
  const current=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    current.current?.scrollIntoView({block:'nearest'})
  },[index])

  return <section className="sd-outline" aria-label="演讲大纲">
    <div>
      {deck.pages.map((page,i)=>{
        const {draggable,onDragStart,onDragEnd,onDragOver,onDrop}=dragProps(i)
        const choose=()=>{if (i!==index) select(i)}
        return <div key={i} ref={i===index?current:null} className="sd-topic"
          aria-current={i===index?'page':undefined} onFocus={choose} onClick={choose}
          onDragOver={onDragOver} onDrop={onDrop}>
          <div className="sd-order" title="拖动调整顺序" draggable={draggable}
            onDragStart={onDragStart} onDragEnd={onDragEnd}>
            <GripVertical size={15}/>{String(i+1).padStart(2,'0')}
          </div>
          <input aria-label={'第 '+(i+1)+' 页章节'} value={page.chapter?.value || ''}
            placeholder={page.section || '章节'} onChange={e=>heading('chapter',e.target.value,i)}/>
          <input aria-label={'第 '+(i+1)+' 页标题'} value={page.title?.value || ''}
            placeholder="未命名页" onChange={e=>heading('title',e.target.value,i)}/>
          <button aria-label={'编辑第 '+(i+1)+' 页'} title="在画布中编辑" onClick={()=>edit(i)}>
            <ChevronRight size={16}/>
          </button>
        </div>
      })}
    </div>
  </section>
}
