import {useEffect,useRef,useState} from 'react'
import {X} from 'lucide-react'
import {bibliography,parseBibliography,uniqueCitations} from './bibliography'
import {setSlideOptions,validCitations,type Citation,type Deck,type Frame} from './markdown'

const libraryKey='facet-bibtex-v1'
function saved():Citation[] {
  try {
    const list=JSON.parse(localStorage.getItem(libraryKey)||'[]')
    return validCitations(list)?list:[]
  } catch {return []}
}
export function Citations({deck,index,change,close}:{deck:Deck;index:number;change:(frame:Frame)=>void;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const [query,setQuery]=useState('')
  const [list,setList]=useState(saved)
  const [message,setMessage]=useState('')
  const current=deck.pages[index].options?.citations||[]
  const used=uniqueCitations(deck.pages.flatMap(p=>p.options?.citations||[]))
  const items=uniqueCitations([...used,...list])
  const filtered=items.filter(c=>[c.title,c.by,c.id].join(' ').toLowerCase().includes(query.toLowerCase()))
  useEffect(()=>{dialog.current?.showModal()},[])
  function choose() {
    const el=document.createElement('input')
    el.type='file';el.accept='.bib,.bibtex'
    el.onchange=async()=>{
      const file=el.files?.[0]
      if (!file) return
      try {
        if(file.size>4*1024*1024) throw new Error('请导入 4 MB 以内的 BibTeX 文件。')
        const refs=parseBibliography(await file.text())
        const next=uniqueCitations([...list,...refs])
        localStorage.setItem(libraryKey,JSON.stringify(next))
        setList(next)
        setQuery('')
        setMessage('已读取 '+refs.length+' 条文献，本机共 '+next.length+' 条')
      } catch(e){setMessage((e as Error).message)}
    }
    el.click()
  }
  return <dialog ref={dialog} className="sd-dialog sd-research-dialog" onClose={close}>
    <header><h2>文献库</h2><button aria-label="关闭文献库" onClick={close}><X size={17}/></button></header>
    <p>第 {index+1} 页引用 {current.length} 条 · 全文引用 {used.length} 条。引用保存在文稿中，文献库保存在本机。</p>
    <header><input type="search" placeholder="查找标题、作者、年份或引用键" aria-label="搜索文献" value={query} onChange={e=>setQuery(e.target.value)}/>
      <button className="sd-accent" onClick={choose}>导入 BibTeX</button></header>
    {message && <small>{message}</small>}
    <section className="sd-literature">
      {!filtered.length && <p>{query?'没有匹配的文献。':'导入 .bib 文件，在需要的页面添加页脚引用。'}</p>}
      {filtered.map(c=>{
        const exists=current.some(v=>v.id===c.id && v.title===c.title)
        return <article key={c.id+'\n'+c.title}>
          <div><strong>{c.title}</strong><small>{c.by || c.id}</small></div>
          <button aria-pressed={exists} onClick={()=>{
            const refs=exists?current.filter(v=>v.id!==c.id || v.title!==c.title):[...current,c]
            change({source:setSlideOptions(deck,[index],{citations:refs.length?refs:undefined}),index})
          }}>{exists?'移除引用':'引用到本页'}</button>
        </article>
      })}
    </section>
    <footer><small>根据当前引用在文末追加可编辑页面。</small>
      <button className="sd-accent" disabled={!used.length} onClick={()=>{change(bibliography(deck));close()}}>生成参考文献页</button></footer>
  </dialog>
}
