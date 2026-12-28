import { useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { ChevronDown, ChevronsDownUp, ChevronsUpDown, Search, SearchX, X } from 'lucide-react'
import { componentHint, componentSections, findComponents, type InsertItem } from './catalog'

const storageKey='facet-collapsed-component-sections'
function loadCollapsed():string[] {
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey) || '[]')
    if (Array.isArray(saved)) return componentSections.map(group=>group.id).filter(id=>saved.includes(id))
  } catch { /* The panel works without persistent preferences. */ }
  return []
}

type Props={
  busy?:boolean
  disabled:boolean
  onAdd:(value:string)=>void
  upload:()=>void
  position?:RefObject<number>
}

// Both the regular insert panel and the second column use the same catalog.
export function ComponentShelf({busy,disabled,onAdd,upload,position}:Props) {
  const [query,setQuery]=useState('')
  const [collapsed,setCollapsed]=useState(loadCollapsed)
  const search=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const fallback=useRef(0)
  const offset=position ?? fallback
  const prefix=useId()
  const filtering=!!query.trim()
  const groups=findComponents(query)
  const count=groups.reduce((n,group)=>n+group.items.length,0)
  const allClosed=collapsed.length===componentSections.length

  useLayoutEffect(()=>{
    if (list.current) list.current.scrollTop=filtering ? 0 : offset.current
  },[query,filtering,offset])
  function save(next:string[]) {
    setCollapsed(next)
    try {localStorage.setItem(storageKey,JSON.stringify(next))} catch { /* Keep the in-memory choice. */ }
  }
  function clear() {
    setQuery('')
    search.current?.focus()
  }
  function insert(item:InsertItem) {
    if (disabled) return
    if (item.value===null) upload()
    else onAdd(item.value)
  }
  return <div className="sd-insert">
    <div className="sd-find">
      <div className="sd-find-input">
        <Search size={15} aria-hidden/>
        <input disabled={busy} aria-label="搜索组件" type="search" ref={search} placeholder="搜索组件" value={query}
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
            if (e.nativeEvent.isComposing) return
            if (e.key==='Escape' && query) {e.stopPropagation();e.preventDefault();clear()}
            if (e.key==='Enter' && filtering && count===1) {e.preventDefault();insert(groups[0].items[0])}
          }}/>
        {query && <button aria-label="清空搜索" onClick={clear}><X size={14}/></button>}
      </div>
      {filtering ? <span role="status">{count} 项</span> :
        <button aria-label={allClosed?'展开全部分区':'收起全部分区'} title={allClosed?'展开全部分区':'收起全部分区'}
          onClick={()=>save(allClosed?[]:componentSections.map(group=>group.id))}>
          {allClosed?<ChevronsUpDown size={16}/>:<ChevronsDownUp size={16}/>}
        </button>}
    </div>
    <div className="sd-insert-list" ref={list} onScroll={e=>{if (!filtering) offset.current=e.currentTarget.scrollTop}}>
      {groups.map(({title,id,items})=>{
        const open=filtering || !collapsed.includes(id)
        const contentId=prefix+'-'+id
        const heading=<>{title}<span aria-hidden>{items.length}</span></>
        return <section key={id} aria-label={title}>
          <h3>{filtering ? heading : <button aria-expanded={open} aria-controls={contentId}
            onClick={()=>save(open?[...collapsed,id]:collapsed.filter(name=>name!==id))}>
            {heading}<ChevronDown size={14} aria-hidden/></button>}</h3>
          <div className="sd-items" hidden={!open} id={contentId}>
            {items.map(item=><button key={item.label} title={componentHint(item)} disabled={disabled} onClick={()=>insert(item)}>
              {'symbol' in item ? <i aria-hidden className={'fas fa-'+item.symbol} style={{color:item.color}}/> :
                <item.icon size={16} aria-hidden/>}{item.label}
            </button>)}
          </div>
        </section>
      })}
      {!count && <div className="sd-no-match">
        <SearchX size={24}/><strong>没有匹配的组件</strong>
        <button onClick={clear}>查看全部组件</button>
      </div>}
    </div>
  </div>
}
