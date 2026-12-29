import {gallery,importTable,type Grid} from './results'
import { useRef, useState } from 'react'
import { Copy, Trash2, X, Check, ArrowDown, ArrowUp, ImagePlus, Repeat2, Plus, AlignLeft, AlignCenter, AlignRight, Columns2, Rows2, PanelRightOpen, RotateCcw } from 'lucide-react'
import { type Span, slice } from './markdown'
import { directive, group } from './catalog'
import { ComponentShelf } from './ComponentShelf'
import { icons, semanticItems, accentValue, palette } from './symbols'
import { CropDialog } from './CropDialog'
import { figureFields, figureLink, cropComment, frameComment, type Assets } from './assets'
import { scaledBlock, minScale, maxScale, widthOf, alignmentOf, minWidth, minHeight, maxHeight, minColumn, originalSize, type BlockStyle } from './scale'
import type { Placement } from './flow'

export type PickImage = (use:(keys:string[])=>void, relink?:string)=>void

type Field = { label:string; value:string; replace:(value:string)=>string; help?:string; picture?:boolean }
function fields(raw:string):Field[] {
  const replace = (value:string) => value
  const wrapped = (prefix:string,suffix:string,label:string) => [{
    label,value:raw.slice(prefix.length,raw.length - suffix.length),
    replace:(value:string) => prefix + value + suffix,
  }]
  if (figureFields(raw)) return [{label:'图片',value:raw,replace,picture:true}]
  const info = directive(raw)
  if (info) {
    return info.parts.map((value,i) => ({
      value,label:info.labels[i],picture:info.kind==='gallery'||['图片','左图','右图'].includes(info.labels[i]),
      help:info.kind === 'workflow' ? '每行一步，用 | 分隔步骤名和说明。' :
        info.labels[i] === '趋势图数据' ? '首行填写轴名。之后每行一个标签和数值，用 | 分隔。' : undefined,
      replace:text => info.kind==='gallery'?gallery(info.parts.map((s,n)=>i===n?text:s),info.grid):group(info.kind+(info.kind==='columns'&&info.ratio!==50?' '+info.ratio:''),...info.parts.map((s,n) => i === n ? text : s)),
    }))
  }
  const code = /^\x60{3}([\w+-]*)\n([\s\S]*)\n\x60{3}$/.exec(raw)
  if (code) return [
    {label:'代码语言',value:code[1],replace:lang=>'\x60\x60\x60'+lang.replace(/[^\w+-]/g,'')+'\n'+code[2]+'\n\x60\x60\x60'},
    {label:'代码内容',value:code[2],replace:value=>'\x60\x60\x60'+code[1]+'\n'+value+'\n\x60\x60\x60'},
  ]
  const link = /^\[([^\]\n]*)\]\(([^)\n]*)\)$/.exec(raw)
  if (link) return [
    {label:'链接文字',value:link[1],replace:t=>'['+t.replace(/\]/g,'］')+']('+link[2]+')'},
    {label:'链接目标',value:link[2],replace:t=>'['+link[1]+']('+t.replace(/\)/g,'%29')+')'},
  ]
  const annotation = /^:(icon|badge)\[([^\]]*)\](?: (.*))?$/.exec(raw)
  if (annotation) {
    const prefix=':'+annotation[1]+'['
    return [
      {label:annotation[1]==='icon'?'行内图标':'标签文字',value:annotation[2],replace:v=>prefix+v.replace(/\]/g,'］')+'] '+(annotation[3]||'')},
      {label:'说明文字',value:annotation[3]||'',replace:v=>prefix+annotation[2]+'] '+v},
    ]
  }
  if (raw.startsWith('$$\n') && raw.endsWith('\n$$')) return wrapped('$$\n','\n$$','LaTeX 公式')
  if (raw.startsWith('### ')) return wrapped('### ','','小标题')
  if (raw.startsWith('> ')) return wrapped('> ','','引用或结论')
  if (raw.startsWith('- ') && raw.split('\n').every(line => line.startsWith('- '))) {
    return [{label:'要点列表',help:'每行一个要点。',value:raw.replace(/^- /gm,''),replace:text => text.replace(/^/gm,'- ')}]
  }
  return [{label:'内容',value:raw,replace,help:'支持 Markdown 和行内公式。'}]
}

function ItemEditor({text,change,tasks}:{text:string;change:(s:string)=>void;tasks:boolean}) {
  const lines = text.split('\n')
  function update(i:number,value:string) {
    lines[i]=value
    change(lines.join('\n'))
  }
  return <div className="sd-list-input">
    {lines.map((line,i)=>{
      const key = tasks?line[3]:line.split(' | ')[0]
      const text = line.slice(tasks?6:key.length+3)
      const format = (kind:string,body:string)=>tasks?'- ['+kind+'] '+body:kind+' | '+body
      return <div key={i}>
        {tasks ? <input type="checkbox" aria-label={'完成任务 '+(i+1)} checked={key.toLowerCase()==='x'}
          onChange={e=>update(i,format(e.target.checked?'x':' ',text))}/> :
          <select aria-label={'条目图标 '+(i+1)} value={key} onChange={e=>update(i,format(e.target.value,text))}>
            {semanticItems.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}
          </select>}
        <input aria-label={'条目内容 '+(i+1)} value={text} onChange={e=>update(i,format(key,e.target.value))}/>
        <button aria-label={'移除条目 '+(i+1)} disabled={lines.length===1} onClick={()=>change(lines.filter((_,n)=>n!==i).join('\n'))}><X size={14}/></button>
      </div>
    })}
    <button onClick={()=>change(text+(tasks?'\n- [ ] 新任务':'\narrow | 下一步'))}><Plus size={14}/>添加条目</button>
  </div>
}

function Picture({field, images, pick, onChange}:{field:Field; images:Assets;pick:PickImage;onChange:(value:string,atomic?:boolean)=>void}) {
  const [cropping,setCropping]=useState(false)
  const preview=useRef<HTMLImageElement>(null)
  const figure = figureFields(field.value)
  const {key = '',caption = '',credit = '',width = 100} = figure || {}
  function update(changes:Partial<NonNullable<typeof figure>>) {
    const f = {key,caption,credit,width,crop:figure?.crop,frame:figure?.frame,...changes}
    const img=preview.current
    if(changes.key && changes.key!==key && !f.frame && img?.naturalWidth && img.naturalHeight) {
      f.frame={w:img.naturalWidth,h:img.naturalHeight}
    }
    const text=figureLink(f.key,f.caption,f.credit) + (f.width < 100 ? '\n<!-- width:'+f.width+' -->' : '') + frameComment(f.frame) + cropComment(f.crop)
    onChange(field.replace(text),'crop' in changes || 'key' in changes || 'frame' in changes)
  }
  return <div className="sd-picture">
    <strong>{field.label}</strong>
    {images[key] && <img ref={preview} src={images[key]} alt={caption}/>}
    <button className="sd-upload" title={key?'更换图片，保留图框、位置和裁剪范围':'选择图片'} onClick={() => pick(([path]) => update({key:path}))}>
      <ImagePlus size={15}/>{key ? '原位替换图片' : '选择图片'}
    </button>
    {figure?.frame && <button onClick={()=>update({frame:undefined})}>按新图比例显示</button>}
    {images[key] && <div className="sd-crop-tools">
      <button onClick={()=>setCropping(true)}>裁剪图片</button>
      {figure?.crop && <button onClick={()=>update({crop:undefined})}>还原裁剪</button>}
      {cropping && <CropDialog src={images[key]} initial={figure?.crop}
        apply={crop=>update({crop})} close={()=>setCropping(false)}/>}
    </div>}
    {!!Object.keys(images).length && <select aria-label={field.label+'资源'} value={images[key]?key:''}
      onChange={e => update({key:e.target.value})}>
      <option disabled value="">从图片库选择</option>
      {Object.keys(images).map(path => <option value={path} key={path}>{path.split('/').pop()}</option>)}
    </select>}
    {figure && <>
      {!images[key] && <small>找不到 {key}</small>}
      <label>图注<input value={caption} placeholder="说明图中最重要的观察" onChange={e => update({caption:e.target.value})}/></label>
      <label>来源<input value={credit} placeholder="作者、年份或数据来源" onChange={e => update({credit:e.target.value})}/></label>
      <label>图片宽度 · {width}%<input type="range" min={25} max={100} step={5} value={width}
        onChange={e => update({width:e.target.valueAsNumber})}/></label>
    </>}
  </div>
}

// Standard tables, workflow steps and chart data are editable without typing delimiters.
type GridProps = {text:string;change:(s:string)=>void}
function SeriesEditor({text,change,workflow}:{workflow:boolean} & GridProps) {
  const rows = text.split('\n').map(line=>line.split(/ ?\| ?/))
  if (rows.some(row=>row.length!==2)) return null
  const unit = workflow ? '步骤' : '数据点'
  const min = workflow ? 2 : 3
  const max = workflow ? 5 : 11
  function save() { change(rows.map(row=>row.join(' | ')).join('\n')) }
  return <div className="sd-series">
    <h3>{workflow ? '研究步骤' : '趋势图数据'}</h3>
    {rows.map((row,i)=>{
      const axis = !workflow && !i
      const names = axis ? ['横轴','纵轴'] : workflow ? ['步骤名称','步骤说明'] : ['标签','数值']
      return <div key={i}>
        <div className="sd-row">
          <small>{axis ? '坐标轴' : unit+' '+(workflow ? i+1 : i)}</small>
          {!axis && <button aria-label={'删除'+unit+(workflow ? i+1 : i)} disabled={rows.length<=min}
            onClick={()=>{rows.splice(i,1);save()}}><Trash2 size={13}/></button>}
        </div>
        <div className="sd-cells">
          {row.map((val,c)=><input key={c} value={val} placeholder={names[c]}
            aria-label={names[c]+(axis?'':workflow ? i+1 : i)}
            onChange={e=>{row[c]=e.target.value.replace(/\|/g,'｜');save()}}/>)}
        </div>
      </div>
    })}
    <button disabled={rows.length>=max} onClick={()=>{rows.push(workflow ? ['新步骤',''] : ['', '0']);save()}}>
      <Plus size={14}/>添加{unit}
    </button>
  </div>
}

function TableEditor({text,change}:GridProps) {
  const [error,setError]=useState('')
  const lines = text.split('\n')
  const rows = lines.map(line => line.slice(1,-1).split('|').map(c => c.replace(/^ | $/g,'')))
  const cols = rows[0].length
  if (!lines.every(l => l.startsWith('|') && l.endsWith('|') && !l.includes('\\|')) ||
    !rows[1]?.every(c => /^:?-{3,}:?$/.test(c)) || rows.some(r => r.length !== cols)) return null
  function save() { change(rows.map(r => '| ' + r.join(' | ') + ' |').join('\n')) }
  return <details className="sd-table-edit" open>
    <summary>表格数据</summary>
    <textarea aria-label="粘贴表格" rows={2} placeholder="粘贴 Excel 区域或 LaTeX tabular" value="" onChange={()=>{}}
      onPaste={e=>{
        e.preventDefault()
        try {change(importTable(e.clipboardData.getData('text/plain')));setError('')}
        catch(err){setError((err as Error).message)}
      }}/>
    {error && <small role="alert">{error}</small>}
    <p>指标列选择 ↑ 越大越好，↓ 越小越好。最优加粗，次优加下划线。支持 82.1 ± 0.3。</p>
    <div className="sd-metrics">{rows[0].map((v,i)=>i>0 && <label key={i}>{v.replace(/[↑↓]$/,'')}
      <select aria-label={'第'+(i+1)+'列指标方向'} value={v.match(/[↑↓]$/)?.[0] || ''} onChange={e=>{
        rows[0][i]=v.replace(/\s*[↑↓]$/,'')+(e.target.value?' '+e.target.value:'')
        save()
      }}><option value="">无</option><option>↑</option><option>↓</option></select>
    </label>)}</div>
    <div style={{overflowX:'auto'}}>{rows.map((row,r) => r !== 1 && <div className="sd-cells" key={r}>
      {row.map((val,c) => <input key={c} value={val} aria-label={'第'+(r || '标题')+'行第'+(c+1)+'列'}
        onChange={e => {row[c] = e.target.value.replace(/\|/g,'｜');save()}}/>)}
    </div>)}</div>
    <div className="sd-row">
      <button onClick={() => { rows.push(Array(cols).fill(''));save() }}><Plus size={12}/>加行</button>
      <button onClick={() => {rows.forEach((r,i) => r.push(i===1 ? '---' : ''));save()}}><Plus size={12}/>加列</button>
      <button disabled={rows.length<=3} onClick={() => {rows.pop();save()}}>减行</button>
      <button disabled={cols<2} onClick={() => {rows.forEach(r=>r.pop());save()}}>减列</button>
    </div>
  </details>
}

function GridTools({parts,images,grid={},change}:{parts:string[];images:Assets;grid?:Grid;change:(body:string,atomic?:boolean)=>void}) {
  const [drag,setDrag]=useState<number>()
  const update=(v:Grid)=>change(gallery(parts,{...grid,...v}))
  return <div className="sd-grid-tools">
    <div className="sd-row">
      <button disabled={parts.length>=6} onClick={()=>change(gallery([...parts,''],grid),true)}>添加子图</button>
      <button disabled={parts.length<=2} onClick={()=>change(gallery(parts.slice(0,-1),grid),true)}>移除末图</button>
    </div>
    <div className="sd-grid-order">{parts.map((part,i)=>{
      const url=images[figureFields(part)?.key || '']
      return <button key={i} draggable title="拖动交换子图" aria-label={'子图序号 '+(i+1)}
        onDragStart={()=>setDrag(i)} onDragOver={e=>e.preventDefault()} onDragEnd={()=>setDrag(undefined)}
        onDrop={e=>{
          e.preventDefault()
          if(drag===undefined || drag===i) return
          const next=[...parts]
          next[i]=parts[drag];next[drag]=part
          change(gallery(next,grid),true)
        }}>{url?<img draggable={false} src={url} alt=""/>:i+1}</button>
    })}</div>
    <small>拖动缩略图交换位置。单图裁剪优先。</small>
    <label>总图注<input className="sd-simple" value={grid.caption||''} onChange={e=>update({caption:e.target.value})}/></label>
    <label>统一裁剪<select value={grid.ratio||''} onChange={e=>update({ratio:e.target.value as Grid['ratio'] || undefined})}>
      <option value="">完整原图</option>{['1:1','4:3','16:9'].map(r=><option key={r}>{r}</option>)}
    </select></label>
    <label>图片间距<select value={grid.gap??12} onChange={e=>update({gap:+e.target.value})}>
      <option value="6">紧凑</option><option value="12">标准</option><option value="20">宽松</option>
    </select></label>
    <div className="sd-row">
      <button aria-pressed={!!grid.numbered} onClick={()=>update({numbered:!grid.numbered})}>字母编号</button>
      <button aria-pressed={grid.frame!==false} onClick={()=>update({frame:grid.frame===false})}>子图边框</button>
    </div>
  </div>
}

type Props = {
  layerTools:React.ReactNode
  source:string; editing:Span; images:Assets; pick:PickImage
  onChange:(value:string,atomic?:boolean)=>void; onDone:()=>void; copy:()=>void; focusField?:boolean
  onResize:(changes:Partial<BlockStyle>,key?:string)=>void
  layout:(action:'auto'|'free')=>void
  index:number; row?:Placement; addRight:(value:string)=>void
  splitRow:(right:number,ratio?:number)=>void; remove:()=>void
  move:(direction:number)=>void; first:boolean; last:boolean
}

const alignments=[
  {value:'left',label:'居左',Icon:AlignLeft},
  {value:'center',label:'居中',Icon:AlignCenter},
  {value:'right',label:'居右',Icon:AlignRight},
] as const
function LayoutTools({style,props,choose}:{style:BlockStyle;props:Props;choose:()=>void}) {
  const {index,row,onResize,splitRow,move} = props
  const {height,percent}=style
  const width=widthOf(style)
  return <div className="sd-placement">
    <div className="sd-align" role="group" aria-label="组件对齐">
      {alignments.map(({value,label,Icon})=><button key={value} aria-label={label} title={label}
        aria-pressed={alignmentOf(style)===value} onClick={()=>onResize({align:value})}><Icon size={15}/>{label}</button>)}
    </div>
    {row && !style.free && (row.split ? <>
      <div className="sd-arrange">
        <button onClick={()=>move(index===row.start?1:-1)}><Repeat2 size={14}/>交换左右</button>
        <button onClick={()=>splitRow(row.start+1)}><Rows2 size={14}/>拆成两行</button>
      </div>
      <label>分栏<input type="range" min={minColumn} max={100-minColumn} aria-label="左列占比"
        value={row.split} onChange={e=>splitRow(row.start+1,e.target.valueAsNumber)}/><span>{row.split} / {100-row.split}</span></label>
    </> : <div className="sd-arrange">
      <button onClick={choose}><PanelRightOpen size={14}/>右侧添加</button>
      {row.previous && <button onClick={()=>splitRow(index,50)}><Columns2 size={14}/>与上一个并排</button>}
      {row.next && !row.previous && <button onClick={()=>splitRow(index+1,50)}><Columns2 size={14}/>与下一个并排</button>}
    </div>)}
    <label>宽度<input type="range" aria-label="组件宽度" min={style.free?3:minWidth} max={100} value={width}
      onChange={e=>onResize({width:e.target.valueAsNumber,align:alignmentOf(style)},'width')}/><span>{width}%</span></label>
    <label>高度<input type="range" aria-label="组件高度" min={minHeight-1} max={maxHeight} value={height ?? minHeight-1}
      aria-valuetext={height?height+' 像素':'自动'} onChange={e=>onResize({height:e.target.valueAsNumber<minHeight?undefined:e.target.valueAsNumber},'height')}/>
      <span>{height?height+' px':'自动'}</span></label>
    <label>缩放<input type="range" aria-label="组件整体大小" value={percent} min={minScale} max={maxScale}
      onChange={e=>onResize({percent:e.target.valueAsNumber},'scale')}/><span>{percent}%</span></label>
    <div className="sd-row">
      <button disabled={!height} onClick={()=>onResize({height:undefined})}>自动高度</button>
      <button disabled={percent===100 && style.width===undefined && !height} onClick={()=>onResize(originalSize)}><RotateCcw size={12}/>恢复原始大小</button>
    </div>
  </div>
}

export function Inspector(props:Props) {
  const {source,editing,onChange,onDone,move,first,last,images,pick,remove,addRight}=props
  const style = scaledBlock(slice(source,editing).replace(/\r\n/g,'\n'))
  const raw=style.body
  const [choosing,setChoosing]=useState(false)
  const items = fields(raw)
  const [plain,setPlain] = useState(false)
  const info = directive(raw)
  const tasks = raw.split('\n').every(line=>/^- \[[xX ]\] /.test(line))
  const iconList = info?.kind==='icons' && info.parts[0].split('\n').every(line=>line.includes(' | '))
  if (choosing) return <>
    <div className="sd-row"><h3>在右侧添加组件</h3>
      <button aria-label="取消并排添加" onClick={()=>setChoosing(false)}><X size={16}/></button></div>
    {Object.keys(images).length>0 && <div className="sd-picture"><select aria-label="在右侧复用图片" value=""
      onChange={e=>addRight(figureLink(e.target.value))}>
      <option value="" disabled>从图片库选择</option>
      {Object.keys(images).map(key=><option key={key} value={key}>{key.split('/').pop()}</option>)}
    </select></div>}
    <ComponentShelf onAdd={addRight} disabled={false} upload={()=>pick(([key])=>addRight(figureLink(key)))}/>
  </>
  return <div className="sd-inspector">
    <div className="sd-row"><h3>编辑组件</h3>
      <button className="sd-copy-component" title="复制组件" disabled={props.index<0} onClick={props.copy}><Copy size={14}/>复制组件</button>
      <button aria-label="关闭组件编辑" onClick={onDone}><X size={16}/></button></div>
    <div className="sd-align sd-mode-select">
      <button aria-pressed={!style.free} disabled={style.locked || props.index<0} onClick={()=>props.layout('auto')}>自动布局</button>
      <button aria-pressed={!!style.free} disabled={style.locked || props.index<0} onClick={()=>props.layout('free')}>自由定位</button>
    </div>
    <div className="sd-properties">
    <div className="sd-edit-help">Shift 连选 · Ctrl / ⌘ 多选组件</div>
    {style.free && props.layerTools}
    {style.free && <div className="sd-position">拖动吸附 · 按住 Alt 临时关闭 <span>X {style.free.x}　Y {style.free.y}</span></div>}
    {info?.kind.startsWith('figure-') && <button onClick={() =>
      onChange(group(info.kind==='figure-left'?'figure-right':'figure-left',...info.parts))}><Repeat2 size={15}/>交换图文位置</button>}
    {info?.kind==='columns' && <label>左栏宽度 · {info.ratio}%
      <input className="sd-split" type="range" min={25} max={75} step={5} value={info.ratio}
        onChange={e=>onChange(group('columns '+e.target.value,...info.parts))}/></label>}
    {info?.kind==='gallery' && <GridTools {...info} images={images} change={onChange}/>}
    {plain ? <textarea aria-label="组件源码" rows={13} value={raw} onChange={e => onChange(e.target.value)}/> :
      tasks || iconList ? <ItemEditor tasks={tasks} text={tasks?raw:info!.parts[0]} change={s=>onChange(tasks?s:group('icons',s))}/> :
      items.map((field,i) => {
        if (field.picture) return <Picture key={i} field={field} images={images} pick={pick} onChange={onChange}/>
        const {label,value,replace,help} = field
        if (label==='卡片图标' || label==='行内图标') return <div key={i} className="sd-symbols">
          {['',...icons].map(name=><button key={name} aria-label={name || '无图标'} aria-pressed={name===value}
            onClick={()=>onChange(replace(name))}>{name?<i className={'fas fa-'+name}/>:<X size={12}/>}</button>)}
        </div>
        if (label==='代码语言') return <label key={i}>{label}
          <input className="sd-simple" list="sd-languages" value={value} onChange={e=>onChange(replace(e.target.value))}/>
          <datalist id="sd-languages">{['python','bash','javascript','typescript','json','latex','sql','text'].map(lang=><option key={lang}>{lang}</option>)}</datalist>
        </label>
        if (label==='卡片颜色') {
          const active=accentValue(value).toLowerCase()
          const name=palette.find(item=>item.color===active)?.name
          return <div key={i} className="sd-palette" role="group" aria-label={label}>
            <div className="sd-row">{label}<span>{name || '原稿配色'}</span></div>
            <div>{palette.map(({name,color})=><button key={color} title={name} aria-label={name} aria-pressed={active===color}
              onClick={()=>onChange(replace(color))} style={{backgroundColor:color}}>
              {active===color && <Check size={14} strokeWidth={3}/>}</button>)}</div>
          </div>
        }
        if (['卡片标题','链接文字','链接目标','标签文字','说明文字'].includes(label)) {
          return <label key={i}>{label}<input className="sd-simple" type="text"
            value={value} aria-label={label} onChange={e=>onChange(replace(e.target.value))}/>
            {label==='链接目标' && <small>可填 #实验、#slide-3 或 https:// 地址。</small>}</label>
        }
        const table = value.startsWith('|') && value.includes('---')
        return <div key={i}>
          {table && <TableEditor text={value} change={v => onChange(replace(v))}/>}
          {['趋势图数据','研究步骤'].includes(label) && <SeriesEditor text={value} workflow={label==='研究步骤'}
            change={v => onChange(replace(v))}/>}
          <label>{label}
            <textarea autoFocus={props.focusField && i === 0 && !table} aria-label={label} value={value} rows={table ? 3 : items.length>1 ? 5 : 9}
              onFocus={e => e.target.select()} onChange={e => onChange(replace(e.target.value))}/>
            {help && <small>{help}</small>}
          </label>
        </div>
      })}
    <button className="sd-raw-toggle" onClick={() => setPlain(!plain)}>{plain?'返回字段编辑':'查看组件源码'}</button>
    {!style.locked && <details className="sd-geometry" open>
      <summary>布局与尺寸</summary>
      <LayoutTools style={style} props={props} choose={()=>setChoosing(true)}/>
    </details>}
    </div>
    <div className="sd-row sd-edit-end">
      <button disabled={first} aria-label="上移组件" onClick={() => move(-1)}><ArrowUp size={15}/></button>
      <button disabled={last} aria-label="下移组件" onClick={() => move(1)}><ArrowDown size={15}/></button>
      <button aria-label="删除组件" onClick={remove}><Trash2 size={15}/></button>
      <button className="sd-accent" onClick={onDone}><Check size={14}/>完成</button>
    </div>
  </div>
}
