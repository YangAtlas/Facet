import {composePages,slice,type Deck,type Citation} from './markdown'

export function parseBibliography(source:string) {
  const found:Citation[]=[]
  const entry=/@([a-z]+)\s*[{(]\s*([^,\s{}]+)\s*,/gi
  let match:RegExpExecArray|null
  while ((match=entry.exec(source))) {
    if (/^(?:comment|string|preamble)$/i.test(match[1])) continue
    const fields:Record<string,string>=Object.create(null)
    let cursor=entry.lastIndex
    const field=/[\s,]*([\w-]+)\s*=\s*/y
    while (cursor<source.length) {
      field.lastIndex=cursor
      const key=field.exec(source)
      if (!key) break
      cursor=field.lastIndex
      const open=source[cursor]
      let v=''
      if (open==='{' || open==='"') {
        let depth=0
        cursor++
        for (;cursor<source.length;cursor++) {
          const ch=source[cursor]
          if (ch==='\\') {v+=source[++cursor]||'';continue}
          if (!depth && ch===(open==='{'?'}':'"')) break
          if (ch==='{') depth++
          else if (ch==='}' && depth) depth--
          else v+=ch
        }
        cursor++
      } else {
        const bare=/^[^,\s})]+/.exec(source.slice(cursor))?.[0] || ''
        cursor+=bare.length
        v=bare
      }
      fields[key[1].toLowerCase()]=v.trim().replace(/\s+/g,' ')
    }
    entry.lastIndex=cursor
    if (!fields.title || !/^[\s,]*[})]/.test(source.slice(cursor))) continue
    const author=fields.author||fields.editor||''
    const lead=author.split(/\s+and\s+/i)[0]
    const short=(lead.includes(',')?lead.split(',')[0]:lead.split(' ').at(-1))||match[2]
    const venue=fields.journal||fields.booktitle||fields.publisher||''
    const year=fields.year||fields.date?.slice(0,4)||''
    found.push({id:match[2],title:fields.title,by:[author,venue,year,fields.doi].filter(Boolean).join(' · '),
      short:[short+(/\s+and\s+/i.test(author)?' et al.':''),year].filter(Boolean).join(', ')})
  }
  if (!found.length) throw new Error('未找到带标题的完整 BibTeX 条目。请检查作者、标题和括号。')
  return found
}

export function uniqueCitations(refs:Citation[]) {
  return [...new Map(refs.map(c=>[c.id+'\n'+c.title,c])).values()]
}

export function bibliography(deck:Deck) {
  const refs=uniqueCitations(deck.pages.flatMap(p=>p.options?.citations || []))
  const list=deck.pages.map(p=>slice(deck.source,p))
  const literal=(s:string)=>s.replace(/\s+/g,' ').replace(/[\\*_~<>$!#[\]|\x60]/g,'\\$&')
  for(let i=0;i<refs.length;i+=3) {
    const text=refs.slice(i,i+3).map((ref,j)=>'**['+(i+j+1)+'] '+literal(ref.title)+'**  '+deck.eol+literal(ref.by))
    list.push(['# 参考文献','## 参考文献'+(refs.length>3?' · '+(1+i/3):''),'',text.join(deck.eol+deck.eol),''].join(deck.eol))
  }
  return composePages(deck,list,refs.length?deck.pages.length:deck.pages.length-1)
}
