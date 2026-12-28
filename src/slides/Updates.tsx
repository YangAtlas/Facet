import { useEffect, useRef, useState } from 'react'
import { ArrowUpCircle, CheckCircle2, ExternalLink, RefreshCw, X } from 'lucide-react'
import type { useDeck } from './useDeck'
import './updates.css'

const releases='https://github.com/YangAtlas/Facet/releases/latest'

export function Updates({doc}:{doc:ReturnType<typeof useDeck>}) {
  const bridge=window.facetDesktop!.updates
  const [state,setState]=useState<UpdateState>({version:'',phase:'idle'})
  const [dismissed,setDismissed]=useState('')
  const [open,setOpen]=useState(false)
  const [warning,setWarning]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const restart=useRef(false)
  const {phase,next,manual,progress=0}=state
  const available=phase==='available'
  const downloading=phase==='downloading'
  const installing=phase==='installing'
  const ready=phase==='ready'
  const actionable=available || ready
  const link=()=>void window.facetDesktop!.openExternal(releases)

  function show(check=false) {
    setWarning('')
    if (!dialog.current?.open) dialog.current?.showModal()
    setOpen(true)
    if (check) void bridge.check()
  }
  useEffect(()=>{
    const remove=bridge.onChange(setState)
    const showMenu=bridge.onShow(()=>show(true))
    void bridge.get().then(setState)
    return ()=>{remove();showMenu()}
  },[bridge])

  // Closing the dialog during download postpones installation, even on normal quit.
  async function apply() {
    setWarning('')
    if (manual) {link();return}
    if (restart.current) return
    show()
    restart.current=true
    if (!ready) {
      const result=await bridge.download()
      if (result.phase!=='ready') {restart.current=false;return}
    }
    const saved=await doc.flush()
    if (!restart.current || !dialog.current?.open) return
    restart.current=false
    if (!saved || doc.draftFailed || doc.busy) {
      setWarning('尚未保存本机草稿，已暂停重启。请先保存文稿并检查存储空间。')
      return
    }
    await bridge.install()
  }
  const action=manual?'前往下载':ready?'安装并重启':'更新并重启'
  const label=downloading?'下载中 '+progress+'%':ready?'更新已就绪':available?'新版 v'+next:'版本更新'
  return <div className="sd-updates">
    <button aria-label="版本更新" disabled={doc.busy} title="版本更新" className={actionable?'sd-new-version':''}
      onClick={()=>show(!actionable && !downloading && !installing)}>
      <ArrowUpCircle size={14}/>{label}
    </button>
    {available && !open && dismissed!==next && <aside aria-label="新版本提醒">
      <div><strong role="status">发现新版本 v{next}</strong>
        <button aria-label="稍后提醒" onClick={()=>setDismissed(next!)}><X size={14}/></button>
      </div>
      <p>{manual || '自动保存本机草稿，安装后重启 Facet。'}</p>
      <div><button onClick={link}>更新说明 <ExternalLink size={12}/></button>
        <button className="sd-accent" disabled={doc.busy} onClick={()=>void apply()}>{action}</button></div>
    </aside>}
    <dialog ref={dialog} aria-label="版本更新" onCancel={e=>{if(installing)e.preventDefault()}}
      onClose={()=>{restart.current=false;setOpen(false);setDismissed(next||'')}}>
      <header><h2>版本更新</h2><button aria-label="关闭版本更新" disabled={installing} onClick={()=>dialog.current?.close()}><X size={17}/></button></header>
      <p>当前版本　Facet v{state.version}</p>
      <section aria-live="polite">
        {phase==='checking' && <strong><RefreshCw size={16}/>正在检查更新…</strong>}
        {phase==='current' && <strong><CheckCircle2 size={16}/>当前没有更新的正式版</strong>}
        {phase==='error' && <p role="alert">{state.message}</p>}
        {available && <><strong>发现新版本 v{next}</strong><p>{manual || '安装前会自动保存本机草稿。更新完成后，Facet 将重新启动。'}</p></>}
        {downloading && <><strong>正在下载 v{next}　{progress}%</strong>
          <progress value={progress} max={100}/><p>{restart.current?'下载完成后将安装并重启。关闭窗口可推迟安装。':'下载完成后，可随时从「版本更新」安装。'}</p></>}
        {ready && <strong>v{next} 已下载，可以安装</strong>}
        {installing && <strong>正在安装 v{next}，即将重启…</strong>}
        {warning && <p role="alert">{warning}</p>}
      </section>
      <footer><button onClick={link} disabled={installing}>GitHub 发布页 <ExternalLink size={12}/></button>
        {actionable ? <button className="sd-accent" disabled={doc.busy} onClick={()=>void apply()}>{action}</button> :
          downloading ? <button onClick={()=>dialog.current?.close()}>稍后安装</button> :
          <button className="sd-accent" disabled={installing || phase==='checking'} onClick={()=>show(true)}>检查更新</button>}
      </footer>
    </dialog>
  </div>
}
