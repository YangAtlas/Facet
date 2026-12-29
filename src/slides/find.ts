import {parseDeck,slice,type Deck,type Span} from './markdown'
import {scaledBlock} from './scale'
import {references} from './assets'
import {directive} from './catalog'

// Keep line endings in place and always count the original source offsets.
// Match multi-line constructs before splitting a block into individual lines.
const skip=new RegExp([
  /<!--[\s\S]*?-->/,
  /^ {0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[\x60~]*[ \t]*$/,
  /(?<ticks>\x60+)[^\n]*?\k<ticks>(?!\x60)/,
  /\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\$(?:\\.|[^\\$\n])+\$/,
  /^[ \t]*:::[^\r\n]*|^\+\+\+[ \t]*$/,
  /\]\((?:\\.|[^\\()\n]|\([^)\n]*\))*\)|(?:https?:\/\/|mailto:)[^\s)]+/,
  /:icon\[[^\]\n]*\]|^ *\|[ |:\-]+\| *$|\||[\r\n]+/,
].map(r=>r.source).join('|'),'gm')

export type Hit=Span & {page:number;block?:number;label:string;before:string;match:string;after:string}

// Work in the original UTF-16 offsets. Never rewrite file metadata, image
// destinations, speaker notes, review records or component parameters.
export function findText(deck:Deck,query:string,exact:boolean,onlyPage?:number) {
  const hits:Hit[]=[]
  if (!query || deck.issue) return hits
  const pattern=new RegExp(query.replace(/[.*+?^$()|[\]\\]/g,'\\$&'),exact?'gu':'giu')
  const {source}=deck
  function scan(start:number,end:number,page:number,label:string,block?:number) {
    const text=source.slice(start,end)
    for (const match of text.matchAll(pattern)) {
      const i=match.index, stop=i+match[0].length
      hits.push({page,block,label,start:start+i,end:start+stop,match:match[0],
        before:text.slice(Math.max(0,i-36),i),after:text.slice(stop,stop+44)})
      if(hits.length>20000) return
    }
  }
  deck.pages.forEach((p,page)=>{
    if(onlyPage!==undefined && onlyPage!==page || hits.length>20000) return
    if(p.chapter) scan(p.chapter.start,p.chapter.end,page,'章节')
    if(p.title) scan(p.title.start,p.title.end,page,'页标题')
    p.blocks.forEach((b,block)=>{
      if(hits.length>20000) return
      const raw=scaledBlock(slice(source,b)).body
      const info=directive(raw.replace(/\r\n/g,'\n'))
      if(raw.trimStart().startsWith(':::') && !info) return
      let cursor=0,part=0
      const add=(end:number)=>{
        if (end<=cursor || info?.kind==='card' && part>=2 || info?.kind==='derivation' && part===0) return
        scan(b.start+cursor,b.start+end,page,'组件 '+(block+1),block)
      }
      for(const m of raw.matchAll(skip)) {
        add(m.index)
        if(m[0].trim()==='+++') part++
        cursor=m.index+m[0].length
        if (hits.length>20000) return
      }
      add(raw.length)
    })
  })
  return hits
}

export function replaceText(deck:Deck,hits:Hit[],replacement:string) {
  if(!hits.length || deck.issue) throw new Error('请选择查找结果。')
  if(hits.length>20000) throw new Error('匹配超过两万处，请缩小查找范围。')
  if(/[\r\n\0]/.test(replacement)) throw new Error('替换内容只能为一行。')
  if(deck.source.length+hits.length*replacement.length>8*1024*1024) throw new Error('替换后文稿过大，请分批操作。')
  let cursor=0
  const parts:string[]=[]
  for (const hit of hits) {
    if (cursor>hit.start || slice(deck.source,hit)!==hit.match) throw new Error('文稿已变化，请重新查找。')
    parts.push(deck.source.slice(cursor,hit.start),replacement)
    cursor=hit.end
  }
  const source=parts.join('')+deck.source.slice(cursor)
  const next=parseDeck(source)
  const shape=(d:Deck)=>d.pages.map(p=>[!!p.title,!!p.chapter,p.options,p.blocks.map(b=>{
    const raw=scaledBlock(slice(d.source,b)).body.replace(/\r\n/g,'\n')
    const kind=directive(raw)?.kind || (raw.startsWith(':::')?'unknown':'')
    return [kind,(raw.match(/\|/g)||[]).length]
  })])
  if (new TextEncoder().encode(source).length>4*1024*1024) throw new Error('替换后文稿超过 4 MB。')
  if(next.issue || next.headerEnd!==deck.headerEnd || JSON.stringify(shape(next))!==JSON.stringify(shape(deck)) ||
    JSON.stringify([...references(deck)])!==JSON.stringify([...references(next)]))
    throw new Error('替换会改变页面、组件或图片引用，请修改替换内容。')
  return {source,index:hits[0].page}
}
