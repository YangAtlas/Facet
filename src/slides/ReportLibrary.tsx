import { useEffect, useRef, useState } from 'react'
import { ArchiveRestore, Check, Copy, Download, Files, Folder as FolderIcon, FolderOpen, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import { download } from '../core/export'
import { parseDeck, setMeta, setName } from './markdown'
import { blank, categories, purposes, type Category } from './templates'
import { collection, describe, folders, importCollection, labelFor, listReports, picturesFor, renameTopic, topicNames, writeEntry, type Folder, type Labels, type Report } from './library'
import type { useDeck } from './useDeck'

type Props = {
  doc:ReturnType<typeof useDeck>
  labels:Labels
  updateLabels:(labels:Labels)=>void
  close:()=>void
  create:(topic:string)=>void
  initialTopic?:string
  open:()=>void
  editing:()=>void
  settings:()=>void
}

export function Library({doc,labels,updateLabels,close,create,open,editing,initialTopic,settings}:Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const [rows,setRows] = useState<Report[]>([])
  const [topic,setTopic] = useState<string|undefined>(initialTopic)
  const [timeline,setTimeline] = useState(initialTopic!==undefined)
  const topics = topicNames(rows)
  const [folder,setFolder] = useState<Folder|'回收站'|'全部文稿'>('全部文稿')
  const [query,setQuery] = useState('')
  const [name,setNameInput] = useState('')
  const [renaming,setRenaming] = useState('')
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [busy,setBusy] = useState(true)
  const trash = folder==='回收站'
  const active = rows.filter(row=>!row.trashed)
  const scope = (trash ? rows.filter(row=>row.trashed) : active).filter(row=>topic===undefined || row.topic===topic)
  const visible = scope.filter(r=>(trash || folder==='全部文稿' || r.category===folder)
    && [r.topic,r.title,...r.titles].some(t=>t.toLowerCase().includes(query.trim().toLowerCase())))
  if (timeline) visible.sort((a,b)=>a.when-b.when || a.created-b.created)
  const selected = categories.find(c=>c===folder)
  const categoryTitle = selected ? labels[selected] : folder
  const title = topic===undefined ? categoryTitle : (topic || '未归档')+(folder==='全部文稿'?'':' / '+categoryTitle)

  async function run(action:()=>Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try { await action() }
    catch(e) { setError((e as Error).message || '未能完成操作，请检查本机存储空间。') }
    finally { setBusy(false) }
  }
  useEffect(()=>{
    modal.current?.showModal()
    void run(async()=>{
      if (!await doc.flush()) setError('最近修改未能写入文稿库，请先保存到文件。')
      setRows(await listReports())
    })
  },[])

  function navigate(n:typeof folder) {
    setFolder(n)
    setRenaming('')
    setError('')
    setNotice('')
    setQuery('')
  }
  function rename(id:string,value:string) {
    setRenaming(id)
    setNameInput(value)
  }
  function chooseTopic(value?:string,bin=false) {
    setTopic(value)
    setTimeline(!!value)
    navigate(bin?'回收站':'全部文稿')
  }
  function saveTopic() {
    const value = name.trim()
    if (!value || [...topics,'全部文稿','回收站','未归档'].includes(value)) {
      setError('请使用一个未被占用的课题名。')
      return
    }
    void run(async()=>{
      const from = renaming==='topic' ? topic : undefined
      const updated = from ? await renameTopic(rows,from,value) : []
      const changed = new Map(updated.map(r=>[r.id,r]))
      const current = changed.get(doc.project)
      if (current) doc.change({source:current.source,index:doc.index})
      setRows(rows.map(r=>changed.get(r.id) || r))
      localStorage.setItem('facet-topics',JSON.stringify([...topics.filter(t=>t!==from),value]))
      chooseTopic(value)
    })
  }
  function changeLabel(key:Category) {
    const next = name.trim()
    if (!next || ['未分类','回收站','全部文稿',...categories.filter(k=>k!==key).map(k=>labels[k])].includes(next)) {
      setError('请使用一个未被占用的分类名。')
      return
    }
    try {
      const value = {...labels,[key]:next}
      localStorage.setItem('facet-folder-labels',JSON.stringify(value))
      updateLabels(value)
      setError('')
      setRenaming('')
    } catch { setError('无法保存本机分类名称。') }
  }
  function update(row:Report,source:string,action:'edit'|'duplicate'|'remove'|'restore'='edit') {
    void run(async()=>{
      const duplicate = action==='duplicate'
      const entry = {...row,source,id:duplicate?crypto.randomUUID():row.id,created:duplicate?Date.now():row.created,updated:Date.now(),trashed:action==='remove'}
      await writeEntry(entry,duplicate ? await picturesFor(row.id) || {} : undefined)
      if (entry.id===doc.project) {
        if (entry.trashed) doc.replace({source:blank})
        else doc.change({source,index:doc.index})
      }
      setRows(previous=>[describe(entry),...previous.filter(item=>item.id!==entry.id)])
      setRenaming('')
    })
  }
  async function exportGroup() {
    const bytes = await collection(visible,labels)
    const name = 'Facet · '+title+'汇总'
    if (window.facetDesktop) {
      const result = await window.facetDesktop.exportCollection({name,bytes})
      if (result && 'error' in result) throw new Error(result.error)
      if (!result) return
    } else download(bytes,name+'.zip','application/zip')
    setNotice('已导出 '+visible.length+' 份文稿与汇报目录')
  }
  function nameField(label:string,save:()=>void) {
    return <form className="sd-file-name" onSubmit={e=>{e.preventDefault();if(name.trim()) save()}}>
      <input autoFocus aria-label={label} placeholder={label} value={name} maxLength={label==='分类名称'?18:120}
        onChange={e=>setNameInput(e.target.value)}/>
      <button aria-label={renaming==='new-topic'?'确认新建课题':'确认更名'} disabled={!name.trim() || busy}><Check size={15}/></button>
      <button type="button" aria-label={renaming==='new-topic'?'取消新建课题':'取消更名'} onClick={()=>setRenaming('')}><X size={15}/></button>
    </form>
  }
  return <dialog className="sd-library-dialog" aria-label="本机文稿库" ref={modal}
    onCancel={e=>{if (busy) e.preventDefault()}} onClose={close}>
    <div className="sd-shelf">
      <aside>
        <h2><Files size={19}/>文稿库</h2>
        <button aria-pressed={topic===undefined && !trash} onClick={()=>chooseTopic()}><Files/>全部文稿<small>{active.length}</small></button>
        <div className="sd-row sd-topic-heading">课题<button title="新建课题" aria-label="新建课题" onClick={()=>rename('new-topic','')}><Plus/></button></div>
        {renaming==='new-topic' && nameField('课题名称',saveTopic)}
        {topics.map(t=><button key={t} title={t} aria-label={'课题 '+t} aria-pressed={topic===t}
          onClick={()=>chooseTopic(t)}><FolderIcon/><span>{t}</span><small>{active.filter(row=>row.topic===t).length}</small></button>)}
        <button aria-pressed={topic===''} onClick={()=>chooseTopic('')}><FolderIcon/>未归档<small>{active.filter(row=>!row.topic).length}</small></button>
        <button aria-pressed={trash} onClick={()=>chooseTopic(undefined,true)}><Trash2/>回收站<small>{rows.length-active.length}</small></button>
        <p>导出汇总可备份 Markdown、图片和汇报目录。</p>
        <button disabled={busy} onClick={settings}><FolderOpen/>文稿库位置</button>
      </aside>
      <section>
        <header>
          <label><Search size={16}/><input aria-label="搜索文稿" placeholder="搜索课题、文稿或页标题" type="search"
            value={query} onChange={e=>setQuery(e.target.value)}/></label>
          <button onClick={open} disabled={busy}><FolderOpen size={15}/>打开文件</button>
          <button onClick={()=>upload.current?.click()} disabled={busy}><ArchiveRestore size={15}/>导入汇总</button>
          <input ref={upload} hidden type="file" accept=".zip" onChange={e=>{
            const file = e.target.files?.[0]
            e.target.value=''
            if (file) void run(async()=>{
              const count = await importCollection(file)
              setRows(await listReports())
              chooseTopic()
              setNotice('已导入 '+count+' 份独立副本')
            })
          }}/>
          <button className="sd-accent" onClick={()=>create(topic||'')} disabled={busy}><Plus size={15}/>新建演示</button>
          <button aria-label="关闭文稿库" onClick={close} disabled={busy}><X size={18}/></button>
        </header>
        <div className="sd-summary-head">
          <div>
            {renaming==='topic' ? nameField('课题名称',saveTopic) : selected && renaming==='folder' ? nameField('分类名称',()=>changeLabel(selected)) :
              <h2>{title}{selected && <button title="修改分类名" aria-label="修改分类名"
                onClick={()=>rename('folder',categoryTitle)}><Pencil size={14}/></button>}
                {topic && folder==='全部文稿' && <button title="重命名课题" aria-label="重命名课题" onClick={()=>rename('topic',topic)}><Pencil size={14}/></button>}</h2>}
            <p>{visible.length} 份文稿 · {visible.reduce((n,r)=>n+r.titles.length,0)} 页
              {selected ? '　'+purposes[selected] : trash ? '　移入回收站不会删除外部文件' : timeline ? '　按汇报日期排列，未填写时使用创建日期' : ''}</p>
          </div>
          {!trash && <button className="sd-backup" disabled={busy || !visible.length} onClick={()=>void run(exportGroup)}>
            <Download size={15}/>导出汇总</button>}
        </div>
        {!trash && <nav className="sd-filters" aria-label="汇报分类">
          {(['全部文稿',...folders] as const).map(f=><button key={f} aria-pressed={folder===f} onClick={()=>navigate(f)}>
            {f==='全部文稿'?'全部':labelFor(f,labels)} <small>{f==='全部文稿'?scope.length:scope.filter(r=>r.category===f).length}</small>
          </button>)}
          <button aria-pressed={timeline} onClick={()=>setTimeline(!timeline)}>时间线</button>
        </nav>}
        {error && <div role="alert" className="sd-error">{error}</div>}
        {notice && <p role="status">{notice}</p>}
        <div className={'sd-files'+(timeline?' sd-timeline':'')} inert={busy}>
          {visible.map(row=>{
            const deck = ()=>parseDeck(row.source)
            return <div className="sd-file" key={row.id}>
              {timeline ? <time>{new Date(row.when).toLocaleDateString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit'})}</time> : <div className="sd-file-icon"><Files size={19}/></div>}
              <div>
                {renaming===row.id ? nameField('文稿名称',()=>update(row,setName(deck(),name.trim()))) :
                  <button className="sd-file-open" title={row.title} disabled={trash} onClick={()=>void run(async()=>{
                    if (row.id!==doc.project) {
                      if (!await doc.mayReplace()) return
                      await doc.resume(row)
                    }
                    editing()
                  })}>{row.title}</button>}
                <p>{row.id===doc.project && <b>当前文稿 · </b>}{row.titles.length} 页 · {timeline?labelFor(row.category,labels):new Date(row.updated).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}</p>
                {timeline && <details><summary>查看提纲</summary><ol>{row.titles.map((text,i)=><li key={i}>{text||'未命名页'}</li>)}</ol></details>}
              </div>
              {trash ? <button onClick={()=>update(row,row.source,'restore')}><ArchiveRestore size={16}/>恢复</button> :
                <div className="sd-file-actions">
                  <select aria-label={'所属课题 '+row.title} title={row.topic||'未归档'} value={row.topic} disabled={!!row.issue}
                    onChange={e=>update(row,setMeta(deck(),'topic',e.target.value))}>
                    <option value="">未归档</option>{topics.map(t=><option key={t}>{t}</option>)}
                  </select>
                  <select aria-label={'移动 '+row.title} value={row.category} disabled={!!row.issue}
                    onChange={e=>update(row,setMeta(deck(),'category',e.target.value))}>
                    {folders.map(f=><option key={f} value={f}>{labelFor(f,labels)}</option>)}
                  </select>
                  <button title="重命名" aria-label={'重命名 '+row.title} disabled={!!row.issue}
                    onClick={()=>rename(row.id,row.title)}><Pencil size={15}/></button>
                  <button title="创建副本" aria-label={'复制 '+row.title}
                    onClick={()=>update(row,row.issue?row.source:setName(deck(),row.title+' 副本'),'duplicate')}><Copy size={15}/></button>
                  <button title="移入回收站" aria-label={'移入回收站 '+row.title}
                    onClick={()=>update(row,row.source,'remove')}><Trash2 size={15}/></button>
                </div>}
            </div>
          })}
          {!visible.length && <div className="sd-no-files"><FolderOpen size={32}/>{busy?'读取中…':query?'没有匹配的文稿':trash?'回收站为空':'这里还没有文稿'}
            {!trash && !query && !busy && <button onClick={()=>create(topic||'')}>从模板新建</button>}
          </div>}
        </div>
      </section>
    </div>
  </dialog>
}
