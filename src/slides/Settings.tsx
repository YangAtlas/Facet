import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, Copy, Download, Folder, FolderOpen, FolderSymlink, Terminal, X } from 'lucide-react'
import { listReports } from './library'
import type { useDeck } from './useDeck'
import './settings.css'

export function Settings({doc,close}:{doc:ReturnType<typeof useDeck>;close:()=>void}) {
  const library=window.facetDesktop?.library
  const modal=useRef<HTMLDialogElement>(null)
  const [location,setLocation]=useState<LibraryLocation>()
  const [choice,setChoice]=useState<LibraryChoice>()
  const [counts,setCounts]=useState({total:0,trash:0})
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [progress,setProgress]=useState<number>()

  async function run(action:()=>Promise<void>) {
    setBusy(true)
    setError('')
    setNotice('')
    try {await action()}
    catch(e) {setError((e as Error).message || '操作未完成，请检查存储空间和权限。')}
    finally {setBusy(false)}
  }
  useEffect(()=>{
    modal.current?.showModal()
    if (!library) return
    void run(async()=>{
      const info=await library.info()
      setLocation(info)
      if (info.unavailable) return
      await doc.flush()
      const rows=await listReports()
      setCounts({total:rows.length,trash:rows.filter(r=>r.trashed).length})
    })
  },[])
  async function confirm() {
    if (!choice) return
    setProgress(0)
    try {
      const next=await doc.moveLibrary(choice.id,(i,n)=>setProgress(n?Math.round(i*100/n):100))
      setLocation(next)
      setNotice('已启用新位置。原文稿库已保留。')
    } finally {
      setProgress(undefined)
      setChoice(undefined)
    }
  }
  return <dialog className="sd-settings" aria-label="设置" ref={modal} onClose={close}
      onCancel={event=>{if (busy) event.preventDefault()}}>
    <header><h2>设置</h2><button aria-label="关闭设置" disabled={busy} onClick={close}><X size={17}/></button></header>
    <section>
      <h3><Folder size={18}/>文稿库位置</h3>
      {!library ? <>
        <p>文稿和图片保存在当前浏览器的本地数据库中。使用桌面版可指定电脑上的存放文件夹。</p>
        <p>清除浏览器数据前，请在「文稿库」中选择「导出汇总」备份。</p>
      </> : !location ? !error && <p>正在读取文稿库位置…</p> : <>
        <div className="sd-store-path">
          <small>{location.custom?'当前文件夹':'应用内存储 · 默认位置'}</small>
          <div><code aria-label="当前文稿库路径">{location.path}</code>
            <button title="复制路径" aria-label="复制路径" disabled={busy} onClick={()=>void run(async()=>{
              await navigator.clipboard.writeText(location.path)
              setNotice('已复制路径。')
            })}><Copy size={15}/></button>
          </div>
        </div>
        {location.unavailable ? <p role="alert">文稿库无法访问。请重新连接磁盘或恢复原文件夹，然后重启 Facet。当前内容可另存为文件。</p> :
          choice ? <>
            <div className="sd-store-path sd-destination"><small>新位置</small><code>{choice.path}</code></div>
            <p>{counts.total ? <>将复制 {counts.total} 份文稿及其图片{counts.trash ? '，含回收站中的 '+counts.trash+' 份' : ''}。校验成功后启用新位置，原库保留。</> : '将在这里创建文稿库。新文稿和图片会自动保存到此位置。'}</p>
            {progress!==undefined && <progress aria-label="文稿库迁移进度" max={100} value={progress}/>}
          </> : <>
            <p>{location.custom?'每份文稿有独立的文件夹，包含 slides.md 和本地图片。请在 Facet 内编辑，避免直接改动库内文件。':'文稿和图片由 Facet 的本地数据库管理。更改位置后，每份文稿将以 Markdown 和图片保存在新文件夹中。'}</p>
            <p>「保存」和「另存为」的外部文件位置保持不变。</p>
          </>}
      </>}
      {!choice && <div className="sd-ai-kit">
        <h3><Terminal size={18}/>AI 工具包</h3>
        <p>让 AI 直接创建、检查和修改 Markdown 幻灯片。工具包只含命令行工具与使用说明，不包含你的文稿。</p>
        <button disabled={busy} onClick={()=>void run(async()=>{
          const {exportAIKit}=await import('./aiKit')
          const file=await exportAIKit()
          if(file)setNotice('已导出 '+file)
        })}><Download size={15}/>导出 AI 工具包</button>
        <details><summary>如何使用</summary>
          <p>解压后将 facet 文件夹放入 Codex 的 ~/.codex/skills/ 目录，重启 Codex，在新对话里输入「用 Facet 检查这份文稿」。</p>
          <p>其他 AI 可阅读 SKILL.md 并执行 scripts/facet.cjs。需要 Node.js 20 或更高版本。修改结果另存为新文稿。</p>
        </details>
      </div>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status"><CheckCircle2 size={15}/>{notice}</p>}
    </section>
    <footer>
      {library && location && !location.unavailable ? choice ? <>
        <button disabled={busy} onClick={()=>setChoice(undefined)}>取消</button>
        <button className="sd-accent" disabled={busy} onClick={()=>void run(confirm)}>
          {progress===undefined?'确认更改':'正在复制 '+progress+'%'}
        </button>
      </> : <>
        <button disabled={busy} onClick={()=>void run(()=>library.reveal())}><FolderOpen size={16}/>打开文件夹</button>
        <button className="sd-accent" disabled={busy} onClick={()=>void run(async()=>{
          const target=await library.pick()
          if (target) setChoice(target)
        })}><FolderSymlink size={16}/>更改位置</button>
      </> : <button className="sd-accent" disabled={busy} onClick={close}>完成</button>}
    </footer>
  </dialog>
}
