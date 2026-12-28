import {ranks} from './results'
import { createContext, Fragment, useContext, useMemo, type ReactNode } from 'react'
import { ArrowRight, ImagePlus, KeyRound, Lightbulb, TriangleAlert, BookOpen } from 'lucide-react'
import { Marked, type Token, type Tokens } from 'marked'
import { renderMath } from '../core/math'
import { accentValue, icons, semanticItems } from './symbols'
import { Contents, MarkdownLink } from './Navigation'
import { directive } from './catalog'
import { figureFields, imageKey, type Assets } from './assets'

export const ImageContext = createContext<Assets>({})

function InlineImage({href,alt}:{href:string;alt:string}) {
  const images = useContext(ImageContext)
  const url = images[imageKey(href)]
  return url ? <img className="sd-inline-image" src={url} alt={alt}/> :
    <span className="sd-missing">图片不可用 · {href}</span>
}

function Figure({raw,letter}:{raw:string;letter?:string}) {
  const images = useContext(ImageContext)
  const fig = figureFields(raw.trim())
  const url = fig && images[fig.key]
  if (!url) return <div className="sd-image-slot sd-missing"><ImagePlus size={36}/>
    {raw ? '缺少图片 · ' + (fig?.key || raw) : '选择图片'}</div>
  return <figure className="sd-figure" style={{width:fig.width+'%'}}>
    {fig.crop ? <div className="sd-crop-wrap">
      <div className="sd-cropped" key={fig.crop.w+'/'+fig.crop.h}>
        <img src={url} alt={fig.caption || fig.key} style={{
          width:1000000/fig.crop.w+'%',height:1000000/fig.crop.h+'%',
          left:-100*fig.crop.x/fig.crop.w+'%',top:-100*fig.crop.y/fig.crop.h+'%',
        }} onLoad={e=>{
          const image=e.currentTarget
          const ratio=image.naturalWidth*fig.crop!.w/(image.naturalHeight*fig.crop!.h)
          image.parentElement!.style.setProperty('--crop-ratio',String(ratio))
        }}/>
      </div>
    </div> : <img src={url} alt={fig.caption || fig.key}/>}
    {(fig.caption || letter) && <figcaption data-letter={letter}>{letter && <b>({letter}) </b>}{fig.caption}</figcaption>}
    {fig.credit && <small>来源　{fig.credit}</small>}
  </figure>
}

const markdown = new Marked({
  extensions: [{
    name:'annotation',level:'inline',
    start(text) { return text.search(/:(?:icon|badge)\[|==/) },
    tokenizer(text) {
      const token = /^:(icon|badge)\[([^\]\n]+)\]/.exec(text)
      if (token) return {type:token[1],raw:token[0],text:token[2]}
      const mark = /^==([^=\n]+)==/.exec(text)
      if (mark) return {type:'highlight',raw:mark[0],text:mark[1]}
    },
  },{
    name: 'inlineMath',
    level: 'inline',
    start: text => text.indexOf('$'),
    tokenizer(text) {
      const match = /^\$((?:\\.|[^$\\\n])+?)\$/.exec(text)
      if (match) return { type: 'inlineMath', raw: match[0], text: match[1] }
    },
  }],
})

function Formula({ text, display = false }: { text: string; display?: boolean }) {
  try {
    return <span className={display ? 'sd-formula' : undefined}
      dangerouslySetInnerHTML={{ __html: renderMath(text, display) }} />
  } catch {
    return <code className="sd-invalid" title="请检查公式">{text}</code>
  }
}

// Only emit known React elements. Raw HTML and untrusted resource URLs stay inert.
function nodes(tokens: Token[] = []): ReactNode {
  return tokens.map((token, i) => <Fragment key={i}>{node(token)}</Fragment>)
}
function node(t: Token): ReactNode {
  switch (t.type) {
    case 'space': return null
    case 'heading': return <h3>{nodes(t.tokens)}</h3>
    case 'paragraph': return <p>{nodes(t.tokens)}</p>
    case 'list': {
      const Tag = t.ordered ? 'ol' : 'ul'
      return <Tag start={t.ordered ? Number(t.start) : undefined}>
        {t.items.map((item: Tokens.ListItem, i: number) => <li key={i}>
          {item.task ? item.checked ? '☑ ' : '☐ ' : ''}{nodes(item.tokens)}
        </li>)}
      </Tag>
    }
    case 'blockquote': return <blockquote><KeyRound size={24}/><div>{nodes(t.tokens)}</div></blockquote>
    case 'code': return <CodeBlock text={t.text} language={t.lang || 'text'}/>
    case 'codespan': return <code>{t.text}</code>
    case 'icon': return icons.includes(t.text) ? <i className={'sd-inline-icon fas fa-'+t.text} aria-label={t.text}/> : t.raw
    case 'badge': return <span className="sd-badge">{t.text}</span>
    case 'highlight': return <mark>{t.text}</mark>
    case 'inlineMath': return <Formula text={t.text} />
    case 'link': return <MarkdownLink href={t.href}>{nodes(t.tokens)}</MarkdownLink>
    case 'image': return <InlineImage href={t.href} alt={t.text}/>
    case 'strong': return <strong>{nodes(t.tokens)}</strong>
    case 'em': return <em>{nodes(t.tokens)}</em>
    case 'del': return <s>{nodes(t.tokens)}</s>
    case 'hr': return <hr />
    case 'br': return <br />
    case 'escape': return t.text
    case 'text': return t.tokens ? nodes(t.tokens) : t.text
    case 'table': {
      const marks=t.header.map((cell:Tokens.TableCell,i:number)=>ranks(cell.text,t.rows.map((row:Tokens.TableCell[])=>row[i].text)))
      const cells = (row: Tokens.TableCell[],r=-1) => row.map((cell, i) => {
        const Tag = cell.header ? 'th' : 'td'
        return <Tag key={i} data-rank={marks[i][r] || undefined} style={{ textAlign: cell.align || 'left' }}>{nodes(cell.tokens)}</Tag>
      })
      return <table><thead><tr>{cells(t.header)}</tr></thead>
        <tbody>{t.rows.map((row: Tokens.TableCell[], i: number) => <tr key={i}>{cells(row,i)}</tr>)}</tbody>
      </table>
    }
    default: return t.raw
  }
}

const keywords = new Set('const let var function return if else for while import from class new def in and or not True False None async await try catch throw interface type extends export select where begin end'.split(' '))
function CodeBlock({text,language}:{text:string;language:string}) {
  const tokens = /(\/\/.*|#.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b|\b[a-zA-Z_]\w*\b)/g
  const highlight = /^(python|py|bash|javascript|js|typescript|ts|json|latex|sql)$/i.test(language)
  return <pre className="sd-snippet"><small>{language}</small>
    {text.split('\n').map((line,i)=><code key={i} data-line={i+1}>
      {highlight ? line.split(tokens).map((part,j)=>{
        if (j%2===0) return part
        const kind = /^(\/\/|#)/.test(part)?'comment':/^['"]/.test(part)?'string':/^\d/.test(part)?'number':keywords.has(part)?'keyword':''
        return <span key={j} data-token={kind}>{part}</span>
      }) : line}
    </code>)}
  </pre>
}

function Trend({ data }: { data: string }) {
  const [header, ...rows] = data.split('\n').map(line => line.split('|').map(s => s.trim()))
  const values = rows.map(row => Number(row[1]))
  if (header.length !== 2 || rows.length < 2 || rows.length > 10 ||
    rows.some(row => row.length !== 2 || !row[1]) || values.some(n => !Number.isFinite(n))) {
    return <pre className="sd-invalid">请填写 2 到 10 行数据，每行包含横轴标签、竖线和数值。</pre>
  }
  const min = Math.min(...values), max = Math.max(...values)
  const step = 10 ** Math.floor(Math.log10((max - min || 1) / 3))
  const interval = ([1,2,2.5,5,10].find(v => v*step >= (max-min || 1)/4) || 10) * step
  const bottom = Math.floor(min / interval) * interval
  const ticks = Math.max(2,Math.ceil((max-bottom)/interval))
  if (!Number.isFinite(ticks) || ticks > 10 || !Number.isFinite(interval*ticks)) {
    return <pre className="sd-invalid">数值范围过大，请先调整计量单位。</pre>
  }
  const x = (i: number) => 95 + i * 538 / (rows.length - 1)
  const y = (n: number) => 226 - (n - bottom) / (interval * ticks) * 184
  const points = values.map((n, i) => x(i) + ',' + y(n)).join(' ')
  return <figure className="sd-trend">
    <figcaption>{header[1]}</figcaption>
    <svg viewBox="0 0 690 277" role="img" aria-label={data}>
      {Array.from({length:ticks+1},(_,i) => {
        const n = bottom + i * interval
        return <g key={i}>
          <line x1="68" x2="663" y1={y(n)} y2={y(n)} stroke="#d3dbe6" />
          <text x="54" y={y(n) + 6} textAnchor="end">{Number(n.toPrecision(4))}</text>
        </g>
      })}
      <polyline points={points} stroke="var(--accent)" strokeWidth="3.5" fill="none" strokeLinejoin="round" />
      {values.map((value, i) => <g key={i} textAnchor="middle">
        <circle cx={x(i)} cy={y(value)} r="5" stroke="white" strokeWidth="2" fill="var(--accent)" />
        <text className="sd-value" x={x(i)} y={y(value) - 14}>{value}</text>
        <text x={x(i)} y="257">{rows[i][0]}</text>
      </g>)}
    </svg>
    <div>{header[0]}</div>
  </figure>
}
function render(value: string) {
  const raw = value.replace(/\r\n/g, '\n').trim()
  if (raw.startsWith('$$') && raw.endsWith('$$') || raw.startsWith('\\[') && raw.endsWith('\\]')) {
    return <Formula text={raw.slice(2, -2)} display />
  }
  if (figureFields(raw)) return <Figure raw={raw}/>
  const group = directive(raw)
  if (group) return <Group {...group}/>
  if (raw.startsWith(':::')) return <pre className="sd-raw">{raw}</pre>
  return nodes(markdown.lexer(raw))
}
export function Content({ value }: { value: string }) {
  return useMemo(() => {
    try { return render(value) } catch { return <pre className="sd-raw">{value}</pre> }
  }, [value])
}

function Group({kind,parts,ratio,grid}:NonNullable<ReturnType<typeof directive>>) {
  const md = (i:number) => nodes(markdown.lexer(parts[i].trim()))
  switch (kind) {
    case 'text': return <div className="sd-prose">{md(0)}</div>
    case 'card': {
      const accent=accentValue(parts[2])
      return <div className="sd-card" style={{borderLeftColor:accent,backgroundColor:accent+'0d'}}>
        {parts[0] && <h3 style={{color:accent}}>{icons.includes(parts[3]) && <i aria-hidden="true" className={'fas fa-'+parts[3]}/>}{parts[0]}</h3>}
        {md(1)}
      </div>
    }
    case 'icons': return <div className="sd-icon-list">{parts[0].split('\n').map((line,n)=>{
      const [kind,...rest] = line.split('|')
      const item=semanticItems.find(i=>i.key===kind.trim())
      return <div key={n}>
        {item && <i className={'fas fa-'+item.icon} aria-label={item.label} style={{color:accentValue(item.color)}}/>}
        <div>{nodes(markdown.lexer((item?rest.join('|'):line).trim()))}</div>
      </div>
    })}</div>
    case 'gallery': {
      return <div className={'sd-gallery sd-gallery-'+parts.length} data-grid={grid?'true':undefined}
        data-frame={grid?.frame} data-ratio={grid?.ratio} style={{gap:grid?.gap}}>
        {parts.map((s,i)=><Figure key={i} raw={s} letter={grid?.numbered?String.fromCharCode(97+i):undefined}/>)}
        {grid?.caption && <div className="sd-grid-caption">{grid.caption}</div>}
      </div>
    }
    case 'toc': return <Contents title={parts[0]}/>
    case 'cover': return <div className="sd-subtitle">{md(0)}</div>
    case 'trend': return <Trend data={parts[0]}/>
    case 'plot':
    case 'experiment': return <div className="sd-analysis">
      <div>{kind === 'plot' ? <Trend data={parts[0]}/> : md(0)}</div>
      <div className="sd-explain">{md(1)}</div>
    </div>
    case 'figure-left':
    case 'figure-right': return <div className={'sd-analysis sd-' + kind}>
      <Figure raw={parts[0]}/><div className="sd-explain">{md(1)}</div>
    </div>
    case 'pair': return <div className="sd-pair"><Figure raw={parts[0]}/><Figure raw={parts[1]}/></div>
    case 'columns':
    case 'summary': return <div className={'sd-cols sd-' + kind} style={kind==='columns' ?
      {gridTemplateColumns:'minmax(0,'+ratio+'fr) minmax(0,'+(100-ratio)+'fr)'} : undefined}>
      {parts.map((_,i) => <div key={i}>{md(i)}</div>)}
    </div>
    case 'definition': return <div className="sd-definition"><strong>{md(0)}</strong><div>{md(1)}</div></div>
    case 'reference': return <div className="sd-reference"><BookOpen size={30}/><div>
      <h3>{md(0)}</h3><div>{md(1)}</div><div>{md(2)}</div></div></div>
    case 'research': return <div className="sd-research">
      <div><TriangleAlert/><div>{md(0)}</div></div>
      <div><Lightbulb/><div>{md(1)}</div></div>
      <blockquote><KeyRound size={24}/><div>{md(2)}</div></blockquote>
    </div>
    case 'derivation': return <div className="sd-derivation">
      <Formula text={parts[0]} display/><div>{md(1)}</div></div>
    case 'workflow': {
      const steps = parts[0].split('\n').filter(line => line.trim())
      if (steps.length < 2 || steps.length > 5) return <span className="sd-invalid">请填写 2 到 5 个步骤。</span>
      return <div className="sd-flow">{steps.map((line,i) => {
        const [name, ...details] = line.split('|')
        return <Fragment key={i}>{i>0 && <ArrowRight/>}<div><span>0{i+1}</span>
          <h3>{name.trim()}</h3>{nodes(markdown.lexer(details.join('|').trim()))}</div>
        </Fragment>
      })}</div>
    }
  }
}
