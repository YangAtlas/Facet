import {useEffect,useMemo,useState} from 'react'
import {BookOpen,Image as Picture,Plus,Sigma,Table2} from 'lucide-react'
import {materials,types} from './materials'
import {entryFor,listReports,picturesFor,type Report} from './library'
import {parseDeck,setSlideOptions} from './markdown'
import {capture} from './reuse'
import type {Assets} from './assets'
import {Slide} from './Slide'
import {WorkDialog,type ToolProps} from './Workbench'

const icons={图片:Picture,公式:Sigma,表格:Table2,文献:BookOpen}
export function MaterialsDialog({doc,close,library}:ToolProps & {library:()=>void}) {
  const [reports,setReports]=useState<Report[]>([])
  const [query,setQuery]=useState('')
  const [kind,setKind]=useState('全部')
  const [selected,setSelected]=useState(0)
  const [error,setError]=useState('')
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [media,setMedia]=useState<{id:string;images:Assets}>()
  const topic=doc.deck.meta.topic.trim()
  useEffect(()=>{
    let cancelled=false
    doc.flush().then(()=>listReports()).then(rows=>{
      if(!cancelled)setReports(rows.filter(r=>!!topic && r.topic===topic && !r.trashed && !r.issue && r.id!==doc.project))
    }).catch(()=>setError('无法读取课题文稿，请检查文稿库。')).finally(()=>setLoading(false))
    return ()=>{cancelled=true}
  },[])
  const items=useMemo(()=>{
    const seen=new Set<string>()
    const records=[{id:doc.project,title:doc.deck.title||'当前文稿',deck:doc.deck},
      ...reports.map(r=>({id:r.id,title:r.title,deck:parseDeck(r.source)}))]
    return records.flatMap(({id,title,deck})=>materials(deck).flatMap(item=>{
      const label=deck.pages[item.page].title?.value || '未命名页'
      const key=JSON.stringify([id,item.kind,item.name,item.raw,item.ref?.id])
      if(seen.has(key)) return []
      seen.add(key)
      return [{...item,id,title,label,source:deck.source}]
    }))
  },[reports,doc.deck,doc.project])
  const matching=useMemo(()=>items.filter(m=>[m.name,m.label,m.title,m.path,m.raw,m.ref?.id].join(' ')
    .toLowerCase().includes(query.trim().toLowerCase())),[items,query])
  const shown=matching.filter(m=>kind==='全部'||kind===m.kind)
  const item=shown[selected]
  const id=item?.path?item.id:undefined
  useEffect(()=>{
    let cancelled=false
    if(id && id!==doc.project) {
      setError('')
      picturesFor(id).then(images=>{if(!cancelled)setMedia({id,images:images||{}})})
        .catch(()=>{if(!cancelled)setError('无法读取来源图片。')})
    }
    return ()=>{cancelled=true}
  },[id])
  const images=id===doc.project?doc.images:!id?{}:media?.id===id?media.images:undefined
  const preview=useMemo(()=>item && !item.ref?parseDeck('## '+item.label+'\n\n'+item.raw):undefined,[item])
  const refs=doc.deck.pages[doc.index].options?.citations||[]
  const cited=item?.ref && refs.some(r=>r.id===item.ref?.id&&r.title===item.ref.title)
  const missing=item?.path && images && !images[item.path]
  async function insert(){
    if(!item||!images||busy||cited||missing) return
    setBusy(true)
    try {
      if(item.id!==doc.project) {
        const entry=await entryFor(item.id)
        if(!entry || entry.trashed || entry.source!==item.source || parseDeck(entry.source).meta.topic.trim()!==topic)
          throw new Error('来源文稿已更改，请重新打开素材库。')
      }
      if(item.ref) {
        const source=setSlideOptions(doc.deck,[doc.index],{citations:[...refs,item.ref]})
        if(new TextEncoder().encode(source).length>4*1024*1024) throw new Error('引用后文稿将超过 4 MB。')
        doc.change({source,index:doc.index})
      } else if(preview) {
        if(preview.issue || preview.pages.length!==1 || preview.pages[0].blocks.length!==1) throw new Error('此组件不能单独插入。')
        await doc.insertMaterial(capture(preview,0,images,0))
      }
      close()
    } catch(e){setError((e as Error).message);setBusy(false)}
  }
  return <WorkDialog title="课题素材库" wide close={close} busy={busy}>
    {!topic?<><p>在文稿库中为当前文稿选择课题，即可查看和复用同一课题下的素材。</p>
      <button className="sd-accent" onClick={library}>打开文稿库</button></>:<>
    <div className="sd-work-row">
      <strong>{topic}</strong>
      <input type="search" data-focus aria-label="搜索课题素材" placeholder="搜索素材、页标题或来源文稿" value={query}
        onChange={e=>{setQuery(e.target.value);setSelected(0)}}/>
    </div>
    <nav>{['全部',...types].map(k=><button key={k} aria-pressed={kind===k}
      onClick={()=>{setKind(k);setSelected(0);setError('')}}>{k} <small>{matching.filter(m=>k==='全部'||m.kind===k).length}</small></button>)}</nav>
    <div className="sd-materials">
      <div className="sd-work-list">
        {!shown.length && <p>{loading?'正在读取课题…':query?'没有匹配的素材':'暂无此类素材'}</p>}
        {shown.map((m,i)=>{
          const Icon=icons[m.kind]
          return <button key={i} aria-pressed={i===selected} onClick={()=>{setSelected(i);setError('')}}>
            <Icon size={17}/><span>{m.name}<small>{m.title} · 第 {m.page+1} 页</small></span>
          </button>
        })}
      </div>
      <section>
        {item?<>{item.ref?<article><BookOpen/><h3>{item.name}</h3><p>{item.raw}</p></article>:
          missing?<p>此图缺失，请在来源文稿中重新关联。</p>:!images?<p>正在读取图片…</p>:
          preview && <Slide deck={preview} index={0} images={images}/>}
          <p>{item.title} / 第 {item.page+1} 页 · {item.label}</p></>:
          <p>素材随课题中的文稿自动更新，插入后可独立编辑。</p>}
      </section>
    </div>
    <footer>{error?<small role="alert">{error}</small>:<small>插入到第 {doc.index+1} 页，来源文稿保持不变。</small>}
      <button disabled={busy||!item||!images||!!missing||cited} className="sd-accent" onClick={insert}>
        <Plus size={15}/>{cited?'本页已引用':item?.ref?'引用到本页':'插入素材'}</button>
    </footer></>}
  </WorkDialog>
}
