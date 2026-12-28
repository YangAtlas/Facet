import { useEffect, useRef, useState, type DragEvent } from 'react'
import {
  AlertTriangle, ArrowDown, ArrowUp, BookOpen, Check, ChevronLeft, ChevronRight,
  Code2, Copy, CopyPlus, Download, FilePlus2, FolderOpen, Layers, ListTree, Monitor, Play,
  Plus, Redo2, Save, SaveAll, Settings as SettingsIcon, Trash2, Undo2, X, Palette,
} from 'lucide-react'
import {
  appendBlock, normalizeEol, originalOffset, pageAction, pageAt, parseDeck, patch, setHeading, setName, slice, textareaEdit,
  type PageAction, type Span, linkedCover, setMeta,
} from './markdown'
import { templates, sample, sampleWithCover, blank, categories, purposes } from './templates'
import { Library } from './ReportLibrary'
import { folderOf, labelFor, readLabels, topicNames, listReports } from './library'
import type { useDeck } from './useDeck'
import { Inspector, type PickImage } from './Inspector'
import { Panels, ThemeDialog } from './Panels'
import { applyLayout, directive, group, type Layout } from './catalog'
import { figureLink } from './assets'
import { Slide } from './Slide'
import { Outline } from './Outline'
import { ReuseDialog } from './ReuseDialog'
import { Updates } from './Updates'
import { Settings } from './Settings'
import { scaledBlock, formatBlock, type BlockStyle } from './scale'
import { addBeside, pageFlow, removeBlock, rowAt, styleBlock, swapBlocks } from './flow'
import { exportSlides } from './pdf'
import './studio.css'
import './academic.css'
import './library.css'
import './outline.css'
import './reuse.css'

const views = [
  { name:'画布', icon:Monitor }, { name:'大纲', icon:ListTree }, { name:'源码', icon:Code2 },
] as const
type View = typeof views[number]['name']

export default function Studio({doc}: {doc:ReturnType<typeof useDeck>}) {
  const {deck, index, change} = doc
  const {source, pages, eol, issue} = deck
  const page = pages[index]
  const [view, setView] = useState<View>('画布')
  const [editing, setEditing] = useState<Span>()
  const [playing, setPlaying] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [overflow, setOverflow] = useState(false)
  const [tab,setTab] = useState('组件')
  const shelfPosition = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const theme = useRef<HTMLDialogElement>(null)
  const [themeOpen,setThemeOpen] = useState(false)
  const [library,setLibrary] = useState(false)
  const [settings,setSettings] = useState(false)
  useEffect(()=>window.facetDesktop?.library?.onShow(()=>{
    if (!doc.busy && !playing && !document.querySelector('dialog[open]')) setSettings(true)
  }),[doc.busy,playing])
  const [reuse,setReuse] = useState(false)
  const [initialTopic,setInitialTopic] = useState<string>()
  const [newTopic,setNewTopic] = useState('')
  const [options,setOptions] = useState<string[]>([])
  const [labels,setLabels] = useState(readLabels)
  const upload = useRef<HTMLInputElement>(null)
  const navigator = useRef<HTMLElement>(null)
  const code = useRef<HTMLTextAreaElement>(null)
  const drag = useRef<number | null>(null)
  const editingIndex = editing ? page.blocks.findIndex(b => b.start === editing.start && b.end === editing.end) : -1
  const row = editingIndex>=0 ? rowAt(pageFlow(deck,page),editingIndex) : undefined
  const first = index === 0, last = index === pages.length - 1

  function select(i: number) {
    if (i < 0 || i >= pages.length) return
    setEditing(undefined)
    change({source, index:i})
  }
  function switchView(next: View) {
    setEditing(undefined)
    setView(next)
  }
  function act(action: PageAction, target?: number, from = index) {
    setEditing(undefined)
    change(pageAction(deck, from, action, target))
  }
  function undo(redo = false) {
    setEditing(undefined)
    void doc.undo(redo)
  }
  function heading(kind: 'chapter' | 'title', value: string, i = index) {
    setEditing(undefined)
    const linked = i===0 && kind==='title' && linkedCover(deck)
    change({source:linked ? setName(deck,value) : setHeading(deck, pages[i], kind, value), index:i}, kind + i)
  }
  function add(value: string) {
    if (issue) return
    const next = appendBlock(deck, page, value)
    change({source:next.source, index})
    setEditing(next.span)
  }
  function insertLayout(layout:Layout) {
    const next = applyLayout(deck,index,layout)
    change(next)
    const slide = parseDeck(next.source).pages[next.index]
    setEditing(slide.blocks[0])
  }
  const pick:PickImage = (use,relink) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/png,image/jpeg,image/webp'
    input.multiple = !relink && !editing
    input.onchange = async () => {
      const keys = await doc.importImages(Array.from(input.files || []),relink)
      if (keys?.length) use(keys)
    }
    input.click()
  }
  function insertImages(keys:string[]) {
    if (issue || !keys.length) return
    const links = keys.map(key => figureLink(key))
    let next = {source,index}
    // A file drop fills empty figure slots only. Replacing an existing image is explicit.
    const target = editing ?? (page.blocks.length === 1 ? page.blocks[0] : undefined)
    const scaled = target && scaledBlock(slice(source,target))
    const active = scaled && directive(scaled.body.replace(/\r\n/g,'\n'))
    if (target && active && ['figure-left','figure-right','pair','gallery'].includes(active.kind)) {
      const parts = [...active.parts]
      for (const i of active.kind.startsWith('figure-') ? [0] : parts.keys()) {
        if (links.length && !parts[i].trim()) parts[i] = links.shift()!
      }
      if (links.length !== keys.length) {
        const value = formatBlock(normalizeEol(group(active.kind,...parts),eol),scaled,eol)
        next.source = patch(source,target,value)
        if (!links.length) {
          change(next)
          setEditing({start:target.start,end:target.start+value.length})
          return
        }
      }
    } else if (links.length === 1) {
      add(links[0])
      return
    }
    for (let i=0;i<links.length;i+=2) {
      const body = links[i+1] ? group('pair',links[i],links[i+1]) : links[i]
      next = applyLayout(parseDeck(next.source),next.index,{name:'插图',title:'实验结果',body})
    }
    change(next)
    setEditing(parseDeck(next.source).pages[next.index].blocks[0])
  }
  async function importFiles(files:File[]) {
    if (!files.length || issue) return
    const keys = await doc.importImages(files)
    if (keys) insertImages(keys)
  }
  function arrange(next:string,chosen:number,key?:string) {
    if (next===source || issue) return
    const span=parseDeck(next).pages[index].blocks[chosen]
    change({source:next,index},key)
    setEditing(span)
  }
  function resize(span:Span, updates:Partial<BlockStyle>, key?:string) {
    const i=page.blocks.findIndex(b=>b.start===span.start && b.end===span.end)
    if (i<0) return
    const selected=updates.split && editingIndex===i-1 ? editingIndex : i
    arrange(styleBlock(deck,page,i,updates),selected,key)
  }
  function addRight(value:string) {
    if (!row || row.split) return
    arrange(addBeside(deck,page,editingIndex,value),editingIndex+1)
  }
  function splitRow(right:number,ratio?:number) {
    if (!page.blocks[right] || right<=0) return
    const dragging=ratio && row?.split
    arrange(styleBlock(deck,page,right,{split:ratio}),editingIndex,dragging?'columns'+right:undefined)
  }
  function edit(value: string) {
    if (!editing) return
    const block=scaledBlock(slice(source,editing))
    const body=textareaEdit(block.body,value,eol)
    let text=formatBlock(body,block,eol)
    let next=patch(source,editing,text)
    const result = parseDeck(next)
    if (result.pages.length !== pages.length) {
      doc.setError('修改会改变页边界。请在源码中编辑分隔符或跨页内容。')
      return
    }
    // Keep a positioned text field in its column while the author clears it or
    // adds a paragraph. A bare blank line otherwise starts a new Markdown block.
    const positioned = row?.split || block.align || block.width || block.height || block.percent!==100
    if (positioned && !result.issue && !body.trimStart().startsWith(':::') &&
      (!body.trim() || /\n[ \t]*$/.test(body) || result.pages[index].blocks.length!==page.blocks.length)) {
      text=formatBlock('::: text'+eol+body+eol+':::',block,eol)
      next=patch(source,editing,text)
    }
    doc.setError('')
    change({source:next, index}, 'block' + editing.start)
    setEditing({start:editing.start, end:editing.start + text.length})
  }
  function moveBlock(direction: number) {
    if (editingIndex<0) return
    const other=editingIndex+direction
    arrange(swapBlocks(deck,page,editingIndex,other),other)
  }
  function remove() {
    if (editingIndex>=0) arrange(removeBlock(deck,page,editingIndex),-1)
    else edit('')
    setEditing(undefined)
  }
  function dragProps(i: number) {
    return {
      draggable: !issue,
      onDragStart: (e: DragEvent) => { drag.current = i; e.dataTransfer.effectAllowed = 'move' },
      onDragOver: (e: DragEvent) => { if (drag.current !== null) e.preventDefault() },
      onDrop: (e: DragEvent) => {
        e.preventDefault()
        if (drag.current !== null) act('move', i, drag.current)
        drag.current = null
      },
      onDragEnd: () => { drag.current = null },
    }
  }
  async function open(file?: File) {
    if (!file && !window.facetDesktop) { upload.current?.click(); return }
    if (!await doc.mayReplace()) return
    if (await doc.open(file)) switchView('画布')
  }
  function showTemplates(topic=deck.meta.topic) {
    setNewTopic(topic)
    void listReports().then(rows=>setOptions(topicNames(rows)),()=>setOptions([]))
    dialog.current?.showModal()
  }
  async function create(source: string) {
    if (!await doc.mayReplace() || !dialog.current?.open) return
    doc.replace({source:newTopic.trim()?setMeta(parseDeck(source),'topic',newTopic.trim()):source})
    setTab('组件')
    switchView('画布')
    dialog.current?.close()
  }
  function present() {
    setEditing(undefined)
    setPlaying(true)
  }
  async function print() {
    setExporting(true)
    doc.setError('')
    try { await exportSlides(deck,doc.images) }
    catch (error) { doc.setError((error as Error).message) }
    finally { setExporting(false) }
  }
  useEffect(() => {
    const current = navigator.current?.querySelector('[aria-current="page"]')
    current?.scrollIntoView({block:'nearest'})
  }, [index, view, playing])
  useEffect(() => {
    const field = code.current
    if (view !== '源码' || !field) return
    const prefix = normalizeEol(source.slice(0, page.start), '\n')
    field.focus()
    field.setSelectionRange(prefix.length, prefix.length)
    field.scrollTop = Math.max(0, (prefix.split('\n').length - 4) * 26)
  }, [view])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (library || reuse || doc.busy || e.isComposing || document.querySelector('dialog[open]')) return
      if (playing) {
        if (e.key === 'Escape') setPlaying(false)
        if (['ArrowRight','ArrowDown',' ','PageDown'].includes(e.key)) { e.preventDefault(); select(index + 1) }
        if (['ArrowLeft','ArrowUp','PageUp'].includes(e.key)) { e.preventDefault(); select(index - 1) }
        return
      }
      if (e.key === 'Escape') setEditing(undefined)
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase()
        if (k === 's') { e.preventDefault(); void doc.save(e.shiftKey) }
        if ((k === 'z' || k === 'y') && !(e.target instanceof HTMLInputElement && e.target.closest('.sd-library,.sd-template-save,.sd-insert'))) {
          e.preventDefault()
          undo(k === 'y' || e.shiftKey)
        }
        if (k === 'o') { e.preventDefault(); void open() }
        if (k === 'n') { e.preventDefault(); showTemplates() }
      }
    }
    function paste(e:ClipboardEvent) {
      if (library || reuse || doc.busy || playing || view!=='画布' || document.querySelector('dialog[open]')) return
      const files = Array.from(e.clipboardData?.files || []).filter(f=>f.type.startsWith('image/'))
      if (files.length) { e.preventDefault(); void importFiles(files) }
    }
    window.addEventListener('keydown', key)
    window.addEventListener('paste',paste)
    return () => {window.removeEventListener('keydown', key);window.removeEventListener('paste',paste)}
  })

  if (playing) return <div className="sd-show">
    <div className="sd-screen"><Slide deck={deck} images={doc.images} index={index} onJump={select} onOverflow={setOverflow}/></div>
    <div className="sd-controls">
      <button aria-label="上一页" disabled={first} onClick={() => select(index - 1)}><ChevronLeft/></button>
      {index + 1} / {pages.length}
      <button aria-label="下一页" disabled={last} onClick={() => select(index + 1)}><ChevronRight/></button>
      <button onClick={() => setPlaying(false)}><X size={16}/>退出放映</button>
    </div>
    {overflow && <div className="sd-show-warning">此页内容溢出，请返回画布调整</div>}
  </div>

  const msg = doc.error || (doc.draftFailed || doc.libraryError ? '本机文稿保存失败，请先手动保存到文件。' : issue)
  function showLibrary(topic?:string) {
    setInitialTopic(topic)
    setEditing(undefined)
    setLibrary(true)
  }
  return <div className={'sd-app' + (window.facetDesktop ? ' sd-desktop' : '')}
    onDragOver={e=>{if (e.dataTransfer.types.includes('Files')) e.preventDefault()}}
    onDrop={e=>{if (e.dataTransfer.files.length) {
      e.preventDefault()
      if (!library && !reuse && !document.querySelector('dialog[open]') && view==='画布') void importFiles(Array.from(e.dataTransfer.files))
    }}}>
    <header className="sd-header" inert={doc.busy}>
      <div className="sd-identity">
        <button className="sd-logo" aria-label="文稿库" title="打开本机文稿库" onClick={()=>showLibrary()}>
          <Layers size={23}/><span>Facet</span><small>文稿库</small>
        </button>
        <input aria-label="演示名称" placeholder="未命名演示" value={deck.title}
          disabled={!!issue} onChange={e => {
            setEditing(undefined)
            change({source:setName(deck, e.target.value), index}, 'name')
          }}/>
      </div>
      <nav className="sd-views">{views.map(({name,icon:Icon}) =>
        <button key={name} aria-pressed={view === name} onClick={() => switchView(name)}><Icon size={15}/>{name}</button>)}
      </nav>
      <div className="sd-actions">
        <button title="新建演示" aria-label="新建演示" disabled={doc.busy} onClick={() => showTemplates()}><FilePlus2 size={17}/></button>
        <button title={window.facetDesktop ? '打开 Markdown' : '打开 Markdown 或 ZIP 项目包'} aria-label="打开 Markdown" disabled={doc.busy} onClick={() => void open()}><FolderOpen size={18}/></button>
        <input hidden ref={upload} type="file" accept=".md,.markdown,.zip" onChange={e => {
          const file = e.target.files?.[0]
          if (file) void open(file)
          e.target.value = ''
        }}/>
        <button title="保存 Markdown" disabled={doc.busy} onClick={() => void doc.save()}><Save size={16}/>保存</button>
        {window.facetDesktop && <button aria-label="另存为" title="另存为" disabled={doc.busy} onClick={() => void doc.save(true)}><SaveAll size={16}/></button>}
        <button title="导出 PDF" aria-label="导出 PDF" disabled={exporting} onClick={() => void print()}><Download size={16}/>PDF</button>
        <button className="sd-accent" onClick={present}><Play size={14} fill="currentColor"/>放映</button>
      </div>
    </header>
    {msg && <div role="alert" className="sd-error"><AlertTriangle size={15}/>{msg}
      {issue && <button onClick={() => switchView('源码')}>查看源码</button>}
      {doc.error && <button aria-label="关闭提示" onClick={() => doc.setError('')}><X size={16}/></button>}
    </div>}
    <div inert={doc.busy} className={'sd-main sd-mode-' + views.findIndex(v => v.name === view)}>
      {view === '画布' && <aside className="sd-left">
        <div className="sd-row"><h3>幻灯片 <small>{pages.length}</small></h3>
          <button disabled={!!issue} title="新增幻灯片" aria-label="新增幻灯片" onClick={() => act('insert')}><Plus size={17}/></button>
        </div>
        <nav className="sd-thumbs" aria-label="幻灯片列表" ref={navigator}>
          {pages.map((p,i) => <button key={i} {...dragProps(i)}
            aria-label={'第 ' + (i + 1) + ' 页 ' + (p.title?.value || '未命名')} aria-current={i === index ? 'page' : undefined}
            onClick={() => select(i)}><span>{i+1}</span><Slide deck={deck} images={doc.images} index={i}/></button>)}
        </nav>
      </aside>}
      <main className="sd-work">
        <div className="sd-toolbar">
          <div>
            <button title="撤销" aria-label="撤销" disabled={!doc.canUndo} onClick={() => undo()}><Undo2/></button>
            <button title="重做" aria-label="重做" disabled={!doc.canRedo} onClick={() => undo(true)}><Redo2/></button>
          </div>
          {view !== '源码' && <div>
            <button disabled={!!issue} onClick={() => act('insert')}><Plus/>新增页</button>
            <button className="sd-reuse-launch" aria-label="复用页面" title="从同一课题的其他文稿中复用页面"
              disabled={!!issue} onClick={()=>{setEditing(undefined);setReuse(true)}}><CopyPlus/><span>复用页面</span></button>
            <button disabled={!!issue} title="复制当前页" aria-label="复制当前页" onClick={() => act('copy')}><Copy/></button>
            <button disabled={first || !!issue} title="上移当前页" aria-label="上移当前页" onClick={() => act('move', index - 1)}><ArrowUp/></button>
            <button disabled={last || !!issue} title="下移当前页" aria-label="下移当前页" onClick={() => act('move', index + 1)}><ArrowDown/></button>
            <button disabled={pages.length === 1 || !!issue} title="删除当前页" aria-label="删除当前页" onClick={() => act('remove')}><Trash2/></button>
          </div>}
          {view === '画布' && <div><button disabled={!!issue} onClick={()=>{setEditing(undefined);setThemeOpen(true);theme.current?.showModal()}}><Palette/>主题</button></div>}
          {view === '源码' && <span>Markdown · UTF-8 · 用独立的 --- 行分隔页面</span>}
        </div>
        {view === '画布' && <div className="sd-stage">
          <div className="sd-screen"><Slide deck={deck} images={doc.images} index={index} editing={editing} onJump={select} onOverflow={setOverflow}
            onResize={issue ? undefined : resize} onHeading={heading} onEdit={range => range ? setEditing(range) : add('在这里写下你的观点。')}/></div>
          {overflow && <div role="alert" className="sd-overflow"><AlertTriangle size={15}/>第 {index+1} 页内容溢出，请精简内容或手动拆页。</div>}
        </div>}
        {view === '大纲' && <Outline deck={deck} index={index}
          heading={heading} select={select} dragProps={dragProps}
          edit={i=>{select(i);setView('画布')}}/>}
        {view === '源码' && <textarea className="sd-code" ref={code} aria-label="Markdown 源码" spellCheck={false}
          value={source} onChange={e => {
            const next = textareaEdit(source, e.target.value, eol)
            const at = originalOffset(next, e.target.selectionStart)
            change({source:next, index:pageAt(parseDeck(next), at)},'source')
          }} onSelect={e => {
            const field = e.currentTarget
            if (field.value !== normalizeEol(source, '\n')) return
            const at = originalOffset(source, field.selectionStart)
            const current = pageAt(deck, at)
            if (current !== index) select(current)
          }}/>}
      </main>
      {view === '画布' && <aside className="sd-right">
        {editing ? <Inspector source={source} editing={editing} key={editing.start} onChange={edit} images={doc.images} pick={pick}
          first={editingIndex <= 0} last={editingIndex < 0 || editingIndex >= page.blocks.length - 1}
          row={row} addRight={addRight} splitRow={splitRow} remove={remove} index={editingIndex}
          onResize={(changes,key)=>resize(editing,changes,key && key+editing.start)} move={moveBlock} onDone={() => setEditing(undefined)}/> :
          <Panels position={shelfPosition} deck={deck} index={index} images={doc.images} refs={doc.refs} missing={doc.missing} pick={pick}
            onAdd={add} insertImages={insertImages} newDeck={()=>showTemplates()} select={select}
            onLayout={insertLayout} onError={doc.setError} tab={tab} setTab={setTab}/>}
      </aside>}
    </div>
    <footer className="sd-status">
      <button className="sd-category" disabled={doc.busy} onClick={()=>showLibrary(deck.meta.topic.trim())}><FolderOpen size={14}/>{deck.meta.topic||'未归档'} / {labelFor(folderOf(deck.meta.category),labels)}</button>
      <span role="status"><Check size={13}/>{doc.notice || (doc.draftFailed || doc.libraryError ? '本机草稿不可用' :
        doc.dirty ? '本机文稿 · 未保存到文件' : doc.file.name || (source === sample ? '示例演示 · 模拟数据' : '本机文稿'))}</span>
      <button className="sd-settings-button" disabled={doc.busy} title="设置" onClick={()=>setSettings(true)}><SettingsIcon size={14}/>设置</button>
      {window.facetDesktop?.updates && <Updates doc={doc}/>}
      <span>第 {index+1} / {pages.length} 页</span><span>16:9</span>
    </footer>
    <dialog className="sd-dialog sd-theme-dialog" ref={theme} onClose={()=>setThemeOpen(false)}>
      {themeOpen && <ThemeDialog deck={deck} images={doc.images} onChange={(source,key)=>change({source,index},key)} close={()=>theme.current?.close()}/>}
    </dialog>
    {reuse && <ReuseDialog doc={doc} labels={labels} close={()=>setReuse(false)}
      library={()=>{setReuse(false);showLibrary()}}/>}
    {settings && <Settings doc={doc} close={()=>setSettings(false)}/>}
    {library && <Library doc={doc} labels={labels} initialTopic={initialTopic} settings={()=>setSettings(true)} updateLabels={setLabels} close={()=>setLibrary(false)}
      editing={()=>{setLibrary(false);setTab('组件');switchView('画布')}}
      open={()=>{setLibrary(false);void open()}} create={topic=>{setLibrary(false);showTemplates(topic)}}/>}
    <dialog className="sd-new" ref={dialog}>
      <header><h2>新建演示</h2><button aria-label="关闭" onClick={() => dialog.current?.close()}><X size={18}/></button></header>
      <p>每套模板都包含封面和可改写的提纲。文稿会自动归入对应分类。</p>
      <label className="sd-topic-choice">所属课题<input list="sd-topic-options" value={newTopic} onChange={e=>setNewTopic(e.target.value)}
        placeholder="选择或输入课题名，留空稍后归档"/><datalist id="sd-topic-options">{options.map(t=><option key={t}>{t}</option>)}</datalist></label>
      {categories.map(c=><section key={c}>
        <div className="sd-purpose"><h3>{labels[c]}</h3><p>{purposes[c]}</p></div>
        <div>{templates.filter(t=>t.category===c).map(t=><button key={t.name} onClick={()=>create(t.source)}>
          <strong>{t.name}</strong><span>{t.count} 页</span><small>{t.description}</small></button>)}</div>
      </section>)}
      <footer>
        <button onClick={()=>create(blank)}><Plus size={16}/>空白演示</button>
        <button onClick={()=>create(sampleWithCover)}>
          <BookOpen size={16}/>学术示例</button>
      </footer>
    </dialog>
  </div>
}
