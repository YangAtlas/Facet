import {useEffect,useMemo,useRef,useState} from 'react'
import {CheckCircle2,Download,ChevronRight,X} from 'lucide-react'
import {exportSlides,inspect,renderPages,type Finding} from './pdf'
import type {Deck} from './markdown'
import type {Assets} from './assets'

const formats={
  pptx:['PowerPoint','标题、正文、常规表格和图片可编辑。公式、图表和复杂装饰保留在背景图中。字体或换行可能有差异。'],
  pdf:['PDF','完整展开每一页，保留文稿原页码，不包含备注。'],
  png:['高清 PNG','每页 2400 × 1350 像素。多页导出为 ZIP 图片包。'],
  handout:['演讲讲义','在每页下方附上本页演讲备注，导出为 PDF。'],
  beamer:['Beamer','导出 LaTeX 项目 ZIP。解压后用 XeLaTeX 编译 main.tex 两次。常规文字、表格和常用公式可编辑，复杂内容保留为图像。'],
}
type Mode=keyof typeof formats
type Props={deck:Deck;index:number;selected:number[];images:Assets;close:()=>void;edit:(i:number)=>void}
export function ExportDialog({deck,index,selected,images,close,edit}:Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [format,setFormat]=useState<Mode>('pptx')
  const [notes,setNotes]=useState(false)
  const [scope,setScope]=useState(selected.length>1?'selected':'all')
  const [issues,setIssues]=useState<Finding[]>()
  const [error,setError]=useState('')
  const [progress,setProgress]=useState('')
  const [result,setResult]=useState('')
  const selectedKey=selected.join(',')
  const ids=useMemo(()=>scope==='selected'?selected:scope==='current'?[index]:
    deck.pages.flatMap((p,i)=>scope==='regular' && p.options?.backup?[]:[i]),[deck,scope,index,selectedKey])
  useEffect(()=>{dialog.current?.showModal()},[])
  useEffect(()=>{
    let cancelled=false
    setIssues(undefined)
    setError('')
    setResult('')
    // Mount the inspection canvas outside the component's own commit.
    const timer=setTimeout(()=>void renderPages(deck,images,{ids},async({sheets})=>inspect(sheets,ids))
      .then(findings=>{if(!cancelled)setIssues(findings)})
      .catch(e=>{if(!cancelled)setError(e.message)}),0)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[ids,images,deck])
  async function run() {
    setProgress('正在导出…')
    setError('');setResult('')
    try {
      if (format==='pdf'||format==='handout') {
        await exportSlides(deck,images,{ids,notes:format==='handout'})
        close()
      } else {
        const {exportVisual}=await import('./powerpoint')
        const file=await exportVisual(deck,images,format,{ids,notes:format==='pptx' && notes},
          n=>setProgress('正在导出 '+n+' / '+ids.length+' 页'))
        if (file) setResult('已导出 '+file)
      }
    } catch(e) {setError((e as Error).message)}
    finally {setProgress('')}
  }
  return <dialog ref={dialog} className="sd-dialog sd-research-dialog sd-export-dialog" onClose={close} onCancel={e=>{if(progress)e.preventDefault()}}>
    <header><h2>检查与导出</h2><button aria-label="关闭导出" disabled={!!progress} onClick={close}><X size={17}/></button></header>
    <fieldset disabled={!!progress}>
      <nav>{(Object.keys(formats) as Mode[]).map(key=><button key={key} aria-pressed={format===key}
        onClick={()=>{setFormat(key);setResult('')}}>{formats[key][0]}</button>)}</nav>
      <p>{formats[format][1]}</p>
      <header><label>导出范围<select aria-label="导出范围" value={scope} onChange={e=>setScope(e.target.value)}>
        <option value="all">全部页面（含备用页）</option><option value="regular">仅正式页</option>
        <option value="current">当前页</option><option value="selected">选中页面（{selected.length}）</option>
      </select></label>
      {format==='pptx' && <label><input type="checkbox" checked={notes} onChange={e=>setNotes(e.target.checked)}/>包含演讲备注</label>}
      </header>
      <section className="sd-check">
        <h3>汇报检查　{ids.length} 页</h3>
        {!issues && !error && <p>正在检查排版和资源…</p>}
        {issues?.length===0 && <p><CheckCircle2 size={16}/> 未发现排版、图表或链接问题</p>}
        {issues?.map((f,i)=><button key={i} data-fatal={f.fatal} onClick={()=>edit(f.index)}>
          <b>第 {f.index+1} 页</b>{f.text}<ChevronRight size={14}/></button>)}
        {issues?.some(f=>f.fatal) && <small>请先修复红色项目。点击问题可回到对应页面。</small>}
      </section>
    </fieldset>
    <footer>{error?<small role="alert">{error}</small>:<small role="status">{progress || result}</small>}
      <button className="sd-accent" disabled={!issues || issues.some(f=>f.fatal) || !!progress} onClick={run}>
        <Download size={16}/>导出{format==='pptx'?' PPTX':format==='png'?' PNG':format==='handout'?'讲义':format==='beamer'?' Beamer':' PDF'}</button>
    </footer>
  </dialog>
}
