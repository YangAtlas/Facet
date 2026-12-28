import {useState,type CSSProperties} from 'react'
import {parseDeck,setMeta,type Deck} from './markdown'
import {deliver} from './deliver'

const options={
  titleFont:['宋体','黑体'],bodyFont:['宋体','黑体'],latin:['Georgia','Times New Roman','Arial'],
  titleSize:[32,35,37,40,44],bodySize:[20,22,24,26,28],caption:[15,17,19,21],citation:[13,15,17,19],
  gap:[12,18,25,32,40],margin:[32,40,48,56,64],line:[1.25,1.4,1.54,1.7,1.85],
}
const labels={titleFont:'中文标题',bodyFont:'中文正文',latin:'英文与数字',titleSize:'标题字号',bodySize:'正文字号',
  caption:'图注字号',citation:'引用字号',gap:'组件间距',margin:'左右边距',line:'行距'}
const toggles={nav:'章节导航',number:'页码',author:'页脚署名',logo:'浙大标识'}
const defaults={titleFont:'宋体',bodyFont:'宋体',latin:'Georgia',titleSize:37,bodySize:24,caption:19,citation:15,
  gap:25,margin:48,line:1.54,nav:true,number:true,author:true,logo:true}
type Style=typeof defaults
type Preset={name:string;style:Style;theme:string}
function validate(value:unknown):Style {
  if (!value || typeof value!=='object' || Array.isArray(value)) throw new Error('主题格式错误')
  for (const [key,v] of Object.entries(value)) {
    if (Object.hasOwn(options,key) && (options[key as keyof typeof options] as unknown[]).includes(v)) continue
    if (Object.hasOwn(toggles,key) && typeof v==='boolean') continue
    throw new Error('未知的主题选项或数值')
  }
  return {...defaults,...value}
}
function preset(value:Preset) {
  if (!value || typeof value.name!=='string' || !value.name.trim() || !['academic','zju','teal'].includes(value.theme))
    throw new Error('请选择 Facet 导出的主题 JSON 文件。')
  return {name:value.name.trim().slice(0,60),style:validate(value.style),theme:value.theme}
}
function read(deck:Deck) {
  try { return validate(JSON.parse(deck.meta.facetStyle)) } catch {return defaults}
}
export function typography(deck:Deck) {
  const s=read(deck)
  const family=(name:string)=>s.latin+','+(name==='黑体'?'FacetHei,sans-serif':'FacetSong,serif')
  const css={
    '--research-title':family(s.titleFont),'--research-body':family(s.bodyFont),
    '--research-title-size':s.titleSize+'px','--research-size':s.bodySize+'px',
    '--research-gap':s.gap+'px','--research-margin':s.margin+'px','--research-line':s.line,
    '--research-caption':s.caption+'px','--research-citation':s.citation+'px',
  } as CSSProperties
  return {s,css}
}
function apply(deck:Deck,p:Preset) {
  return setMeta(parseDeck(setMeta(deck,'theme',p.theme)),'facetStyle',JSON.stringify(p.style))
}
const saved='facet-themes-v3'
const topicKey=(topic:string)=>saved+'-'+topic.trim()
export function withDefaultStyle(source:string) {
  const deck=parseDeck(source)
  const topic=deck.meta.topic
  if (topic.trim()) {
    try {
      const raw=localStorage.getItem(topicKey(topic))
      if (raw) return apply(deck,preset(JSON.parse(raw)))
    } catch { /* Local preferences are optional. */ }
  }
  return source
}
function getPresets():Preset[] {
  try { return JSON.parse(localStorage.getItem(saved)||'[]').map(preset) } catch {return []}
}
export function ThemeSettings({deck,change}:{deck:Deck;change:(source:string,key:string)=>void}) {
  const s=read(deck)
  const [list,setList]=useState(getPresets)
  const [name,setName]=useState('实验室主题')
  const [message,setMessage]=useState('')
  const topic=deck.meta.topic.trim()
  function update(value:Partial<Style>) {
    change(setMeta(deck,'facetStyle',JSON.stringify({...s,...value})),'style-'+Object.keys(value)[0])
  }
  async function save(action:'save'|'default'|'export'|'clear') {
    try {
      const value=preset({theme:deck.meta.theme,name,style:s})
      if (action==='export') {
        const file=await deliver(value.name,'json',new TextEncoder().encode(JSON.stringify(value,null,2)))
        setMessage(file?'已导出 '+file:'')
      } else if (action==='default' || action==='clear') {
        if (action==='clear') localStorage.removeItem(topicKey(topic))
        else localStorage.setItem(topicKey(topic),JSON.stringify(value))
        setMessage(action==='clear'?'已清除课题默认主题':'此课题新建的文稿将使用当前主题。')
      } else {
        const next=[value,...list.filter(p=>p.name!==value.name)]
        localStorage.setItem(saved,JSON.stringify(next))
        setList(next)
        setMessage('已保存「'+value.name+'」')
      }
    } catch(e){setMessage((e as Error).message)}
  }
  function load(p:Preset) {
    change(apply(deck,p),'theme-import')
    setName(p.name)
    setMessage('已应用「'+p.name+'」')
  }
  return <section className="sd-typography">
    <h3>全局样式 · 画布像素</h3>
    <div>{(Object.keys(options) as (keyof typeof options)[]).map(key=>
      <label key={key}>{labels[key]}<select aria-label={labels[key]} value={s[key]} onChange={e=>update({[key]:typeof s[key]==='number'?+e.target.value:e.target.value})}>
        {options[key].map(v=><option key={v}>{v}</option>)}
      </select></label>)}</div>
    <footer>{(Object.keys(toggles) as (keyof typeof toggles)[]).map(key=>
      (key!=='logo' || deck.meta.theme==='zju') && <label key={key}><input type="checkbox" checked={s[key]} onChange={e=>update({[key]:e.target.checked})}/>{toggles[key]}</label>)}
      <button onClick={()=>update(defaults)}>恢复标准样式</button>
    </footer>
    <footer>
      <input aria-label="主题名称" value={name} maxLength={60} onChange={e=>setName(e.target.value)}/>
      <button onClick={()=>save('save')}>保存主题</button>
      <select aria-label="我的主题" value="" onChange={e=>load(list[+e.target.value])}>
        <option disabled value="">我的主题</option>{list.map((p,i)=><option value={i} key={p.name}>{p.name}</option>)}
      </select>
      <button onClick={()=>save('export')}>导出主题</button>
      <button onClick={()=>{
        const input=document.createElement('input')
        input.type='file';input.accept='.json'
        input.onchange=async()=>{
          const file=input.files?.[0]
          if (!file) return
          try {
            if (file.size>32768) throw new Error('主题文件过大')
            load(preset(JSON.parse(await file.text())))
          } catch {setMessage('读取失败，请选择 Facet 导出的主题 JSON 文件。')}
        }
        input.click()
      }}>导入主题</button>
    </footer>
    {topic && <footer><button onClick={()=>save('default')}>设为课题默认</button><button onClick={()=>save('clear')}>清除课题默认</button></footer>}
    <small role="status">{message}</small>
  </section>
}
