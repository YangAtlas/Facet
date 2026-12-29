import {createContext, useContext, useState, type ReactNode} from 'react'
import {Pencil} from 'lucide-react'
import type {Deck} from './markdown'

type Destination = {label:string;index:number}
type Navigation = {deck:Deck; index:number; chapters:Destination[]; jump?:(i:number)=>void; print?:boolean; scope?:number[]}
export const NavigationContext = createContext<Navigation | null>(null)

export function chaptersOf(deck:Deck,scope?:number[]) {
  const found = new Map<string,number>()
  function add(i:number) {
    const {section}=deck.pages[i]
    if (section && !found.has(section)) found.set(section,i)
  }
  if (scope) scope.forEach(add)
  else deck.pages.forEach((_,i)=>add(i))
  return Array.from(found,([label,index])=>({label,index}))
}

export function PageLink({target,children,label}:{target:number;children:ReactNode;label?:string}) {
  const nav = useContext(NavigationContext)
  if (!nav || (!nav.jump && !nav.print) || !nav.deck.pages[target]) return <span data-broken={nav?.print && !nav.deck.pages[target] || undefined}>{children}</span>
  return <a href={'#slide-'+(target+1)} aria-label={label} title={(label || '')+' · 第 '+(target+1)+' 页'}
    onClick={event=>{
      event.stopPropagation()
      if (nav.jump) { event.preventDefault();nav.jump(target) }
    }}>{children}</a>
}

export function MarkdownLink({href,children}:{href:string;children:ReactNode}) {
  const nav = useContext(NavigationContext)
  if (href.startsWith('#')) {
    let text = href.slice(1)
    try { text = decodeURIComponent(text) } catch { return <u data-broken>{children}</u> }
    const page = /^slide-(\d+)$/.exec(text)
    const target = page ? Number(page[1])-1 : nav?.chapters.find(c=>c.label===text)?.index
    return target===undefined ? <u data-broken>{children}</u> : <PageLink target={target}>{children}</PageLink>
  }
  if (!/^https?:\/\/|^mailto:/i.test(href) || !(nav?.jump || nav?.print)) return <u>{children}</u>
  return <a href={href} target="_blank" rel="noopener noreferrer"
    onClick={e=>{
      e.stopPropagation()
      if (window.facetDesktop) { e.preventDefault();void window.facetDesktop.openExternal(href) }
    }}>{children}</a>
}

export function Contents({title}:{title:string}) {
  const nav = useContext(NavigationContext)!
  const entries = nav.chapters.length ? nav.chapters : (nav.scope ?? nav.deck.pages.map((_,i)=>i)).flatMap(i=>{
    const label=nav.deck.pages[i].title?.value
    return i!==nav.index && label ? [{index:i,label}] : []
  })
  return <div className="sd-toc">
    {title && <h3>{title}</h3>}
    {entries.map(({label,index})=><PageLink key={index} target={index} label={label}>
      <span>{label}</span><i/><b>{index+1}</b>
    </PageLink>)}
    {!entries.length && <p>添加章节或页标题后将在此列出。</p>}
  </div>
}

export function ChapterBar({onChange}:{onChange?:(value:string)=>void}) {
  const {chapters,deck,index} = useContext(NavigationContext)!
  const [writing,setWriting] = useState(false)
  const page = deck.pages[index]
  const items = page.section || !onChange ? chapters : [{label:'',index},...chapters]
  return <div className="sd-page-top" style={{fontSize:items.length>8?16:18}}>
    {items.map(({label,index:target})=>{
      const active=label===page.section
      // Starting a chapter on an inherited page can move the active entry while typing.
      const editing = active && onChange && (writing || !label)
      return <div key={editing?'editor':target} className={active?'sd-section-active':''}>
        {editing ?
          <input aria-label="章节名称" autoFocus={writing} placeholder={page.section || '添加章节'}
            value={page.chapter?.value ?? ''} onChange={e=>{setWriting(true);onChange(e.target.value)}}
            onBlur={()=>setWriting(false)} onKeyDown={e=>{
              if (!e.nativeEvent.isComposing && ['Enter','Escape'].includes(e.key)) e.currentTarget.blur()
            }}/> :
          <><PageLink target={target} label={'跳转到章节 '+label}>{label}</PageLink>
            {active && onChange && <button title={page.chapter?'修改章节名称':'从本页开始新章节'}
              aria-label="编辑章节" onClick={()=>setWriting(true)}><Pencil size={15}/></button>}</>}
      </div>
    })}
  </div>
}
