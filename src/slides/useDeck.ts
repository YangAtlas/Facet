import { useEffect, useMemo, useRef, useState } from 'react'
import { download } from '../core/export'
import { parseDeck, type Frame } from './markdown'
import { blank, sample } from './templates'
import { copyLibrary, entryFor, picturesFor, writeEntry, type DocumentEntry } from './library'
import { copyPages, type PageCopy } from './reuse'
import { addRaster, libraryBytes, total, bundle, draftImages, imageKey, linkedImages, openBundle, referencedAssets, references, type Assets } from './assets'

const draftKey = 'facet-slides-v2'
const fileLimit = 4 * 1024 * 1024
type Current = { source: string; name?: string; token?: string }

function restore() {
  try {
    const draft = JSON.parse(localStorage.getItem(draftKey) || 'null')
    if (typeof draft?.source === 'string') {
      return { source: draft.source as string, index: Number.isInteger(draft.index) ? draft.index as number : 0,
        project: String(draft.project || '') }
    }
  } catch { /* Storage may be disabled. Explicit save remains available. */ }
  return { source: sample, index: 0, project:'' }
}
function persist(frame: Frame, project:string) {
  try {
    localStorage.setItem(draftKey, JSON.stringify({...frame,project}))
    return true
  } catch { return false }
}

type Revision=Frame & {added?:Assets}
function push(stack: Revision[], frame: Revision) {
  stack.push(frame)
  let size = 0
  for (let i = stack.length - 1; i >= 0; i--) {
    size += stack[i].source.length
    if (i < stack.length - 80 || size > 8_000_000 && i < stack.length - 1) {
      stack.splice(0, i + 1)
      break
    }
  }
}

export function useDeck() {
  const [initial] = useState(restore)
  const [frame, setFrame] = useState<Frame>(initial)
  const project = useRef(initial.project || crypto.randomUUID())
  const created = useRef(Date.now())
  const stored = useRef<{id:string;source:string;images:Assets}|undefined>(undefined)
  const writing = useRef(Promise.resolve(true))
  const [libraryError,setLibraryError] = useState(false)
  const [images,setImages] = useState<Assets>({})
  const [imageError,setImageError] = useState(false)
  const [imageDirty,setImageDirty] = useState(false)
  const [restoring,setRestoring] = useState(!!initial.project)
  const [file, setFile] = useState<Current>(() => ({ source: frame.source === sample ? sample : '\0' }))
  const [error, setError] = useState('')
  const [draftFailed, setDraftFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const { source } = frame
  const deck = useMemo(() => parseDeck(source), [source])
  const index = Math.min(Math.max(frame.index, 0), deck.pages.length - 1)
  const dirty = source !== file.source || imageDirty
  const refs = useMemo(() => references(deck),[deck])
  const missing = [...refs.keys()].filter(key => !Object.hasOwn(images,key))
  const history = useRef<{ past: Revision[]; future: Revision[]; key?: string; time: number }>({ past: [], future: [], time: 0 })
  const desktop = window.facetDesktop

  useEffect(() => {
    setDraftFailed(!persist({ source, index },project.current))
  }, [source, index, file])
  useEffect(() => {
    if (!initial.project) return
    async function recover() {
      const entry = await entryFor(initial.project)
      const value = await picturesFor(initial.project) ?? await draftImages(initial.project)
      if (project.current !== initial.project) return
      created.current=entry?.created ?? entry?.updated ?? Date.now()
      if (entry?.trashed) project.current = crypto.randomUUID()
      else if (entry?.source===initial.source) stored.current={id:initial.project,source:initial.source,images:value}
      setImages(value)
    }
    recover().catch(() => setImageError(true)).finally(() => setRestoring(false))
  },[initial])
  useEffect(()=>{
    if (restoring || imageError) return
    const id = project.current
    const previous = stored.current?.id===id ? stored.current : undefined
    if (!previous && !file.name && (source===sample || source===blank) && !Object.keys(images).length) return
    if (previous?.source===source && previous.images===images) return
    const record = {id,source,images}
    stored.current=record
    const entry = {id,source,created:created.current,updated:Date.now(),filename:file.name}
    // A pending image write must finish before the next text-only save can rely on it.
    writing.current=writing.current.then(ok=>writeEntry(entry,
      ok && previous?.images===images ? undefined : images)).then(()=>{
        if (id===project.current) setLibraryError(false)
        return true
      },()=>{
        if (stored.current===record) stored.current=undefined
        if (id===project.current) setLibraryError(true)
        return false
      })
  },[source,images,restoring,file,imageError])
  function updateImages(next:Assets) {
    setImages(next)
    setImageError(false)
  }
  const paths = JSON.stringify(missing.filter(key => imageKey(key)))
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
    const h = history.current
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
      const id=project.current
      await writeEntry({id,source:nextSource,created:created.current,updated:Date.now(),filename:file.name},nextImages)
      stored.current={id,source:nextSource,images:nextImages}
      setLibraryError(false)
    } catch {
      throw new Error('页面和图片未能一起保存。当前文稿已保留，请检查本机存储空间。')
    } finally {
      setBusy(false)
    }
  }
  async function insertCopies(copies:PageCopy[]) {
    if (busy || restoring || imageError) throw new Error('当前图片库尚未就绪，请稍后重试。')
    const next=copyPages(deck,index,images,copies)
    const keys=Object.keys(next.added)
    if (keys.length) {
      const nextImages={...images,...next.added}
      await commitImages(next.source,nextImages)
      updateImages(nextImages)
    }
    change({source:next.source,index:next.index},undefined,keys.length?next.added:undefined)
    setError('')
    setNotice('已插入 '+copies.length+' 页'+(keys.length?' · 新增 '+keys.length+' 张图片':''))
  }
  async function undo(redo = false) {
    const h = history.current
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
  function replace(doc: Current, next:Assets = {},id:string=crypto.randomUUID()) {
    history.current = { past: [], future: [], time: 0 }
    project.current = id
    created.current = Date.now()
    stored.current=undefined
    setLibraryError(false)
    updateImages(next)
    setImageDirty(false)
    setFile(doc)
    setFrame({ source: doc.source, index: 0 })
    setError('')
    setNotice('')
  }
  async function resume(entry:DocumentEntry) {
    const media = await picturesFor(entry.id) || {}
    replace({source:entry.source},media,entry.id)
    created.current=entry.created ?? entry.updated
    stored.current={id:entry.id,source:entry.source,images:media}
    setNotice('已打开本机文稿 · 保存可另存到文件')
  }
  async function flush() {
    let current
    do {
      current = writing.current
      await current
    } while (current!==writing.current)
    return current
  }
  async function mayReplace() {
    return !busy && !restoring && ((await flush() && !imageError) || !dirty ||
      window.confirm('文稿库写入失败，继续将替换本机草稿，确认继续？'))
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
    if (busy) return false
    if (persist({source, index},project.current) && !imageError && saved) return true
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

  async function open(browserFile?: File) {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      if (browserFile) {
        if (/\.zip$/i.test(browserFile.name)) {
          const {images, ...doc} = await openBundle(browserFile)
          replace(doc,images)
          return true
        }
        if (!/\.(md|markdown)$/i.test(browserFile.name) || browserFile.size > fileLimit) {
          throw new Error('请选择不超过 4 MB 的 Markdown 文件。')
        }
        const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(await browserFile.arrayBuffer())
        if (text.includes('\0')) throw new Error('请选择 UTF-8 文本文件。')
        replace({ source: text, name: browserFile.name })
      } else if (desktop) {
        const doc = await desktop.openSlides()
        if (!doc) return false
        if ('error' in doc) throw new Error(doc.error)
        const keys = [...references(parseDeck(doc.source)).keys()].filter(key => imageKey(key))
        const next = keys.length ? await linkedImages(await desktop.slideImages({token:doc.token,refs:keys})) : {}
        replace(doc,next)
      } else return false
      return true
    } catch (e) {
      setError((e as Error).message)
      return false
    } finally { setBusy(false) }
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
      if (relink) setImageDirty(true)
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
        const result = await desktop.saveSlides({ source, name, token: asCopy ? undefined : file.token, images:used })
        if (!result) return
        if ('error' in result) throw new Error(result.error)
        if ('conflict' in result) throw new Error('文件已在外部更改。已保留原件，请另存为新文件。')
        setFile({ source, ...result })
        setNotice('已保存 ' + result.name)
      } else if (Object.keys(used).length) {
        download(await bundle(name,source,used),name+'.zip','application/zip')
        setFile({source,name:name+'.md'})
        setNotice('已下载 Markdown 与图片项目包')
      } else {
        download(new TextEncoder().encode(source), name + '.md', 'text/markdown;charset=utf-8')
        setFile({ source, name: name + '.md' })
        setNotice('已发起 Markdown 下载')
      }
      history.current.key = undefined
      setImageDirty(false)
    } catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return { deck, index, change, undo, replace, mayReplace, canLeave, open, save, busy:busy || restoring, file, dirty,
    images, refs, missing, importImages, insertCopies, resume, project:project.current, libraryError,
    flush,moveLibrary,
    canUndo: history.current.past.length > 0, canRedo: history.current.future.length > 0,
    error, setError, notice, draftFailed:draftFailed || imageError }
}
