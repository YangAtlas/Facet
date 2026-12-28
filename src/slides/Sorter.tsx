import {useEffect,useRef,useState,type HTMLAttributes,type MouseEvent} from 'react'
import {ArrowDown,ArrowUp,ChevronsRight,Eye,EyeOff,Layers,NotebookPen,SplitSquareHorizontal} from 'lucide-react'
import {moveSection,renameSection,sections} from './chapters'
import {type Deck,type Frame,type SlideOptions} from './markdown'
import type {Assets} from './assets'
import {Slide} from './Slide'

type Props = {
  deck:Deck; index:number; images:Assets; selected:number[]
  dragProps:(i:number)=>HTMLAttributes<HTMLButtonElement>
  select:(i:number,event:MouseEvent)=>void
  pick:(ids:number[],i:number)=>void
  menu:(e:MouseEvent,i:number)=>void
  edit:(i:number)=>void
  change:(frame:Frame,key?:string)=>void
  configure:(options:SlideOptions)=>void
}

export function Sorter({deck,index,images,selected,select,pick,menu,edit,dragProps,change,configure}:Props) {
  const [width,setWidth]=useState(250)
  const [grouped,setGrouped]=useState(false)
  const current=useRef<HTMLButtonElement>(null)
  const groups=sections(deck)
  const rows=grouped?groups:[{name:'',ids:deck.pages.map((_,i)=>i)}]
  const backup=selected.every(i=>deck.pages[i].options?.backup)
  const section=groups.find(g=>g.ids.includes(index))!
  useEffect(()=>{current.current?.scrollIntoView({block:'nearest'})},[index,grouped])
  function split() {
    let name='新章节', n=1
    while (groups.some(g=>g.name===name)) name='新章节 '+(++n)
    setGrouped(true)
    change(renameSection(deck,section.ids.filter(i=>i>=index),name))
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('#chapter-'+index)?.select())
  }
  return <>
    <header className="sd-sort-tools">
      <nav>
        <button aria-pressed={!grouped} onClick={()=>setGrouped(false)}>全部页面</button>
        <button aria-pressed={grouped} onClick={()=>setGrouped(true)}>按章节</button>
      </nav>
      <strong>已选 {selected.length} / {deck.pages.length} 页</strong>
      <button disabled={!!deck.issue} onClick={()=>configure({backup:!backup})}>
        {backup?<><Eye/>恢复放映</>:<><EyeOff/>设为备用页</>}
      </button>
      <button disabled={!!deck.issue || !!section.name && index===section.ids[0]} onClick={split}>
        <SplitSquareHorizontal/>从本页新建章节
      </button>
      <label>缩略图<input aria-label="缩略图大小" type="range" min={160} max={410} step={10} value={width} onChange={e=>setWidth(Number(e.target.value))}/></label>
    </header>
    <div className="sd-sorter" aria-label="幻灯片浏览">
      <p>拖动调整顺序，双击回到画布。Shift 连选，Ctrl / ⌘ 逐页多选。</p>
      {rows.map(({name,ids},n)=>{
        const start=ids[0]
        function move(d:1|-1) {
          const frame=moveSection(deck,n,d)
          if (frame) change(frame)
        }
        return <section key={start}>
          {grouped && <header>
            <input id={'chapter-'+start} disabled={!!deck.issue} aria-label={'第 '+(n+1)+' 组章节名称'}
              placeholder="未分章" value={name} onChange={e=>change(renameSection(deck,ids,e.target.value),'section'+start)}/>
            <button onClick={()=>pick(ids,start)} title="选中本章全部页面"><Layers/>{ids.length} 页</button>
            <span/>
            <button disabled={!n || !!deck.issue} aria-label={'上移第 '+(n+1)+' 章'} title="上移整章" onClick={()=>move(-1)}><ArrowUp/></button>
            <button disabled={n===groups.length-1 || !!deck.issue} aria-label={'下移第 '+(n+1)+' 章'} title="下移整章" onClick={()=>move(1)}><ArrowDown/></button>
          </header>}
          <div style={{gridTemplateColumns:'repeat(auto-fill,minmax(min(100%,'+width+'px),1fr))'}}>
            {ids.map(i=>{
              const p=deck.pages[i]
              return <button key={i} className="sd-sort-tile" ref={index===i?current:null} {...dragProps(i)}
                aria-current={i===index?'page':undefined} aria-pressed={selected.includes(i)}
                aria-label={'第 '+(i+1)+' 页 '+(p.title?.value||'未命名')+(p.options?.backup?' · 备用页':'')}
                onContextMenu={e=>menu(e,i)} onClick={e=>select(i,e)} onDoubleClick={()=>edit(i)}
                onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();edit(i)}}}>
                <Slide deck={deck} index={i} images={images}/>
                <footer><b>{String(i+1).padStart(2,'0')}</b>
                  <span title={p.title?.value}>{!grouped && p.section && <small>{p.section}　</small>}{p.title?.value || '未命名'}</span>
                  {p.options?.notes && <NotebookPen aria-label="含演讲备注"/>}
                  {p.options?.reveal && <ChevronsRight aria-label="逐步显示"/>}
                  {p.options?.backup && <em><EyeOff/>备用</em>}
                </footer>
              </button>
            })}
          </div>
        </section>
      })}
    </div>
  </>
}
