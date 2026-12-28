import {align,alignActions,layers,type Alignment,type Layer} from './alignment'
import {useRef,useState,type MouseEvent,type KeyboardEvent} from 'react'
import {Copy,Files,Group,Ungroup,Trash2,X,Move,Rows2} from 'lucide-react'
import {arrangePages,deleteBlocks,measure,members,paint,range,reorderBlocks,revise,takeFormat,toggle,transform,type Boxes} from './arrange'
import {pageFlow} from './flow'
import {parseDeck,type Span} from './markdown'
import type {useDeck} from './useDeck'

type Editor=ReturnType<typeof useDeck>
type Click=MouseEvent|KeyboardEvent

export function useSelection(doc:Editor,editingIndex:number) {
  const {deck,index,editor,change}=doc
  const page=deck.pages[index]
  const {selection}=editor
  const {blocks}=pageFlow(deck,page)
  const stage=useRef<HTMLDivElement>(null)
  const [brush,setBrush]=useState<ReturnType<typeof takeFormat>>()
  const pages=selection?.kind==='pages'?selection.indices:[index]
  const ids=selection?.kind==='blocks'?selection.indices:editingIndex>=0?[editingIndex]:[]
  const free=ids.length>0 && ids.every(i=>blocks[i]?.free)
  const locked=ids.some(i=>blocks[i]?.locked)
  const grouped=ids.length>1 && !!blocks[ids[0]]?.group && ids.every(i=>blocks[i].group===blocks[ids[0]].group)
  function boxes() {
    return measure(stage.current!.querySelector('.sd-surface')!,ids)
  }
  function pickPages(next:number[],current:number,anchor=current) {
    if (!next.length) return
    change({source:deck.source,index:current})
    doc.setEditor({editing:undefined,selection:next.length>1?{kind:'pages',indices:next,anchor}:undefined})
  }
  function selectPage(i:number,event:MouseEvent) {
    const anchor=selection?.kind==='pages'?selection.anchor:index
    const next=event.shiftKey ? range(anchor,i) : event.metaKey || event.ctrlKey ? toggle(pages,[i]) : [i]
    const current=next.includes(i)?i:next[0]
    pickPages(next,current,event.shiftKey?anchor:current)
  }
  function saveBlocks(indices:number[],source=deck.source,anchor=indices[0],key?:string) {
    if (source!==deck.source) change({source,index},key)
    const next=source===deck.source?page:parseDeck(source).pages[index]
    doc.setEditor({editing:next.blocks[indices[0]],focusField:false,
      selection:indices.length>1?{kind:'blocks',indices,anchor}:undefined})
  }
  function selectBlock(span:Span,event?:Click) {
    const i=page.blocks.indexOf(span)
    if (i<0 || deck.issue) return
    const clicked=members(blocks,i)
    if (brush && event) {
      if (clicked.some(id=>blocks[id].locked)) return
      saveBlocks(clicked,revise(deck,page,clicked,b=>paint(b,brush,deck.eol)))
      setBrush(undefined)
      doc.setNotice('已应用格式')
      return
    }
    const anchor=selection?.kind==='blocks'?selection.anchor:editingIndex
    if (event?.shiftKey && anchor>=0) {
      const next=[...new Set(range(anchor,i).flatMap(n=>members(blocks,n)))].sort((a,b)=>a-b)
      saveBlocks(next,deck.source,anchor)
    } else if (event?.metaKey || event?.ctrlKey) saveBlocks(toggle(ids,clicked))
    else saveBlocks(clicked,deck.source,i)
  }
  function layout(action:'free'|'auto'|'group'|'ungroup') {
    if (deck.issue || !ids.length || locked) return
    const sizes=boxes()
    const group=action==='group'?crypto.randomUUID():undefined
    const source=revise(deck,page,ids,(b,i)=>{
      const {x,y,w}=sizes.get(i)!
      return {...b,free:action==='auto'?undefined:b.free || {x,y,w},
        group:action==='free'?b.group:group}
    })
    saveBlocks(ids,source)
  }
  function layer(action:Layer) {
    const levels=layers(blocks,ids,action)
    saveBlocks(ids,revise(deck,page,[...levels.keys()],(b,i)=>({...b,z:levels.get(i)})))
  }
  function lock() {
    saveBlocks(ids,revise(deck,page,ids,b=>({...b,locked:!locked})))
  }
  function arrange(action:Alignment) {
    if (locked || grouped) return
    const positions=align(boxes(),action)
    saveBlocks(ids,revise(deck,page,ids,(b,i)=>{
      const {x,y,w,h}=positions.get(i)!
      return {...b,free:{x,y,w},height:['等高','等大小'].includes(action)?h:b.height}
    }))
  }
  function move(sizes:Boxes,dx:number,dy:number,factor=1,key?:string) {
    const moved=[...sizes.keys()]
    if (moved.some(i=>blocks[i].locked)) return
    saveBlocks(moved,transform(deck,page,sizes,dx,dy,factor),moved[0],key)
  }
  function movePages(target?:number,indices=pages) {
    const result=arrangePages(deck,indices,target)
    if (!result) return
    change(result)
    if (target!==undefined && indices.length>1) doc.setEditor({selection:{kind:'pages',indices:range(result.index,result.index+indices.length-1),anchor:result.index}})
  }
  function reorder(direction:number) {
    const next=reorderBlocks(deck,page,ids,direction)
    if (next) saveBlocks(next.ids,next.source)
  }
  function remove() {
    saveBlocks([],deleteBlocks(deck,page,ids))
  }
  function format() {
    if (brush) setBrush(undefined)
    else if (ids.length===1) setBrush(takeFormat(blocks[ids[0]]))
  }
  function shortcut(e:globalThis.KeyboardEvent) {
    if (deck.issue || !['画布','浏览'].includes(editor.view) || e.defaultPrevented) return false
    const mod=e.ctrlKey || e.metaKey
    const k=e.key.toLowerCase()
    if (mod && k==='a') {
      if (ids.length) saveBlocks(blocks.map((_,i)=>i))
      else pickPages(deck.pages.map((_,i)=>i),index)
    } else if (mod && k==='g' && ids.length>1) layout(e.shiftKey?'ungroup':'group')
    else if (k==='delete' || k==='backspace') {
      if (ids.length) remove()
      else if (pages.length>1) movePages()
      else if ((e.target as HTMLElement)?.closest?.('.sd-thumbs,.sd-sorter')) movePages()
      else return false
    } else if (free && ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) {
      const step=e.shiftKey?10:1
      move(boxes(),k==='arrowleft'?-step:k==='arrowright'?step:0,k==='arrowup'?-step:k==='arrowdown'?step:0,1,'move'+index+'-'+ids.join('-'))
    } else return false
    e.preventDefault()
    return true
  }
  return {ids,pages,grouped,free,reorder,locked,lock,layer,arrange,count:blocks.length,pickPages,selectBlock,selectPage,movePages,move,remove,layout,format,brush,stage,shortcut,
    scale:(factor:number)=>move(boxes(),0,0,factor)}
}

export function LayerTools({selected}:{selected:ReturnType<typeof useSelection>}) {
  return <div className="sd-layer-tools">
    <button aria-pressed={selected.locked} onClick={selected.lock}>{selected.locked?'解锁位置':'锁定位置'}</button>
    <select value="" aria-label="图层顺序" onChange={e=>selected.layer(e.target.value as Layer)}>
      <option value="" disabled>图层顺序</option>
      {['置顶','上移一层','下移一层','置底'].map(name=><option key={name}>{name}</option>)}
    </select>
  </div>
}

export function MultiPanel({selected,copy,duplicate,close}:{selected:ReturnType<typeof useSelection>;
  copy:()=>void;duplicate:()=>void;close:()=>void}) {
  const {ids,free,grouped,layout,remove,scale}=selected
  return <div className="sd-multi">
    <div className="sd-row"><h3>{grouped?'组件组合':'已选 '+ids.length+' 个组件'}</h3>
      <button aria-label="取消多选" onClick={close}><X size={16}/></button></div>
    <p>{grouped?'拖动任一成员移动组合。取消组合可单独编辑。':free?'拖动选择框右下角等比缩放。':'将选中组件组合后，即可一起移动和缩放。'}</p>
    {free && <LayerTools selected={selected}/>}
    {!grouped && !selected.locked && <>
      <small>对齐时转为自由定位，等尺寸以文稿中首个所选组件为准。</small>
      <div className="sd-distribute">{alignActions.map(a=><button key={a} disabled={a.endsWith('均分') && ids.length<3}
        onClick={()=>selected.arrange(a)}>{a}</button>)}</div>
    </>}
    <button disabled={selected.locked} className="sd-accent" onClick={()=>layout(grouped?'ungroup':'group')}>
      {grouped?<><Ungroup size={16}/>取消组合</>:<><Group size={16}/>组合组件</>}
    </button>
    {!free && <div className="sd-arrange">
      <button disabled={ids[0]===0} onClick={()=>selected.reorder(-1)}>上移所选组件</button>
      <button disabled={ids.at(-1)===selected.count-1} onClick={()=>selected.reorder(1)}>下移所选组件</button>
    </div>}
    {free && !selected.locked?<div className="sd-arrange"><button onClick={()=>scale(.9)}>缩小 10%</button>
      <button onClick={()=>scale(1.1)}>放大 10%</button></div>:null}
    <button disabled={selected.locked} onClick={()=>layout(free?'auto':'free')}>{free?<><Rows2 size={15}/>恢复自动布局</>:<><Move size={15}/>自由定位</>}</button>
    <button onClick={copy}><Copy size={15}/>复制所选组件</button>
    <button onClick={duplicate}><Files size={15}/>创建副本</button>
    <button onClick={remove}><Trash2 size={15}/>删除所选组件</button>
  </div>
}
