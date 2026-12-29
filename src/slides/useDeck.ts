import { useEffect, useMemo, useRef, useState } from 'react'
import { download } from '../core/export'
import { parseDeck, type Frame } from './markdown'
import { blank, sample } from './templates'
import { copyLibrary, entryFor, picturesFor, writeEntry, type DocumentEntry } from './library'
import { copyPages, pasteClip, type Clip, type PageCopy } from './reuse'
import { addRaster, libraryBytes, total, bundle, draftImages, validImagePath, linkedImages, openBundle, referencedAssets, references, type Assets } from './assets'

import {librarySession, persist, push, restore, session, tabTitle, type Session} from './sessions'

const fileLimit = 4 * 1024 * 1024

export function useDeck() {
  const [workspace,setWorkspace]=useState(restore)
  const {tabs,project}=workspace
  function setTabs(next:Session[] | ((tabs:Session[])=>Session[])) {
    setWorkspace(prev=>({...prev,tabs:typeof next==='function'?next(prev.tabs):next}))
  }
  const current=tabs.find(tab=>tab.id===project)!
  const {deck,images,imageDirty,file,history,storage}=current
  const {source}=deck
  function update(changes:Partial<Session>) {
    setTabs(previous=>previous.map(tab=>tab.id===project?{...tab,...changes}:tab))
  }
  function setFrame(frame:Frame) {
    update({deck:frame.source===source?deck:parseDeck(frame.source),index:frame.index,selection:undefined})
  }
  const writing = useRef(Promise.resolve(true))
  const [libraryError,setLibraryError] = useState(false)
  const [imageError,setImageError] = useState(false)
  const restoring=workspace.recover
  const [error, setError] = useState('')
  const [draftFailed, setDraftFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const index = Math.min(Math.max(current.index, 0), deck.pages.length - 1)
  const dirty = source !== file.source || imageDirty
  const refs = useMemo(() => references(deck),[deck])
  const missing = [...refs.keys()].filter(key => !Object.hasOwn(images,key))
  const desktop = window.facetDesktop
  const order=JSON.stringify(tabs.map(t=>[t.id,tabTitle(t)]))
  useEffect(() => {
    if (!restoring && !imageError) setDraftFailed(!persist({source,index},project,tabs))
  }, [source,index,project,order,restoring,imageError])
  useEffect(() => {
    if (!restoring) return
    async function recover() {
      const id=project
      const entry=await entryFor(id)
      const value=await picturesFor(id) ?? await draftImages(id)
      storage.created=entry?.created ?? entry?.updated ?? Date.now()
      // The draft cache and the library can fail independently. Never replay
      // stale localStorage over a newer, successful library write.
      const conflict=entry && !entry.trashed && entry.source!==source
      if (conflict && storage.draftTime!==undefined && entry.updated>storage.draftTime) {
        storage.saved={source:entry.source,images:value}
        update({deck:parseDeck(entry.source),images:value})
        setNotice('已恢复文稿库中较新的版本')
      } else if (entry?.trashed || conflict) {
        // A newer unsynced draft or a legacy draft with no timestamp may
        // contain real edits. Recover it separately, keeping the original.
        const fresh=crypto.randomUUID()
        if (conflict) setNotice('草稿与文稿库内容不同，已单独恢复草稿，原稿仍在文稿库中')
        setWorkspace({project:fresh,recover:false,tabs:tabs.map(t=>t.id===id?{...t,images:value,id:fresh}:t)})
      } else {
        if (entry?.source===source) storage.saved={source,images:value}
        update({images:value})
      }
    }
    recover().catch(() => setImageError(true)).finally(()=>setWorkspace(prev=>({...prev,recover:false})))
  },[])
  useEffect(()=>{
    if (restoring || imageError) return
    const previous=storage.saved
    if (!previous && !file.name && (source===sample || source===blank) && !Object.keys(images).length) return
    if (previous?.source===source && previous.images===images) return
    const record={source,images}
    storage.saved=record
    const entry={id:project,source,created:storage.created,updated:Date.now(),filename:file.name}
    // A pending image write must finish before the next text-only save can rely on it.
    writing.current=writing.current.then(ok=>writeEntry(entry,
      ok && previous?.images===images ? undefined : images)).then(()=>{
        setLibraryError(false)
        return true
      },()=>{
        if (storage.saved===record) storage.saved=undefined
        setLibraryError(true)
        return false
      })
  },[source,images,restoring,file,imageError,storage])
  function updateImages(next:Assets) {
    update({images:next})
    setImageError(false)
  }
  const paths = JSON.stringify(missing.filter(validImagePath))
  useEffect(() => {
    if (!file.token || !desktop || paths === '[]' || busy) return
    let cancelled = false
    const token = file.token
    const timer = setTimeout(async () => {
      try {
        const result = await linkedImages(await desktop.slideImages({token, refs:JSON.parse(paths)}),images)
        if (cancelled) return
        if (Object.keys(result).length) updateImages({...result,...images})
      } catch (e) { if (!cancelled) setError((e as Error).message) }
    },180)
    return () => { cancelled = true; clearTimeout(timer) }
  },[paths,desktop,file.token,images,busy])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(id)
  }, [notice])

  function change(next: Frame, key?: string, added?:Assets) {
    const h = history
    if (next.source !== source) {
      const now = Date.now()
      if (!key || h.key !== key || now - h.time > 850) push(h.past, {source, index,added})
      h.future = []
      h.time = now
      h.key = key
      setNotice('')
    } else h.key = undefined
    setFrame(next)
  }
  // A reload must never pick up new Markdown while its image transaction is still pending.
  async function commitImages(nextSource:string,nextImages:Assets) {
    setBusy(true)
    try {
      await flush()
      const id=project
      await writeEntry({id,source:nextSource,created:storage.created,updated:Date.now(),filename:file.name},nextImages)
      storage.saved={source:nextSource,images:nextImages}
      writing.current=Promise.resolve(true)
      setLibraryError(false)
    } catch {
      throw new Error('页面和图片未能一起保存。当前文稿已保留，请检查本机存储空间。')
    } finally {
      setBusy(false)
    }
  }
  async function insert(next:Frame & {added:Assets},message:string) {
    if (busy || restoring || imageError) throw new Error('当前图片库尚未就绪，请稍后重试。')
    const keys=Object.keys(next.added)
    if (keys.length) {
      const nextImages={...images,...next.added}
      await commitImages(next.source,nextImages)
      updateImages(nextImages)
    }
    change({source:next.source,index:next.index},undefined,keys.length?next.added:undefined)
    setError('')
    setNotice(message+(keys.length?' · 新增 '+keys.length+' 张图片':''))
  }
  function insertCopies(copies:PageCopy[]) {
    return insert(copyPages(deck,index,images,copies),'已插入 '+copies.length+' 页')
  }
  async function insertMaterial(clip:Clip) {
    const next=pasteClip(deck,index,images,clip)
    await insert(next,'已插入课题素材')
    update({view:'画布',editing:next.editing,focusField:false,selection:undefined})
  }
  async function paste(clip:Clip,block:number,after=index) {
    try {
      const next=pasteClip(deck,after,images,clip,block)
      await insert(next,clip.kind==='page'?'已粘贴幻灯片':'已粘贴组件')
      const indices=next.indices
      update({editing:next.editing,focusField:false,selection:indices.length>1?
        {kind:clip.kind==='page'?'pages':'blocks',indices,anchor:indices[0]}:undefined})
    } catch (e) {setError((e as Error).message)}
  }
  async function undo(redo = false) {
    const h = history
    const from=redo?h.future:h.past
    const entry=from.at(-1)
    if (!entry) return
    if (entry.added) {
      const next={...images}
      for (const [key,value] of Object.entries(entry.added)) {
        if (redo) {
          if (next[key] && next[key]!==value) {setError('图片已更换，无法安全重做。');return}
          next[key]=value
        } else if (next[key]===value) delete next[key]
      }
      if (libraryBytes(next)>total) {setError('图片库空间不足，无法重做。');return}
      try {
        await commitImages(entry.source,next)
        updateImages(next)
        setError('')
      } catch (e) {
        setError((e as Error).message)
        return
      }
    }
    from.pop()
    push(redo ? h.past : h.future, {source,index,added:entry.added})
    h.key = undefined
    setNotice('')
    setFrame({source:entry.source,index:entry.index})
  }
  async function flush() {
    let current
    do {
      current = writing.current
      await current
    } while (current!==writing.current)
    return current
  }
  // Only the foreground tab can be edited. Settle its writes before changing
  // the active library ID, so closing or switching cannot orphan an image write.
  async function transition(action:()=>Promise<void>,removed=false) {
    if (busy || restoring) return
    setBusy(true)
    setError('')
    try {
      if (!removed && (!await flush() || imageError)) throw new Error('文稿库写入失败。已保留当前标签页，请先保存到文件并检查文稿库。')
      await action()
    } catch (e) {setError((e as Error).message)}
    finally {setBusy(false)}
  }
  function activate(next:Session,items:Session[]=tabs) {
    history.key=undefined
    next={...next,focusField:false}
    const updated=items.some(t=>t.id===next.id)?items.map(t=>t.id===next.id?next:t):[...items,next]
    setWorkspace({project:next.id,tabs:updated,recover:false})
    setImageError(false)
    setLibraryError(false)
    setNotice('')
  }
  async function loadTab(tab:Session) {
    if (!tab.bookmark) return tab
    const entry=await entryFor(tab.id)
    if (!entry || entry.trashed) throw new Error('此文稿已移出文稿库，请关闭该标签页。')
    return librarySession(entry,await picturesFor(entry.id) || {},tab.index)
  }
  function switchTab(id:string) {
    const tab=tabs.find(t=>t.id===id)
    if (!tab || id===project) return
    return transition(async()=>activate(await loadTab(tab)))
  }
  function create(source:string) {
    return transition(async()=>activate(session({source})))
  }
  async function resume(entry:DocumentEntry) {
    const tab=tabs.find(t=>t.id===entry.id)
    if (tab) return switchTab(entry.id)
    await transition(async()=>{
      activate(librarySession(entry,await picturesFor(entry.id) || {}))
      setNotice('已打开本机文稿 · 保存可另存到文件')
    })
  }
  async function closeTab(id:string,removed=false) {
    const at=tabs.findIndex(t=>t.id===id)
    if (at<0 || busy || restoring) return
    const closing=tabs[at]
    if (!removed && closing.file.token && (closing.imageDirty || closing.deck.source!==closing.file.source) &&
        !window.confirm('「'+tabTitle(closing)+'」有修改尚未写回外部文件。关闭后修改会保留在文稿库中。确认关闭标签页？')) return
    const release=()=>{
      const token=tabs[at].file.token
      if (token) void desktop?.releaseSlides(token)
    }
    if (id!==project) {
      setTabs(items=>items.filter(t=>t.id!==id))
      release()
      return
    }
    await transition(async()=>{
      const remaining=tabs.filter(t=>t.id!==id)
      const neighbor=remaining[at] || remaining[at-1]
      let next:Session
      try {next=neighbor ? await loadTab(neighbor) : session({source:blank})}
      catch (e) {
        if (!removed) throw e
        next=session({source:blank})
        setError((e as Error).message)
      }
      activate(next,remaining)
      release()
    },removed)
  }
  function moveTab(id:string,to:string) {
    const from=tabs.findIndex(t=>t.id===id), at=tabs.findIndex(t=>t.id===to)
    if (from<0 || at<0 || from===at) return
    const next=tabs.slice()
    next.splice(at,0,...next.splice(from,1))
    setTabs(next)
  }
  // Library renames and category changes also affect open background tabs.
  function syncEntries(entries:DocumentEntry[]) {
    const changed=new Map(entries.map(entry=>[entry.id,entry.source]))
    setTabs(items=>items.map(tab=>{
      const text=changed.get(tab.id)
      if (text===undefined || text===tab.deck.source && !tab.bookmark) return tab
      const deck=parseDeck(text)
      if (tab.bookmark) return {...tab,bookmark:{...tab.bookmark,title:tabTitle({...tab,deck,bookmark:undefined})}}
      const past=tab.history.past.slice()
      push(past,{source:tab.deck.source,index:tab.index})
      return {...tab,deck,editing:undefined,selection:undefined,history:{past,future:[],time:0},
        storage:{...tab.storage,saved:{source:text,images:tab.images}}}
    }))
  }
  async function moveLibrary(id:string,progress:(done:number,total:number)=>void) {
    if (busy || restoring || imageError) throw new Error('当前文稿尚未恢复，请先检查图片和文稿库。')
    setBusy(true)
    try {
      if (!await flush()) throw new Error('当前修改尚未写入文稿库，请先检查存储位置。')
      return await copyLibrary(id,progress)
    } finally {setBusy(false)}
  }
  function canLeave(saved=!libraryError) {
    if (busy || restoring) return false
    if (!imageError && persist({source,index},project,tabs) && saved) return true
    return !dirty || window.confirm('无法保存本机草稿，离开将丢失未保存内容。仍然离开？')
  }
  useEffect(() => {
    if (desktop) return desktop.onClose(async() => {
      const saved = await flush()
      if (!canLeave(saved)) desktop.cancelClose()
      else desktop.closeReady()
    })
    if ((!draftFailed && !imageError && !libraryError) || !dirty) return
    function warn(event: BeforeUnloadEvent) { event.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  })

  async function open(browserFile?:File) {
    await transition(async()=>{
      if (browserFile) {
        if (/\.zip$/i.test(browserFile.name)) {
          const {images, ...doc} = await openBundle(browserFile)
          activate(session(doc,images))
          return
        }
        if (!/\.(md|markdown)$/i.test(browserFile.name) || browserFile.size > fileLimit) {
          throw new Error('请选择不超过 4 MB 的 Markdown 文件。')
        }
        const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(await browserFile.arrayBuffer())
        if (text.includes('\0')) throw new Error('请选择 UTF-8 文本文件。')
        activate(session({ source: text, name: browserFile.name }))
      } else if (desktop) {
        const doc = await desktop.openSlides()
        if (!doc) return
        if ('error' in doc) throw new Error(doc.error)
        const existing=tabs.find(t=>t.file.token===doc.token)
        if (existing) {activate(existing);return}
        try {
          const keys = [...references(parseDeck(doc.source)).keys()].filter(validImagePath)
          const next = keys.length ? await linkedImages(await desktop.slideImages({token:doc.token,refs:keys})) : {}
          activate(session(doc,next))
        } catch(e) {
          void desktop.releaseSlides(doc.token)
          throw e
        }
      }
    })
  }

  async function importImages(files:File[], relink?:string) {
    if (busy || restoring || !files.length) return
    setBusy(true)
    setError('')
    try {
      let next = images
      const keys = []
      for (const file of files) {
        const result = await addRaster(next,file,relink)
        next = result.images
        keys.push(result.key)
      }
      updateImages(next)
      if (relink) update({imageDirty:true})
      return keys
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  async function save(asCopy = false) {
    if (busy || restoring) return
    if (missing.length && !window.confirm('有 ' + missing.length + ' 个图片引用未解析。仍保存文稿并保留原始引用？')) return
    setBusy(true)
    setError('')
    const name = (file.name?.replace(/\.(md|markdown)$/i, '') || deck.title || deck.pages[0].title?.value || '演示文稿')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 100)
    try {
      if (new Blob([source]).size > fileLimit) throw new Error('Markdown 文件超过 4 MB，请拆分文稿。')
      const used = referencedAssets(refs,images)
      if (desktop) {
        const result = await desktop.saveSlides({ source, name, token:file.token, asCopy, images:used })
        if (!result) return
        if ('error' in result) throw new Error(result.error)
        if ('conflict' in result) throw new Error('文件已在外部更改。已保留原件，请另存为新文件。')
        update({file:{ source, ...result }})
        setNotice('已保存 ' + result.name)
      } else if (Object.keys(used).length) {
        download(await bundle(name,source,used),name+'.zip','application/zip')
        update({file:{source,name:name+'.md'}})
        setNotice('已下载 Markdown 与图片项目包')
      } else {
        download(new TextEncoder().encode(source), name + '.md', 'text/markdown;charset=utf-8')
        update({file:{ source, name: name + '.md' }})
        setNotice('已发起 Markdown 下载')
      }
      history.key = undefined
      update({imageDirty:false})
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return { deck, index, change, undo, create, switchTab, closeTab, moveTab, syncEntries,
    tabs:tabs.map(t=>({id:t.id,title:tabTitle(t),modified:!!t.file.token && (t.file.source!==t.deck.source || t.imageDirty)})),
    editor:current,setEditor:(value:Partial<Pick<Session,'view'|'editing'|'panel'|'focusField'|'selection'>>)=>update(value),
    open, save, paste, setNotice, busy:busy || restoring, file, dirty,
    images, refs, missing, importImages, insertCopies, insertMaterial, resume, project, libraryError,
    flush,moveLibrary,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0,
    error, setError, notice, draftFailed:draftFailed || imageError }
}
