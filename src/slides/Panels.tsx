import {ThemeSettings} from './ThemeSettings'
import { useState, type RefObject } from 'react'
import { ArchiveRestore, ChevronRight, FilePlus2, ImagePlus, Layers, X, BookmarkPlus, Trash2 } from 'lucide-react'
import { layouts, type Layout } from './catalog'
import { parseDeck, setMeta, slice, type SlideOptions, type Deck, type MetaKey } from './markdown'
import { type Assets, validImagePath, imageBytes, libraryBytes } from './assets'
import { Slide } from './Slide'
import type { PickImage } from './Inspector'
import { ComponentShelf } from './ComponentShelf'

const savedKey = 'facet-page-templates'
function fileSize(bytes:number) {
  return bytes < 1048576 ? Math.ceil(bytes/1024)+' KB' : (bytes/1048576).toFixed(1)+' MB'
}
function Thumbnail({url,path}:{url:string;path:string}) {
  const [size,setSize] = useState('')
  return <>
    <img alt="" src={url} onLoad={({currentTarget:img})=>setSize(img.naturalWidth + ' × ' + img.naturalHeight)}/>
    <span title={path}>{path.split('/').pop()}</span>
    <small>{size} · {fileSize(imageBytes(url))}</small>
  </>
}
function savedLayouts():Layout[] {
  try {
    const list = JSON.parse(localStorage.getItem(savedKey) || '[]')
    if (Array.isArray(list)) return list.filter(l => typeof l?.body === 'string' && typeof l?.title === 'string' && typeof l?.name === 'string')
  } catch { /* Private storage is optional. */ }
  return []
}

type Props = {
  deck:Deck; index:number; images:Assets; refs:Map<string,number[]>; missing:string[]
  onAdd:(v:string)=>void; pick:PickImage; insertImages:(keys:string[])=>void
  position:RefObject<number>; newDeck:()=>void; onLayout:(layout:Layout)=>void; onError:(message:string)=>void
  configure:(options:SlideOptions)=>void; presenter:()=>void
  busy:boolean; select:(index:number)=>void; tab:string; setTab:(name:string)=>void
}

export function Panels({configure,presenter,busy,position,deck,index,images,refs,missing,onAdd,pick,insertImages,newDeck,onLayout,onError,select,tab,setTab}:Props) {
  const [custom,setCustom] = useState(savedLayouts)
  const page = deck.pages[index]
  const used = page.blocks.length > 0
  const [naming,setNaming] = useState(false)
  const [name,setName] = useState('')
  const [filter,setFilter] = useState('')
  function update(list:Layout[]) {
    try { localStorage.setItem(savedKey,JSON.stringify(list)); setCustom(list);setNaming(false) }
    catch {onError('本机模板存储空间不足。')}
  }
  function save() {
    const body = slice(deck.source,{start:page.bodyStart,end:page.end}).trimEnd()
    if (!name.trim() || !body) return
    update([...custom,{name:name.trim(),title:page.title?.value || '',body}])
  }
  return <>
    <nav className="sd-tabs">{['组件','版式','图片库','演讲'].map(t =>
      <button key={t} aria-pressed={tab===t} onClick={() => setTab(t)}>{t}{t==='图片库' && missing.length>0 && ' · '+missing.length}</button>
    )}</nav>
    {tab==='演讲' && <section className="sd-talk">
      <h3>第 {index+1} 页 · 演讲设置</h3>
      <label>显示方式
        <select aria-label="显示方式" disabled={!!deck.issue} value={page.options?.reveal || ''}
          onChange={e=>configure({reveal:(e.target.value || undefined) as SlideOptions['reveal']})}>
          <option value="">整页显示</option><option value="blocks">逐个组件</option><option value="items">逐条显示</option>
        </select>
      </label>
      {page.options?.reveal && <p>首步直接显示。按空格或 → 继续，← 回看。{page.options.reveal==='items' && '列表、流程和推导等会分步展开。'}</p>}
      <label className="sd-backup-toggle"><input type="checkbox" disabled={!!deck.issue} checked={!!page.options?.backup}
        onChange={e=>configure({backup:e.target.checked})}/>设为备用页</label>
      <p>顺序放映时跳过，按 B 可调出。PDF 保留全部页面。</p>
      <label>演讲备注
        <textarea key={index} aria-label="演讲备注" disabled={!!deck.issue} placeholder="提示自己要讲的重点，或如何过渡到下一页…"
          value={page.options?.notes ?? ''} onChange={e=>configure({notes:e.target.value})}/>
      </label>
      <p>备注保存在 Markdown 中，观众画面和 PDF 不显示。</p>
      <button className="sd-accent" onClick={presenter}>打开演讲者视图</button>
      <p>在独立窗口显示备注、下一页和计时器。投屏时只共享放映窗口。</p>
    </section>}
    {tab==='组件' && <ComponentShelf busy={busy} onAdd={onAdd} position={position} disabled={!!deck.issue} upload={() => pick(insertImages)}/>}
    {tab==='版式' && <div className="sd-layouts">
      <div className="sd-tip"><h3>整场汇报</h3>
        <button onClick={newDeck}><Layers size={17}/>从模板新建<ChevronRight size={14}/></button>
      </div>
      <h3>单页版式</h3>
      <p>{used ? '在本页后插入，保留当前内容。' : '在当前页使用，保留已有标题。'}</p>
      <div className="sd-layout-grid">
        {[...layouts,...custom].map((layout,n) => {
          const preview = parseDeck('## '+layout.title+'\n\n'+layout.body)
          return <div key={n}>
            <button disabled={!!deck.issue} aria-label={layout.name} onClick={() => onLayout(layout)}>
              <Slide deck={{...preview,meta:deck.meta,title:deck.title}} images={images} index={0}/>
              <span>{layout.name}</span>
            </button>
            {n>=layouts.length && <button aria-label={'移除模板 '+layout.name} onClick={() => update(custom.filter((_,i)=>i!==n-layouts.length))}>
              <Trash2 size={13}/></button>}
          </div>
        })}
      </div>
      {naming ? <div className="sd-template-save"><input autoFocus aria-label="模板名称" value={name} placeholder="模板名称" onChange={e=>setName(e.target.value)}/>
        <small>模板保留文字和图片引用，跨项目使用时需重新关联图片。</small>
        <button className="sd-accent" onClick={save} disabled={!name.trim()}>存入本机</button>
        <button onClick={()=>setNaming(false)}>取消</button>
      </div> : <button disabled={!used || !!deck.issue} onClick={() => {setName(page.title?.value||'');setNaming(true)}}>
        <BookmarkPlus size={15}/>存为单页模板
      </button>}
    </div>}
    {tab==='图片库' && <div className="sd-library">
      <button className="sd-upload" disabled={!!deck.issue} onClick={() => pick(insertImages)}><ImagePlus size={16}/>导入并插入</button>
      <p>可拖入或粘贴 PNG、JPEG、WebP。点击缩略图复用原图。</p>
      {missing.map(key => <div className="sd-relink" key={key}><strong>缺少图片</strong><div>{key}</div>
        {validImagePath(key) ? <button onClick={() => pick(()=>{},key)}><ArchiveRestore size={14}/>重新关联</button> :
          <small>请在源码中改用文稿目录内的相对路径。</small>}
      </div>)}
      {!!Object.keys(images).length && <div className="sd-library-info">
        <small>{Object.keys(images).length} 张图片 · {fileSize(libraryBytes(images))} / 64 MB</small>
        <input type="search" aria-label="搜索图片" placeholder="按文件名搜索" value={filter} onChange={e=>setFilter(e.target.value)}/>
      </div>}
      {Object.entries(images).filter(([key])=>key.toLowerCase().includes(filter.trim().toLowerCase())).map(([key,url]) => {
        const pages = [...new Set(refs.get(key))]
        return <section key={key}>
          <button disabled={!!deck.issue} aria-label={'复用 '+key} onClick={() => insertImages([key])}>
            <Thumbnail url={url} path={key}/>
          </button>
          <small>{pages.length ? '引用页' : '未引用 · 仅保留在本机'}</small>
          {pages.map(n => <button className="sd-use" key={n} onClick={()=>select(n-1)}>{n}</button>)}
        </section>
      })}
      {!Object.keys(images).length && !missing.length && <div className="sd-lib-empty"><FilePlus2/>尚未导入图片</div>}
    </div>}
  </>
}

export function ThemeDialog({deck,images,onChange,close}:{deck:Deck;images:Assets;onChange:(source:string,key:string)=>void;close:()=>void}) {
  const field = (key:MetaKey,value:string) => onChange(setMeta(deck,key,value),key)
  return <>
    <div className="sd-row"><h2>演示主题</h2><button onClick={close} aria-label="关闭主题设置"><X size={18}/></button></div>
    <div className="sd-styles">{[['academic','学术蓝'],['zju','浙大蓝'],['teal','青绿']].map(([key,label]) =>
      <button key={key} aria-pressed={deck.meta.theme===key} onClick={()=>field('theme',key)}>
        <Slide deck={{...deck,meta:{...deck.meta,theme:key}}} images={images} index={0}/>{label}
      </button>)}</div>
    <div className="sd-meta">
      {([['author','汇报人'],['institute','单位'],['date','汇报日期']] as const).map(([key,label]) =>
        <label key={key}>{label}<input value={deck.meta[key]} onChange={e=>field(key,e.target.value)}/></label>
      )}
    </div>
    <ThemeSettings deck={deck} change={onChange}/>
    <button className="sd-accent" onClick={close}>完成设置</button>
  </>
}
