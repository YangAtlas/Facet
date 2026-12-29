import {ExportDialog} from './ExportDialog'
import {FindDialog} from './Workbench'
import {Reviews} from './Reviews'
import {MaterialsDialog} from './MaterialsDialog'
import {Citations} from './Citations'
import {withDefaultStyle} from './ThemeSettings'
import {gallery} from './results'
import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import {
  AlertTriangle, ArrowDown, ArrowUp, BookOpen, Check, EyeOff, LayoutGrid, MessageSquare, Search, LibraryBig,
  ClipboardPaste, Code2, Copy, CopyPlus, Files, Download, FilePlus2, FolderOpen, Layers, ListTree, Monitor, Play,
  Paintbrush, Plus, Redo2, Save, SaveAll, Settings as SettingsIcon, Trash2, Undo2, X, Palette,
} from 'lucide-react'
import {
  appendBlock, normalizeEol, originalOffset, pageAction, pageAt, parseDeck, patch, setHeading, setName, slice, textareaEdit,
  setSlideOptions, type SlideOptions, type PageAction, type Span, linkedCover, setMeta,
} from './markdown'
import { templates, sample, sampleWithCover, blank, categories, purposes } from './templates'
import { CopyMenu } from './CopyMenu'
import { DocumentTabs } from './DocumentTabs'
import { Library } from './ReportLibrary'
import { folderOf, labelFor, readLabels, topicNames, listReports } from './library'
import type { useDeck } from './useDeck'
import { Inspector, type PickImage } from './Inspector'
import { Panels, ThemeDialog } from './Panels'
import { applyLayout, directive, group, type Layout } from './catalog'
import { figureLink } from './assets'
import { LayerTools, MultiPanel, useSelection } from './Selection'
import { Slide } from './Slide'
import { Sorter } from './Sorter'
import { Presentation, presenterWindow } from './Presentation'
import { Outline } from './Outline'
import { capture, type Clip } from './reuse'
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
import './arrange.css'
import './presentation.css'
import './research.css'

const views = [
  { name:'画布', icon:Monitor }, { name:'大纲', icon:ListTree }, { name:'浏览', icon:LayoutGrid }, { name:'源码', icon:Code2 },
] as const
type View = typeof views[number]['name']

export default function Studio({doc}: {doc:ReturnType<typeof useDeck>}) {
  const {deck, index, change} = doc
  const {source, pages, eol, issue} = deck
  const page = pages[index]
  const {view,editing,panel:tab}=doc.editor
  const setView=(view:View)=>doc.setEditor({view})
  const setEditing=(editing?:Span,focusField=false)=>doc.setEditor({editing,focusField,selection:undefined})
  const setTab=(panel:string)=>doc.setEditor({panel})
  const [clip,setClip]=useState<Clip>()
  const [menu,setMenu]=useState<{x:number;y:number}>()
  const [playing, setPlaying] = useState<{speaker?:Window|null}>()
  const [output,setOutput]=useState(false)
  const [exporting, setExporting] = useState(false)
  const [zoom,setZoom]=useState(0)
  const [overflow, setOverflow] = useState(false)
  const shelfPosition = useRef(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const theme = useRef<HTMLDialogElement>(null)
  const [themeOpen,setThemeOpen] = useState(false)
  const [citing,setCiting]=useState(false)
  const [tool,setTool]=useState<'find'|'materials'|'review'>()
  const pending=pages.reduce((n,p)=>n+(p.options?.comments?.filter(c=>!c.resolved).length||0),0)
  const tools={doc,close:()=>setTool(undefined),locate:(i:number,block?:number)=>{
    select(i)
    doc.setEditor({view:'画布',editing:block===undefined?undefined:pages[i].blocks[block],focusField:false})
    setTool(undefined)
  }}
  const [library,setLibrary] = useState(false)
  const [settings,setSettings] = useState(false)
  useEffect(()=>{
    const host=selected.stage.current
    if(!host) return
    function wheel(e:WheelEvent) {
      if(!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const width=host!.querySelector('.sd-screen')!.getBoundingClientRect().width
      setZoom(Math.max(25,Math.min(250,Math.round(width/12)-Math.sign(e.deltaY)*5)))
    }
    host.addEventListener('wheel',wheel,{passive:false})
    return ()=>host.removeEventListener('wheel',wheel)
  },[doc.project,view,playing])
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
  const selected=useSelection(doc,editingIndex)
  const multi=selected.pages.length>1
  const fromPage=selected.pages[0], toPage=selected.pages.at(-1)!
  const pasteAt=selected.ids.at(-1) ?? -1


  function select(i: number) {
    if (i < 0 || i >= pages.length) return
    setEditing(undefined)
    change({source, index:i})
  }
  function browseThumb(event:React.KeyboardEvent<HTMLButtonElement>,i:number) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
    let next:number
    switch (event.key) {
      case 'ArrowUp': next=Math.max(0,i-1); break
      case 'ArrowDown': next=Math.min(pages.length-1,i+1); break
      case 'Home': next=0; break
      case 'End': next=pages.length-1; break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
    selected.selectPage(next,event)
    const target=navigator.current?.children[next] as HTMLButtonElement|undefined
    target?.focus({preventScroll:true})
    target?.scrollIntoView({block:'nearest',inline:'nearest'})
  }
  function switchView(next: View) {
    setEditing(undefined)
    setView(next)
  }
  function act(action: PageAction, target?: number, from = index) {
    if (action==='move' || action==='remove') {
      setEditing(undefined)
      selected.movePages(action==='move'?target:undefined,selected.pages.includes(from)?selected.pages:[from])
      return
    }
    if (multi && selected.pages.includes(from) && action==='copy') {
      try {void doc.paste(capture(deck,index,doc.images,undefined,selected.pages),-1,toPage)}
      catch(e){doc.setError((e as Error).message)}
      return
    }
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
    setEditing(next.span,true)
  }
  function insertLayout(layout:Layout) {
    const next = applyLayout(deck,index,layout)
    change(next)
    const slide = parseDeck(next.source).pages[next.index]
    setEditing(slide.blocks[0],true)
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
        if (active.kind==='gallery') parts.push(...links.splice(0,6-parts.length))
        const value = formatBlock(normalizeEol(active.kind==='gallery'?gallery(parts,active.grid):group(active.kind,...parts),eol),scaled,eol)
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
    while (links.length) {
      const batch=links.splice(0,links.length===7?5:6)
      const body = batch.length>2 ? gallery(batch,{numbered:true}) : batch.length===2 ? group('pair',...batch) : batch[0]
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
  function edit(value:string,atomic=false) {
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
    const positioned = block.anchor || block.free || row?.split || block.align || block.width || block.height || block.percent!==100
    if (positioned && !result.issue && !body.trimStart().startsWith(':::') &&
      (!body.trim() || /\n[ \t]*$/.test(body) || result.pages[index].blocks.length!==page.blocks.length)) {
      text=formatBlock('::: text'+eol+body+eol+':::',block,eol)
      next=patch(source,editing,text)
    }
    doc.setError('')
    change({source:next, index},atomic?undefined:'block'+editing.start)
    setEditing({start:editing.start, end:editing.start + text.length},doc.editor.focusField)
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
    await doc.open(file)
  }
  function showTemplates(topic=deck.meta.topic) {
    setNewTopic(topic)
    void listReports().then(rows=>setOptions(topicNames(rows)),()=>setOptions([]))
    dialog.current?.showModal()
  }
  async function create(source: string) {
    if (!dialog.current?.open) return
    await doc.create(withDefaultStyle(newTopic.trim()?setMeta(parseDeck(source),'topic',newTopic.trim()):source))
    dialog.current?.close()
  }
  function showMenu(event:MouseEvent,i=index) {
    if (issue || doc.busy || !(event.target instanceof Element) ||
        event.target.closest('textarea,input,a,select,[contenteditable=true]')) return
    event.preventDefault()
    const block=event.target.closest<HTMLElement>('.sd-stage [data-block-index]')
    if (block) {
      const id=Number(block.dataset.blockIndex)
      if (!selected.ids.includes(id)) selected.selectBlock(page.blocks[id])
    } else if (!multi || !selected.pages.includes(i)) select(i)
    setMenu({x:event.clientX,y:event.clientY})
  }
  function copy(block?:number,event?:ClipboardEvent) {
    try {
      const value=capture(deck,index,doc.images,block,block===undefined?selected.pages:selected.ids)
      setClip(value)
      // The system clipboard receives Markdown only. Pixel data stays in the
      // window and is used only for the matching copy, including across tabs.
      const text=value.text || '## '
      if (event?.clipboardData) {
        event.preventDefault()
        event.clipboardData.setData('text/plain',text)
      } else void window.navigator.clipboard?.writeText(text).catch(()=>{})
      doc.setError('')
      doc.setNotice((value.kind==='page'?(multi?'已复制 '+selected.pages.length+' 页':'已复制第 '+(index+1)+' 页'):'已复制组件')+' · 可切换文稿粘贴')
    } catch (e) { doc.setError((e as Error).message) }
  }
  function duplicate() {
    if (editingIndex<0) {act('copy');return}
    try { void doc.paste(capture(deck,index,doc.images,editingIndex,selected.ids),pasteAt) }
    catch (e) { doc.setError((e as Error).message) }
  }
  function configure(options:SlideOptions) {
    const ids=view==='浏览'?selected.pages:[index]
    const next=setSlideOptions(deck,ids,options)
    if (next===source) return
    change({source:next,index},'notes' in options?'notes'+index:undefined)
    if (view==='浏览') doc.setEditor({selection:doc.editor.selection})
  }
  function present(speaker=false) {
    if (selected.brush) selected.format()
    setEditing(undefined)
    setPlaying({speaker:speaker?presenterWindow():undefined})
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
  }, [index, view, playing,doc.project])
  useEffect(() => {
    const field = code.current
    if (view !== '源码' || !field) return
    const prefix = normalizeEol(source.slice(0, page.start), '\n')
    field.focus()
    field.setSelectionRange(prefix.length, prefix.length)
    field.scrollTop = Math.max(0, (prefix.split('\n').length - 4) * 26)
  }, [view,doc.project])
  useEffect(() => {
    const field=(target:EventTarget|null)=>target instanceof HTMLElement &&
      (target.isContentEditable || target.matches('input, textarea, select'))
    function key(e: KeyboardEvent) {
      if (library || reuse || doc.busy || e.isComposing || document.querySelector('dialog[open]')) return
      if (menu) setMenu(undefined)
      if (playing) return
      if (e.key === 'Escape') {
        if (selected.brush) selected.format()
        else setEditing(undefined)
        return
      }
      if (!field(e.target) && selected.shortcut(e)) return
      if (e.ctrlKey || e.metaKey) {
        const k = e.key.toLowerCase()
        if(k==='f' && !issue){e.preventDefault();setTool('find');return}
        if(k==='m' && e.altKey && !issue){e.preventDefault();setTool('review');return}
        if ((k==='tab' && e.ctrlKey || k==='pageup' || k==='pagedown') && doc.tabs.length>1) {
          e.preventDefault()
          const n=doc.tabs.findIndex(t=>t.id===doc.project)
          const direction=k==='pageup' || k==='tab' && e.shiftKey ? -1 : 1
          void doc.switchTab(doc.tabs[(n+direction+doc.tabs.length)%doc.tabs.length].id)
          return
        }
        if (window.facetDesktop && !e.shiftKey) {
          if (k==='w') {e.preventDefault();void doc.closeTab(doc.project);return}
          if (k==='t') {e.preventDefault();showTemplates();return}
          if (/^[1-9]$/.test(k)) {
            const next=k==='9'?doc.tabs.at(-1):doc.tabs[Number(k)-1]
            if (next) {e.preventDefault();void doc.switchTab(next.id)}
            return
          }
        }
        if (k==='d' && !issue && view!=='源码' && !field(e.target)) {
          e.preventDefault()
          duplicate()
          return
        }
        if (k === 's') { e.preventDefault(); void doc.save(e.shiftKey) }
        if ((k === 'z' || k === 'y') && !(e.target instanceof HTMLInputElement && e.target.closest('.sd-library,.sd-template-save,.sd-insert'))) {
          e.preventDefault()
          undo(k === 'y' || e.shiftKey)
        }
        if (k === 'o') { e.preventDefault(); void open() }
        if (k === 'n') { e.preventDefault(); showTemplates() }
      }
    }
    function blocked() {
      return library || reuse || doc.busy || playing || view==='源码' || !!document.querySelector('dialog[open]')
    }
    function onCopy(e:ClipboardEvent) {
      if (blocked() || issue || e.defaultPrevented || field(e.target) || window.getSelection()?.toString()) return
      copy(editingIndex>=0?editingIndex:undefined,e)
    }
    function paste(e:ClipboardEvent) {
      if (blocked() || e.defaultPrevented || !e.clipboardData) return
      const files=Array.from(e.clipboardData.files).filter(f=>f.type.startsWith('image/'))
      if (files.length && view==='画布') {e.preventDefault();void importFiles(files);return}
      if (!clip || field(e.target) || issue || (view!=='画布' && clip.kind==='block')) return
      const text=normalizeEol(e.clipboardData.getData('text/plain'),'\n')
      if (text!==normalizeEol(clip.text || '## ','\n')) return
      e.preventDefault()
      void doc.paste(clip,pasteAt,clip.kind==='page'?toPage:index)
    }
    window.addEventListener('keydown',key)
    window.addEventListener('copy',onCopy)
    window.addEventListener('paste',paste)
    return ()=>{
      window.removeEventListener('keydown',key)
      window.removeEventListener('copy',onCopy)
      window.removeEventListener('paste',paste)
    }
  })

  if (playing) return <Presentation deck={deck} index={index} images={doc.images} initial={playing.speaker}
    select={select} close={()=>setPlaying(undefined)}/>

  const msg = doc.error || (doc.draftFailed || doc.libraryError ? '本机文稿保存失败，请先手动保存到文件。' : issue)
  function showLibrary(topic?:string) {
    setInitialTopic(topic)
    setLibrary(true)
  }
  return <div className={'sd-app' + (window.facetDesktop ? ' sd-desktop' : '')}
    onDragOver={e=>{if (e.dataTransfer.types.includes('Files')) e.preventDefault()}}
    onDrop={e=>{if (e.dataTransfer.files.length) {
      e.preventDefault()
      if (!library && !reuse && !document.querySelector('dialog[open]') && view==='画布') void importFiles(Array.from(e.dataTransfer.files))
    }}}>
    {menu && <CopyMenu position={menu} component={editingIndex>=0} clip={clip}
      review={()=>setTool('review')}
      copy={()=>copy(editingIndex>=0?editingIndex:undefined)} paste={()=>clip && void doc.paste(clip,pasteAt,clip.kind==='page'?toPage:index)}
      duplicate={duplicate} close={()=>setMenu(undefined)}/>}
    <DocumentTabs doc={doc} add={()=>showTemplates()}/>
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
        <button className="sd-output" aria-label="检查与导出" title="检查与导出 · PPTX / PDF / PNG / 讲义 / Beamer" disabled={exporting || doc.busy} onClick={()=>setOutput(true)}>检查与导出</button>
        <button className="sd-accent" onClick={()=>present()}><Play size={14} fill="currentColor"/>放映</button>
      </div>
    </header>
    {msg && <div role="alert" className="sd-error"><AlertTriangle size={15}/>{msg}
      {issue && <button onClick={() => switchView('源码')}>查看源码</button>}
      {doc.error && <button aria-label="关闭提示" onClick={() => doc.setError('')}><X size={16}/></button>}
    </div>}
    <div key={doc.project} id="sd-editor" role="tabpanel" aria-disabled={doc.busy} inert={doc.busy} className={'sd-main sd-mode-' + views.findIndex(v => v.name === view)}>
      {view === '画布' && <aside className="sd-left">
        <div className="sd-row"><h3>幻灯片 <small>{multi?'已选 '+selected.pages.length:pages.length}</small></h3>
          <button disabled={!!issue} title="新增幻灯片" aria-label="新增幻灯片" onClick={() => act('insert')}><Plus size={17}/></button>
        </div>
        <nav className="sd-thumbs" aria-label="幻灯片列表" ref={navigator}>
          {pages.map((p,i) => <button key={i} {...dragProps(i)} onContextMenu={e=>showMenu(e,i)}
            aria-label={'第 ' + (i + 1) + ' 页 ' + (p.title?.value || '未命名')} aria-current={i === index ? 'page' : undefined}
            aria-pressed={selected.pages.includes(i)} title="↑ ↓ 切换，Shift 连选，Ctrl 或 ⌘ 多选"
            onKeyDown={event=>browseThumb(event,i)}
            onClick={event=>{event.currentTarget.focus({preventScroll:true});selected.selectPage(i,event)}}><span>{i+1}{p.options?.backup && <EyeOff aria-label="备用页" size={13}/>}
              {p.options?.comments?.some(c=>!c.resolved) && <MessageSquare size={12} aria-label="有待处理批注"/>}</span><Slide deck={deck} images={doc.images} index={i}/></button>)}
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
            <button disabled={!!issue} title="复制幻灯片到剪贴板" aria-label="复制幻灯片" onClick={()=>copy()}><Copy/><span className="sd-clip-label">复制页</span></button>
            <button disabled={!!issue || !clip || (view!=='画布' && clip.kind==='block')}
              title={clip?.kind==='block'?'粘贴组件到当前页':'在当前页后粘贴幻灯片'}
              aria-label={clip?.kind==='block'?'粘贴组件':'粘贴幻灯片'}
              onClick={()=>clip && void doc.paste(clip,pasteAt,clip.kind==='page'?toPage:index)}><ClipboardPaste/><span className="sd-clip-label">{clip?.kind==='block'?'粘贴组件':clip?'粘贴页':'粘贴'}</span></button>
            <button disabled={!!issue} title="在下方创建当前页副本" aria-label="复制当前页" onClick={() => act('copy')}><Files/></button>
            <button disabled={fromPage===0 || !!issue} title="上移所选页" aria-label="上移当前页" onClick={() => act('move', fromPage - 1)}><ArrowUp/></button>
            <button disabled={toPage===pages.length-1 || !!issue} title="下移所选页" aria-label="下移当前页" onClick={() => act('move', toPage + 1)}><ArrowDown/></button>
            <button disabled={pages.length === selected.pages.length || !!issue} title="删除所选页" aria-label="删除当前页" onClick={() => act('remove')}><Trash2/></button>
          </div>}
          {view === '画布' && <div>
            <button className="sd-brush" title="选中组件，点击格式刷，再点击目标组件" aria-label="格式刷"
              aria-pressed={!!selected.brush} disabled={!!issue || !selected.brush && selected.ids.length!==1}
              onClick={selected.format}><Paintbrush/><span className="sd-clip-label">格式刷</span></button>
            <button disabled={!!issue} onClick={()=>{setEditing(undefined);setThemeOpen(true);theme.current?.showModal()}}><Palette/>主题</button></div>}
          {view === '源码' && <span>Markdown · UTF-8 · 用独立的 --- 行分隔页面</span>}
        </div>
        {view === '画布' && <div ref={selected.stage} className={'sd-stage'+(zoom?' sd-magnified':'')+(selected.brush?' sd-painting':'')} onContextMenu={e=>showMenu(e)}
          onClick={e=>{
            if ((e.target as Element).closest('.sd-block, .sd-selection-box, button, input, textarea, a')) return
            setEditing(undefined)
          }}>
          <div className="sd-screen" style={zoom?{width:zoom*12}:undefined}><Slide deck={deck} images={doc.images} index={index} editing={editing} onJump={select} onOverflow={setOverflow}
            selected={selected.ids} onTransform={issue?undefined:selected.move}
            onResize={issue ? undefined : resize} onHeading={heading} onEdit={(range,event) => range ? selected.selectBlock(range,event) : add('在这里写下你的观点。')}/></div>
          {selected.brush && <div className="sd-paint-hint">点击目标组件应用格式 · Esc 取消</div>}
          {overflow && <div role="alert" className="sd-overflow"><AlertTriangle size={15}/>第 {index+1} 页内容溢出，请精简内容或手动拆页。</div>}
        </div>}
        {view === '浏览' && <Sorter deck={deck} index={index} images={doc.images} selected={selected.pages} change={change}
          menu={showMenu} select={selected.selectPage} pick={selected.pickPages} dragProps={dragProps}
          configure={configure} edit={i=>{select(i);setView('画布')}}/>}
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
        {selected.ids.length>1 ? <MultiPanel selected={selected} copy={()=>copy(editingIndex)} duplicate={duplicate} close={()=>setEditing(undefined)}/> :
          editing ? <Inspector layerTools={<LayerTools selected={selected}/>} layout={selected.layout} source={source} editing={editing} key={editing.start} onChange={edit} focusField={doc.editor.focusField} copy={()=>copy(editingIndex)} images={doc.images} pick={pick}
          first={editingIndex <= 0} last={editingIndex < 0 || editingIndex >= page.blocks.length - 1}
          row={row} addRight={addRight} splitRow={splitRow} remove={remove} index={editingIndex}
          onResize={(changes,key)=>resize(editing,changes,key && key+editing.start)} move={moveBlock} onDone={() => setEditing(undefined)}/> :
          <Panels configure={configure} presenter={()=>present(true)} position={shelfPosition} deck={deck} index={index} images={doc.images} refs={doc.refs} missing={doc.missing} pick={pick}
            onAdd={add} insertImages={insertImages} newDeck={()=>showTemplates()} select={select}
            busy={doc.busy} onLayout={insertLayout} onError={doc.setError} tab={tab} setTab={setTab}/>}
      </aside>}
    </div>
    <footer className="sd-status">
      <button className="sd-category" disabled={doc.busy} onClick={()=>showLibrary(deck.meta.topic.trim())}><FolderOpen size={14}/>{deck.meta.topic||'未归档'} / {labelFor(folderOf(deck.meta.category),labels)}</button>
      <span role="status"><Check size={13}/>{doc.notice || (doc.draftFailed || doc.libraryError ? '本机草稿不可用' :
        doc.dirty ? '本机文稿 · 未保存到文件' : doc.file.name || (source === sample ? '示例演示 · 模拟数据' : '本机文稿'))}</span>
      <button className="sd-utility" title="查找替换 · Ctrl / ⌘ + F" aria-label="查找替换" disabled={doc.busy || !!issue} onClick={()=>setTool('find')}><Search size={14}/><span>查找替换</span></button>
      <button className="sd-utility" title="批注" aria-label="批注" disabled={doc.busy || !!issue} onClick={()=>setTool('review')}><MessageSquare size={14}/><span>批注</span>{pending>0 && <b>{pending}</b>}</button>
      <button className="sd-utility" title="课题素材库" aria-label="课题素材库" disabled={doc.busy || !!issue} onClick={()=>{setEditing(undefined);setTool('materials')}}><LibraryBig size={14}/><span>课题素材库</span></button>
      <button disabled={doc.busy || !!issue} onClick={()=>{setEditing(undefined);setCiting(true)}}><BookOpen size={14}/>文献库</button>
      <button className="sd-settings-button"  disabled={doc.busy} title="设置" onClick={()=>setSettings(true)}><SettingsIcon size={14}/>设置</button>
      {window.facetDesktop?.updates && <Updates doc={doc}/>}
      {view==='画布' && <select className="sd-zoom" aria-label="画布缩放" value={zoom} onChange={e=>setZoom(+e.target.value)}>
        <option value={0}>适应窗口</option>
        {[...new Set([50,75,100,125,150,200,250,...(zoom?[zoom]:[])])].sort((a,b)=>a-b).map(n=><option value={n} key={n}>{n}%</option>)}
      </select>}
      <span>第 {index+1} / {pages.length} 页</span><span>16:9</span>
    </footer>
    <dialog className="sd-dialog sd-theme-dialog" ref={theme} onClose={()=>setThemeOpen(false)}>
      {themeOpen && <ThemeDialog deck={deck} images={doc.images} onChange={(source,key)=>change({source,index},key)} close={()=>theme.current?.close()}/>}
    </dialog>
    {reuse && <ReuseDialog doc={doc} labels={labels} close={()=>setReuse(false)}
      library={()=>{setReuse(false);showLibrary()}}/>}
    {output && <ExportDialog deck={deck} index={index} images={doc.images} selected={selected.pages}
      edit={i=>{select(i);setView('画布');setOutput(false)}} close={()=>setOutput(false)}/>}
    {tool==='find' && <FindDialog {...tools}/>}
    {tool==='review' && <Reviews {...tools} selected={selected.ids.length===1?editingIndex:-1}/>}
    {tool==='materials' && <MaterialsDialog {...tools} library={()=>{setTool(undefined);showLibrary()}}/>}
    {citing && <Citations deck={deck} index={index} change={change} close={()=>setCiting(false)}/>}
    {settings && <Settings doc={doc} close={()=>setSettings(false)}/>}
    {library && <Library doc={doc} labels={labels} initialTopic={initialTopic} settings={()=>setSettings(true)} updateLabels={setLabels} close={()=>setLibrary(false)}
      editing={()=>setLibrary(false)}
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
