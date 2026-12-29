import {markdown as lexer} from './inline'
import {figureFields,figureLink,imageKey} from './assets'
import {directive} from './catalog'
import {pageFlow} from './flow'
import type {Deck,Citation} from './markdown'

export const types=['图片','公式','表格','文献'] as const
type Kind=typeof types[number]
export type Material={kind:Kind;name:string;raw:string;path?:string;ref?:Citation;page:number}

// Derive the index from the same Markdown that the user edits. Source
// documents own their images until an item is explicitly inserted.
export function materials(deck:Deck) {
  const items:Material[]=[]
  if (deck.issue) return items
  deck.pages.forEach((p,page)=>{
    function formula(text:string) {
      const name=text.trim()
      if(name) items.push({kind:'公式',page,name,raw:'$$\n'+name+'\n$$'})
    }
    function read(raw:string) {
      const figure=figureFields(raw)
      if(figure) {
        items.push({kind:'图片',page,name:figure.caption || figure.key.split('/').pop()!,path:figure.key,raw})
        return
      }
      if((raw.startsWith('$$') && raw.endsWith('$$')) || (raw.startsWith('\\[') && raw.endsWith('\\]'))) {
        formula(raw.slice(2,-2))
        return
      }
      const info=directive(raw)
      if(info) {
        if(info.kind==='derivation') {formula(info.parts[0]); read(info.parts[1]);return}
        if(info.kind==='toc' || info.kind==='trend') return
        for(const part of info.parts.slice(0,info.kind==='card'?2:undefined)) if(part.trim()) read(part.trim())
        return
      }
      if(raw.startsWith(':::')) return
      try {
        lexer.walkTokens(lexer.lexer(raw),t=>{
          if(t.type==='image') {
            const path=imageKey(t.href)
            if(path) items.push({kind:'图片',page,path,name:t.text || path.split('/').pop()!,raw:figureLink(path,t.text,t.title||'')})
          }
          if(t.type==='table') items.push({kind:'表格',page,name:t.header.map((c:{text:string})=>c.text).join(' · '),raw:t.raw.trim()})
          if(t.type==='inlineMath') formula(t.text)
        })
      } catch { /* Ignore unsupported Markdown in the index only. */ }
    }
    for(const block of pageFlow(deck,p).blocks) read(block.body.replace(/\r\n/g,'\n').trim())
    for(const ref of p.options?.citations||[]) items.push({kind:'文献',page,name:ref.title,raw:ref.by,ref})
  })
  return items
}
