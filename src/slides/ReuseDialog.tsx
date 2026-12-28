import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, FileText, FolderOpen, Search, X } from 'lucide-react'
import { entryFor, labelFor, listReports, picturesFor, topicNames, type Labels, type Report } from './library'
import { parseDeck, setMeta, slice, type Deck } from './markdown'
import { pageReferences, type PageCopy } from './reuse'
import { type Assets } from './assets'
import { Slide } from './Slide'
import type { useDeck } from './useDeck'

type Props={
  doc:ReturnType<typeof useDeck>
  labels:Labels
  close:()=>void
  library:()=>void
}
type Choice={report:Report;index:number}
const matches=(text:string,query:string)=>text.toLowerCase().includes(query)
function candidates(report:Report,deck:Deck,query:string) {
  const whole=!query || matches(report.title,query)
  const indices=deck.pages.flatMap((page,i)=>whole || matches(page.section,query) ||
    matches(slice(deck.source,page),query) ? [i] : [])
  return {report,deck,indices}
}

export function ReuseDialog({doc,labels,close,library}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [rows,setRows]=useState<Report[]>([])
  const [selected,setSelected]=useState<Choice[]>([])
  const [active,setActive]=useState('')
  const [query,setQuery]=useState('')
  const [topicChoice,setTopicChoice]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(true)
  const [media,setMedia]=useState<{id:string;images:Assets}>()
  const topic=doc.deck.meta.topic.trim()
  const available=useMemo(()=>rows.filter(r=>!r.trashed && r.id!==doc.project),[rows,doc.project])
  const topics=topicNames(available)
  const donors=useMemo(()=>available.filter(r=>topic && r.topic===topic)
    .map(report=>({report,deck:parseDeck(report.source)})),[available,topic])
  const reports=useMemo(()=>donors.map(({report,deck})=>candidates(report,deck,query.trim().toLowerCase()))
    .filter(r=>r.indices.length),[donors,query])
  const current=reports.find(r=>r.report.id===active) ?? reports[0]
  const id=current?.report.id
  const ready=media?.id===id && !!media
  useEffect(()=>{
    dialog.current!.showModal()
    doc.flush().then(()=>listReports()).then(setRows)
      .catch(()=>setError('文稿库暂时无法读取，请稍后再试。')).finally(()=>setBusy(false))
  },[])
  useEffect(()=>{
    let live=true
    if (id) {
      setError('')
      picturesFor(id).then(images=>{if (live) setMedia({id,images:images || {}})})
        .catch(()=>{if (live) setError('无法读取此文稿的图片，请重新打开。')})
    }
    return ()=>{live=false}
  },[id])

  function toggle(report:Report,index:number,order:number) {
    setSelected(order<0 ? [...selected,{report,index}] : selected.filter((_,n)=>n!==order))
    setError('')
  }
  async function insert() {
    if (!selected.length || busy) return
    setBusy(true)
    setError('')
    try {
      // Recheck topic and content in case another window edited a selected report.
      const sources=new Map<string,Omit<PageCopy,'index'>>()
      const copies:PageCopy[]=[]
      for (const {report,index} of selected) {
        if (!sources.has(report.id)) {
          const entry=await entryFor(report.id)
          if (!entry || entry.trashed || entry.id===doc.project || entry.updated!==report.updated || entry.source!==report.source) {
            throw new Error('「'+report.title+'」已更改，请重新打开复用窗口并选页。')
          }
          sources.set(report.id,{deck:parseDeck(entry.source),images:await picturesFor(report.id) || {}})
        }
        copies.push({...sources.get(report.id)!,index})
      }
      await doc.insertCopies(copies)
      close()
    } catch (err) {
      setError((err as Error).message || '未能插入页面，请重新选择。')
      setBusy(false)
    }
  }
  return <dialog className="sd-reuse" aria-label="复用页面" ref={dialog}
    onCancel={e=>{if (busy) e.preventDefault()}} onClose={close}>
    <header><div><h2>复用页面</h2>
      <span><FolderOpen size={15}/>{topic || '当前文稿未归档'}</span></div>
      <button disabled={busy} aria-label="关闭复用页面" onClick={close}><X size={18}/></button>
    </header>
    {error && <div className="sd-error" role="alert">{error}</div>}
    {!topic ? <div className="sd-reuse-empty">
      <FolderOpen size={32}/><h3>先为当前文稿选择课题</h3>
      <p>归档后，可以从该课题的其他文稿中选页。</p>
      {!busy && (topics.length ? <div>
        <select aria-label="为当前文稿选择课题" value={topicChoice} onChange={e=>setTopicChoice(e.target.value)}>
          <option value="">选择已有课题</option>
          {topics.map(t=><option key={t}>{t}</option>)}
        </select>
        <button className="sd-accent" disabled={!topicChoice} onClick={()=>{
          doc.change({source:setMeta(doc.deck,'topic',topicChoice),index:doc.index})
        }}>归入课题</button>
      </div> : <button className="sd-accent" onClick={library}>打开文稿库</button>)}
    </div> : <>
      <div className="sd-reuse-body" inert={busy}>
        <aside>
          <label className="sd-find-input"><Search size={15}/><input type="search" aria-label="搜索可复用页面"
            placeholder="搜索文稿、标题或正文" value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <h3>同课题文稿 <small>{reports.length}</small></h3>
          <div>
            {reports.map(({report:r,indices})=><button key={r.id} aria-pressed={r.id===id}
              onClick={()=>setActive(r.id)}>
              <FileText size={16}/><span>{r.title}<small>{labelFor(r.category,labels)} · {indices.length} 页</small></span>
            </button>)}
          </div>
        </aside>
        {!current ? <div className="sd-reuse-empty">
          <FileText size={30}/><h3>{busy?'正在读取文稿…':query?'没有匹配的页面':'此课题还没有其他文稿'}</h3>
          {!busy && (query ? <button onClick={()=>setQuery('')}>清除搜索</button> :
            <><p>在文稿库中把已有的汇报归到「{topic}」，即可在这里选页。</p>
            <button onClick={library}>打开文稿库</button></>)}
        </div> : <section key={current.report.id}>
          <h3>{current.report.title}</h3>
          {current.report.issue ? <p className="sd-error">请先修复原稿的 Markdown。{current.report.issue}</p> :
            !ready ? <p>正在读取图片…</p> :
            <div className="sd-reuse-grid">{current.indices.map(i=>{
              const {report,deck}=current
              const page=deck.pages[i]
              const name=page.title?.value || '未命名页'
              const order=selected.findIndex(c=>c.report.id===id && c.index===i)
              const missing=pageReferences(deck,page).filter(key=>!Object.hasOwn(media.images,key))
              return <button key={i} aria-pressed={order>=0} disabled={!!missing.length}
                aria-label={'选择第 '+(i+1)+' 页 '+name} title={missing.length?'请在原稿重新关联 '+missing.join('、'):name}
                onClick={()=>toggle(report,i,order)}>
                <Slide deck={deck} index={i} images={media.images}/>
                <span><b>{String(i+1).padStart(2,'0')}</b><span>{name}</span>
                  {missing.length ? <em>缺图 {missing.length}</em> : <i>{order>=0?order+1:''}</i>}
                </span>
              </button>
            })}</div>}
        </section>}
      </div>
      {!!selected.length && <div className="sd-chosen-pages">
        <strong>已选 {selected.length} 页</strong>
        <div>{selected.map(({report,index},n)=><button key={report.id+':'+index}
          disabled={busy} title={report.title+' · 第 '+(index+1)+' 页，点击取消选择'}
          onClick={()=>toggle(report,index,n)}>
          <b>{n+1}</b><span>{report.titles[index] || '未命名页'}</span><X size={12}/>
        </button>)}</div>
        <button disabled={busy} onClick={()=>setSelected([])}>清空选择</button>
      </div>}
      <footer><p>按选择顺序插入第 {doc.index+1} 页后，复制引用的图片，沿用当前文稿主题。</p>
        <button onClick={close} disabled={busy}>取消</button>
        <button className="sd-accent" disabled={busy || !selected.length} onClick={()=>void insert()}>
          <Check size={16}/>{selected.length?'插入 '+selected.length+' 页':'插入所选页'}
        </button>
      </footer>
    </>}
  </dialog>
}
