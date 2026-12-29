import {readImages} from '../../electron/slide-assets.cjs'
import {renderMath} from '../core/math'
import {references,figureFields} from '../slides/assets'
import {directive} from '../slides/directives'
import {markdown} from '../slides/inline'
import {slice,type Deck} from '../slides/markdown'
import {scaledBlock} from '../slides/scale'

type Finding={page:number;block?:number;message:string}
export async function check(file:string,deck:Deck) {
  const refs=references(deck)
  const images=await readImages(file,[...refs.keys()])
  const errors:Finding[]=[],warnings:Finding[]=[]
  for(const [key,ids] of refs){
    if(!Object.hasOwn(images,key)) for(const page of new Set(ids)) errors.push({page,message:'图片缺失、路径无效、格式不符或超出大小限制，'+key})
  }
  const sections=new Set(deck.pages.map(p=>p.section).filter(Boolean))
  deck.pages.forEach((p,i)=>{
    const page=i+1
    if(!p.title?.value.trim()) warnings.push({page,message:'缺少页标题。'})
    p.blocks.forEach((span,j)=>{
      const at={page,block:j+1}
      const raw=scaledBlock(slice(deck.source,span)).body.replace(/\r\n/g,'\n').trim()
      function math(value:string,display=false) {
        try {renderMath(value,display)}
        catch(e){errors.push({...at,message:'公式错误，'+(e as Error).message})}
      }
      function prose(value:string) {
        markdown.walkTokens(markdown.lexer(value),token=>{
          if(token.type==='inlineMath') math(token.text)
          if(token.type==='link' && token.href.startsWith('#')){
            let dest=''
            try {dest=decodeURIComponent(token.href.slice(1))}catch{ /* Invalid escape. */ }
            const match=/^slide-(\d+)$/.exec(dest)
            if(match?!deck.pages[Number(match[1])-1]:!sections.has(dest))
              warnings.push({...at,message:'页内链接没有目标，'+token.href})
          }
        })
      }
      if(figureFields(raw)) return
      if(raw.startsWith('$$')&&raw.endsWith('$$') || raw.startsWith('\\[')&&raw.endsWith('\\]')){
        math(raw.slice(2,-2),true)
        return
      }
      const group=directive(raw)
      if(group) {
        group.parts.forEach((part,n)=>{
          if(group.kind==='derivation'&&n===0) math(part,true)
          else if(['pair','gallery'].includes(group.kind)||group.kind.startsWith('figure-')&&n===0){
            if(!figureFields(part.trim())) errors.push({...at,message:'第 '+(n+1)+' 个图片位置尚未填写或格式无效。'})
          } else if(!(group.kind==='card'&&n!==1)) prose(part)
        })
      } else if(raw.startsWith(':::')) warnings.push({...at,message:'无法识别组件或字段数不符，将按源码显示。'})
      else prose(raw)
    })
  })
  return {images,errors,warnings}
}
