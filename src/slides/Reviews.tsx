import {useState} from 'react'
import {Check,CornerUpLeft,Trash2} from 'lucide-react'
import {WorkDialog,type ToolProps} from './Workbench'
import {parseDeck,setSlideOptions,type Deck,type Review} from './markdown'
import {pageFlow,styleBlock} from './flow'

const authorKey='facet-reviewer'
function reviewer() {
  try {return localStorage.getItem(authorKey)||''} catch {return ''}
}
export function reviewsOf(deck:Deck) {
  return deck.pages.flatMap((p,page)=>{
    if(!p.options?.comments?.length) return []
    const blocks=pageFlow(deck,p).blocks
    return p.options.comments.map(review=>({
      page,review,block:review.target?blocks.findIndex(b=>b.anchor===review.target):undefined,
    }))
  })
}

export function Reviews({doc,close,locate,selected}:ToolProps & {selected:number}) {
  const {deck,index}=doc
  const [block]=useState(selected)
  const [component,setComponent]=useState(block>=0)
  const [author,setAuthor]=useState(reviewer)
  const [text,setText]=useState('')
  const [all,setAll]=useState(false)
  const [error,setError]=useState('')
  const list=reviewsOf(deck)
  const active=list.filter(x=>!x.review.resolved)
  const visible=all?list:active

  function update(d:Deck,page:number,items:Review[],target?:string) {
    if(target && !items.some(c=>c.target===target)) {
      const i=pageFlow(d,d.pages[page]).blocks.findIndex(b=>b.anchor===target)
      if(i>=0) d=parseDeck(styleBlock(d,d.pages[page],i,{anchor:undefined}))
    }
    const source=setSlideOptions(d,[page],{comments:items.length?items:undefined})
    if (new TextEncoder().encode(source).length>4*1024*1024) {
      setError('文稿超过 4 MB，未保存此次修改。')
      return false
    }
    doc.setEditor({editing:undefined,selection:undefined})
    doc.change({source,index})
    setError('')
    return true
  }
  function add() {
    if(!text.trim()) return
    let d=deck,target:string|undefined
    if(component) {
      const p=d.pages[index]
      const existing=pageFlow(d,p).blocks[block]?.anchor
      target=existing || crypto.randomUUID()
      if(!existing) d=parseDeck(styleBlock(d,p,block,{anchor:target}))
    }
    const review={id:crypto.randomUUID(),target,text:text.trim(),author:author.trim()||'匿名',created:Date.now()}
    if(update(d,index,[review,...(d.pages[index].options?.comments||[])])) {
      try {localStorage.setItem(authorKey,author.trim())} catch { /* Optional preference. */ }
      setText('')
    }
  }
  return <WorkDialog title="批注" close={close}>
    <div className="sd-work-row">
      <select aria-label="批注对象" value={component?'block':'page'} onChange={e=>setComponent(e.target.value==='block')}>
        <option value="page">第 {index+1} 页 · 整页</option>
        {block>=0 && <option value="block">第 {index+1} 页 · 组件 {block+1}</option>}
      </select>
      <input aria-label="批注人" placeholder="署名（可选）" value={author} maxLength={50} onChange={e=>setAuthor(e.target.value)}/>
    </div>
    <textarea data-focus aria-label="批注内容" rows={3} placeholder="留下具体的修改建议…" maxLength={2000}
      value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'&&!e.nativeEvent.isComposing)add()}}/>
    <div className="sd-work-row">
      <label><input type="checkbox" checked={all} onChange={e=>setAll(e.target.checked)}/>显示已解决</label>
      <small>{active.length} 条待处理</small>
      <button className="sd-accent" disabled={!text.trim()} onClick={add}>添加批注</button>
    </div>
    <div className="sd-work-list">
      {!visible.length && <p>{list.length?'全部批注已解决':'在画布上选中一个组件后，可直接对它添加批注。'}</p>}
      {visible.map(({page,block:b,review:r})=>{
        const items=deck.pages[page].options!.comments!
        return <article key={page+'-'+r.id} className="sd-comment">
          <div className="sd-work-row">
            <button onClick={()=>locate(page,b===-1?undefined:b)}>
              第 {page+1} 页{b===undefined?'':b<0?' · 原组件已移除':' · 组件 '+(b+1)}
            </button>
            <small>{r.author} · {new Date(r.created).toLocaleDateString('zh-CN')}{r.resolved?' · 已解决':''}</small>
            <button onClick={()=>update(deck,page,items.map(item=>item===r?{...item,resolved:!r.resolved}:item))}>
              {r.resolved?<><CornerUpLeft size={14}/>重新打开</>:<><Check size={14}/>解决</>}
            </button>
            <button aria-label="删除批注" title="删除批注" onClick={()=>update(deck,page,items.filter(item=>item!==r),r.target)}><Trash2 size={14}/></button>
          </div>
          <p>{r.text}</p>
        </article>
      })}
    </div>
    <footer>{error?<small role="alert">{error}</small>:<small>批注随 Markdown 和项目包保存，放映和导出时隐藏。</small>}</footer>
  </WorkDialog>
}
