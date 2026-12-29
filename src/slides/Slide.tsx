import {typography} from './ThemeSettings'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { Plus } from 'lucide-react'
import { ImageContext } from './Content'
import { chaptersOf, ChapterBar, NavigationContext } from './Navigation'
import { SelectionBox, useTransform, type Transform } from './Transform'
import { Block, contentOverflows } from './Block'
import { revealSteps } from './progress'
import { pageFlow } from './flow'
import { clamp, minColumn, type BlockRow, type BlockStyle, type StyledBlock } from './scale'
import type { Assets } from './assets'
import logo from '../../Template/PPT/Template-Update-Beamer/zju.png?inline'
import { slice, type Deck, type Span } from './markdown'

type Props = {
  deck: Deck
  index: number
  images?: Assets
  editing?: Span
  onHeading?: (key: 'title' | 'chapter', value: string) => void
  onEdit?: (range?: Span,event?:React.MouseEvent|React.KeyboardEvent) => void
  selected?:number[]
  onTransform?:Transform
  onResize?: (range:Span,changes:Partial<BlockStyle>) => void
  onJump?:(index:number)=>void
  step?:number
  onSteps?:(count:number)=>void
  print?:boolean
  scope?:number[]
  onOverflow?: (over: boolean) => void
}

// Use one physical canvas size for editing, previews and presenting.
export function Slide({deck, index, images = {}, editing, onHeading, onEdit, onResize, onOverflow,onJump,step,onSteps,print,scope,selected=[],onTransform}: Props) {
  const page = deck.pages[index]
  const {meta} = deck
  const {css,s}=typography(deck)
  const flow=pageFlow(deck,page)
  const cover = page.blocks.some(b => slice(deck.source,b).startsWith('::: cover'))
  const chapters = chaptersOf(deck,scope)
  const host = useRef<HTMLDivElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const gestures=useTransform(surface,flow.blocks,selected,onTransform)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = host.current!
    const resize = () => setScale(el.getBoundingClientRect().width / 1200)
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!onOverflow) return
    const el = surface.current!
    const check = () => onOverflow(contentOverflows(el))
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el.firstElementChild!)
    el.querySelectorAll('.sd-block-body').forEach(item=>observer.observe(item))
    return () => observer.disconnect()
  }, [onOverflow, page, images])
  useLayoutEffect(() => {
    if (step===undefined) return
    const count=revealSteps(surface.current!,page.options?.reveal,step)
    onSteps?.(count)
  }, [page,step,onSteps])
  const title = page.title?.value || ''
  const number = (i: number) => String(i).padStart(2, '0')
  return <NavigationContext.Provider value={{deck,index,chapters,jump:onJump,print,scope}}>
    <ImageContext.Provider value={images}><div className="sd-frame" ref={host}>
    <article data-theme={meta.theme} className={'sd-slide' + (onEdit ? ' sd-editable' : '') + (cover ? ' sd-cover' : '')}
      style={{...css,transform: 'scale(' + scale + ')'}}>
      {s.nav?<ChapterBar key={"nav-"+index} onChange={onHeading && (value=>onHeading("chapter",value))}/>:<div className="sd-page-top"/>}
      <div className="sd-surface" ref={surface} key={index} {...gestures}>
        <div>
          <div className="sd-heading">
          {onHeading ? <textarea rows={1} aria-label="幻灯片标题" value={title} placeholder="点击输入标题"
            onChange={e => onHeading('title', e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault()
              onEdit?.(page.blocks[0])
            } }} /> : <h2>{title}</h2>}
          {meta.theme === 'zju' && s.logo && <img className="sd-emblem" src={logo} alt="浙江大学"/>}
          </div>
          <div className="sd-blocks">
            {flow.rows.map(row=><Row key={row.start} row={row} blocks={flow.blocks} spans={page.blocks}
              editing={editing} selected={selected} onEdit={onEdit} onResize={onResize}/>)}
            {cover && <div className="sd-byline"><b>{meta.author}</b><div>{meta.institute}</div><div>{meta.date}</div></div>}
            {onEdit && !page.blocks.length && <button className="sd-empty" onClick={() => onEdit()}>
              <Plus size={28}/> 点击输入正文
            </button>}
          </div>
          {!!page.options?.citations?.length && <div className="sd-citation">{page.options.citations.map(c=>c.short).join('　·　')}</div>}
        </div>
          {onTransform && <aside className="sd-guides" aria-hidden="true"><i/><i/><output/></aside>}
        {onTransform && selected.length>1 && selected.every(i=>flow.blocks[i]?.free) &&
          <SelectionBox surface={surface} selected={selected} blocks={flow.blocks}/>}
      </div>
      <div className="sd-page-footer">
        <span>{s.author && meta.author || deck.title}</span>
        {s.author && meta.author && <span>{deck.title}</span>}
        <span hidden={!s.number}>{number(index + 1)} / {number(deck.pages.length)}</span>
      </div>
    </article>
  </div></ImageContext.Provider></NavigationContext.Provider>
}

type RowProps = Pick<Props,'editing'|'onEdit'|'onResize'|'selected'> & {
  row:BlockRow; blocks:StyledBlock[]; spans:Span[]
}
function Row({row:{start,split},blocks,spans,editing,onEdit,onResize,selected=[]}:RowProps) {
  const [preview,setPreview]=useState<number>()
  const ratio=preview ?? split
  function cell(i:number) {
    const span=spans[i]
    const free=blocks[i].free
    return <div className={'sd-block-slot'+(free?' sd-floating':'')}
      style={free?{left:free.x,top:free.y,width:free.w,zIndex:blocks[i].z}:undefined}>
      {onEdit && blocks[i].locked && <span className="sd-pin">已锁定</span>}
      <Block block={blocks[i]} number={i+1}
        selected={selected.includes(i) || (editing && span.start>=editing.start && span.start<editing.end)}
        edit={onEdit && (e=>onEdit(span,e))} resize={onResize && !blocks[i].locked && !blocks[i].group && !(selected.length>1 && selected.includes(i)) ? (changes=>onResize(span,changes)):undefined}/>
    </div>
  }
  function move(e:PointerEvent<HTMLButtonElement>,commit=false) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const row=e.currentTarget.parentElement!
    const rect=row.getBoundingClientRect()
    const gap=e.currentTarget.getBoundingClientRect().width
    const next=clamp(100*(e.clientX-rect.left-gap/2)/(rect.width-gap),minColumn,100-minColumn)
    setPreview(commit?undefined:next)
    if (commit && next!==split) onResize?.(spans[start+1],{split:next})
  }
  const detached=blocks[start].free && (!ratio || blocks[start+1].free)
  return <div className={'sd-block-row'+(ratio?' sd-two':'')+(detached?' sd-detached':'')}
    style={ratio?{gridTemplateColumns:'minmax(0,'+ratio+'fr) 32px minmax(0,'+(100-ratio)+'fr)'}:undefined}>
    {cell(start)}
    {ratio && <>
      {onResize && !blocks[start].free && !blocks[start+1].free && <button className="sd-gutter" role="slider" aria-label={'调整第 '+(start+1)+' 个组件所在行的分栏'}
        title="拖动调整两列宽度，双击平分" aria-valuenow={ratio} aria-valuemin={minColumn} aria-valuemax={100-minColumn}
        onPointerDown={e=>{if(e.isPrimary && e.button===0){e.preventDefault();e.currentTarget.setPointerCapture(e.pointerId)}}}
        onPointerMove={e=>move(e)} onPointerUp={e=>move(e,true)} onLostPointerCapture={()=>setPreview(undefined)}
        onDoubleClick={()=>onResize(spans[start+1],{split:50})}
        onKeyDown={e=>{
          const values:Record<string,number>={ArrowLeft:ratio-1,ArrowRight:ratio+1,Home:minColumn,End:100-minColumn,Enter:50}
          if (Object.hasOwn(values,e.key)) {e.preventDefault();onResize(spans[start+1],{split:values[e.key]})}
        }}>{preview && <output>{ratio} / {100-ratio}</output>}</button>}
      {cell(start+1)}
    </>}
  </div>
}
