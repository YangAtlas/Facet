import {useEffect, useRef, useState} from 'react'
import {FileText, Plus, X} from 'lucide-react'
import type {useDeck} from './useDeck'
import './document-tabs.css'

type Props={doc:ReturnType<typeof useDeck>; add:()=>void}
export function DocumentTabs({doc,add}:Props) {
  const {tabs,project,switchTab,closeTab,moveTab}=doc
  const list=useRef<HTMLDivElement>(null)
  const drag=useRef('')
  const [target,setTarget]=useState('')
  useEffect(()=>{
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[project,tabs.length])
  function finish(){drag.current='';setTarget('')}
  const mac=window.facetDesktop && /Mac/.test(navigator.platform)
  return <div className={'sd-doc-strip'+(mac?' sd-mac':'')} inert={doc.busy}>
    <div className="sd-doc-tabs" role="tablist" aria-label="打开的文稿" ref={list}
      onWheel={e=>{if (Math.abs(e.deltaY)>Math.abs(e.deltaX)) e.currentTarget.scrollLeft+=e.deltaY}}>
      {tabs.map(({id,title,modified},i)=>{
        const active=id===project
        return <div className={'sd-doc-tab'+(target===id?' sd-tab-target':'')} key={id}
          draggable onDragStart={e=>{drag.current=id;e.dataTransfer.effectAllowed='move'}}
          onDragOver={e=>{if (drag.current) {e.preventDefault();setTarget(id)}}}
          onDrop={e=>{if (drag.current){e.preventDefault();moveTab(drag.current,id);finish()}}}
          onDragEnd={finish}
          onAuxClick={e=>{if(e.button===1) void closeTab(id)}}>
          <button role="tab" aria-selected={active} tabIndex={active?0:-1} aria-controls="sd-editor"
            title={title+(modified?' · 修改尚未保存到外部文件':'')}
            onClick={()=>void switchTab(id)} onKeyDown={e=>{
              if (e.key==='Delete') {e.preventDefault();void closeTab(id);return}
              const offset=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0
              if (!offset && e.key!=='Home' && e.key!=='End') return
              e.preventDefault()
              const n=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+offset+tabs.length)%tabs.length
              list.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[n]?.focus()
              void switchTab(tabs[n].id)
            }}>
            <FileText size={14}/><span>{title}</span>{modified && <i/>}
          </button>
          <button title="关闭标签页" aria-label={'关闭标签页 '+title} onClick={()=>void closeTab(id)}><X size={13}/></button>
        </div>
      })}
    </div>
    <button className="sd-tab-add" aria-label="新建标签页" title="新建标签页" onClick={add}><Plus size={16}/></button>
  </div>
}
