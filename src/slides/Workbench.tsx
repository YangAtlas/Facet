import {useEffect,useRef,useState,useMemo,type ReactNode} from 'react'
import {ArrowRight,ChevronDown,ChevronUp,X} from 'lucide-react'
import {findText,replaceText} from './find'
import type {useDeck} from './useDeck'
import './workbench.css'

export type ToolProps={doc:ReturnType<typeof useDeck>;close:()=>void;locate:(index:number,block?:number)=>void}

export function WorkDialog({title,close,children,wide,busy}:{
  title:string;close:()=>void;children:ReactNode;wide?:boolean;busy?:boolean
}) {
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    ref.current!.showModal()
    ref.current!.querySelector<HTMLElement>('[data-focus]')?.focus()
  },[])
  return <dialog aria-label={title} className={'sd-work-dialog'+(wide?' sd-work-wide':'')} ref={ref}
    onCancel={e=>{if(busy)e.preventDefault()}} onClose={close}>
    <header><h2>{title}</h2><button disabled={busy} aria-label={'关闭'+title} onClick={close}><X size={17}/></button></header>
    {children}
  </dialog>
}

export function FindDialog({doc,locate,close}:ToolProps) {
  const [query,setQuery]=useState('')
  const [value,setValue]=useState('')
  const [exact,setExact]=useState(false)
  const [local,setLocal]=useState(false)
  const [index,setIndex]=useState(0)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')
  const list=useRef<HTMLDivElement>(null)
  const page=local?doc.index:undefined
  const hits=useMemo(()=>findText(doc.deck,query,exact,page),[doc.deck,query,exact,page])
  const n=hits.length
  const overflow=n>20000
  const current=Math.min(index,Math.max(n-1,0))
  const start=Math.floor(current/100)*100
  const hit=hits[current]
  const move=(by:number)=>{if(n)setIndex((current+n+by)%n)}
  useEffect(()=>{setIndex(0);setError('');setMessage('')},[query,exact,local])
  useEffect(()=>list.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'}),[current])
  function replace(all:boolean){
    try {
      const changes=all?hits:[hit]
      const frame=replaceText(doc.deck,changes,value)
      doc.setEditor({editing:undefined,selection:undefined})
      doc.change({...frame,index:doc.index})
      setMessage('已替换 '+changes.length+' 处，可一次撤销')
      setError('')
      setIndex(all?0:current+Number((exact?value:value.toLowerCase()).includes(exact?query:query.toLowerCase())))
    } catch(e){setError((e as Error).message)}
  }
  return <WorkDialog title="查找替换" close={close}>
    <div className="sd-work-row">
      <input data-focus aria-label="查找内容" placeholder="查找术语、实验名称或指标" value={query} maxLength={300}
        onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)move(e.shiftKey?-1:1)}}/>
      <small>{overflow?'超过 2 万处':(n?current+1:0)+' / '+n}</small>
      <button disabled={!n} aria-label="上一个匹配" onClick={()=>move(-1)}><ChevronUp size={16}/></button>
      <button disabled={!n} aria-label="下一个匹配" onClick={()=>move(1)}><ChevronDown size={16}/></button>
    </div>
    <div className="sd-work-row"><input aria-label="替换内容" placeholder="替换为，留空即删除" maxLength={500} value={value} onChange={e=>{setValue(e.target.value);setError('')}}/>
      <button disabled={!hit} onClick={()=>replace(false)}>替换当前</button>
      <button className="sd-accent" disabled={!hit||overflow} onClick={()=>replace(true)}>全部替换</button>
    </div>
    <div className="sd-work-row">
      <label><input type="checkbox" checked={local} onChange={e=>setLocal(e.target.checked)}/>仅当前页</label>
      <label><input type="checkbox" checked={exact} onChange={e=>setExact(e.target.checked)}/>区分大小写</label>
    </div>
    <div className="sd-work-list sd-find-list" ref={list}>
      {!hit && <p>{query?'没有匹配的文字':'在当前文稿的标题、正文和表格中查找。保留文件头、图片路径、代码、公式和演讲备注。'}</p>}
      {hits.slice(start,start+100).map((h,i)=><button key={h.start} aria-pressed={start+i===current}
        onClick={()=>setIndex(start+i)} onDoubleClick={()=>locate(h.page,h.block)}>
        <small>第 {h.page+1} 页 · {h.label}</small><span>{h.before}<mark>{h.match}</mark>{h.after}</span>
      </button>)}
    </div>
    <footer>{error?<small role="alert">{error}</small>:<small role="status">{message || (hit?'双击结果定位，回车查找下一处':'')}</small>}
      <button disabled={!hit} onClick={()=>locate(hit.page,hit.block)}>定位到页面 <ArrowRight size={14}/></button></footer>
  </WorkDialog>
}
