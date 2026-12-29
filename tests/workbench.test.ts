import {describe,expect,it} from 'vitest'
import {parseDeck,setSlideOptions,slice} from '../src/slides/markdown'
import {findText,replaceText} from '../src/slides/find'
import {figureFields,figureLink,frameComment,cropComment} from '../src/slides/assets'
import {pageFlow,removeBlock,styleBlock,swapBlocks} from '../src/slides/flow'
import {capture,pasteClip} from '../src/slides/reuse'
import {materials} from '../src/slides/materials'
import {editableMath,texText} from '../src/slides/beamer'
import {group} from '../src/slides/catalog'
import {reviewsOf} from '../src/slides/Reviews'

const review={id:'c1',text:'AUC --> \n\n---\u2028下一段',target:'a',author:'评阅人',created:1700000000000}
const ref={id:'auc',title:'AUC',short:'AUC',by:'示例'}
describe('literal search',()=>{
  it('preserves BOM, CRLF and private and structural fields',()=>{
    const source=['\uFEFF---','title: AUC','---','# AUC','## AUC',
      '🙂 AUC $AUC$ [AUC](https://example.org/AUC) \x60AUC\x60 \x60\x60x\x60AUC\x60\x60','',
      '![AUC](AUC.png "AUC")','<!-- facet-layout: anchor=a -->','',
      '~~~ts','AUC','~~~~','','$$','AUC','$$','',
      '| 指标 | 数值 |','| --- | ---: |','| AUC | 0.9 |','---','## auc'].join('\r\n')
    const deck=parseDeck(setSlideOptions(parseDeck(source),[0],{notes:'AUC',comments:[review],citations:[ref]}))
    const hits=findText(deck,'AUC',false)
    expect(hits.map(x=>x.match)).toEqual([...Array(6).fill('AUC'),'auc'])
    expect(findText(deck,'AUC',true)).toHaveLength(6)
    expect(findText(deck,'AUC',false,1)).toHaveLength(1)
    const out=replaceText(deck,hits,'PR-AUC').source
    expect(out.replaceAll('PR-AUC','AUC')).toEqual(deck.source.replace('## auc','## AUC'))
    expect(out).toContain('![PR-AUC](AUC.png "AUC")')
    expect(out).toContain('🙂 PR-AUC $AUC$ [PR-AUC](https://example.org/AUC)')
    expect(out).toContain('| PR-AUC | 0.9 |')
    expect(parseDeck(out).pages[0].options).toEqual(deck.pages[0].options)
  })
  it('treats punctuation and replacement text literally and skips component configuration',()=>{
    const raw=group('card','C++','C++','blue','flask')+'\n\n'+group('derivation','C++','C++')
    const deck=parseDeck(raw)
    expect(findText(deck,'blue',false)).toHaveLength(0)
    expect(findText(deck,'card',false)).toHaveLength(0)
    const hits=findText(deck,'C++',true)
    expect(hits).toHaveLength(3)
    expect(replaceText(deck,hits,'$&').source).toContain(group('derivation','C++','$&'))
  })
  it('rejects page breaks, deleted blocks, broken tables and obsolete matches',()=>{
    const deck=parseDeck('## 标题\n\n指标')
    const hits=findText(deck,'指标',false)
    for(const value of ['---','','a\nb','$$']) expect(()=>replaceText(deck,hits,value)).toThrow()
    expect(()=>replaceText(parseDeck('## 标题\n\n变量'),hits,'A')).toThrow()
    const table=parseDeck('| 指标 | 数值 |\n| --- | --- |\n| a | 1 |')
    expect(findText(table,'|',false)).toHaveLength(0)
    expect(()=>replaceText(table,findText(table,'指标',false),'指标 | 维度')).toThrow()
  })
})
describe('comments and reusable materials',()=>{
  it('keeps anchors when moved, omits private records on external copy and leaves deleted targets unresolved',()=>{
    const d=parseDeck('## 结果\n\n第一段\n\n第二段')
    const styled=parseDeck(styleBlock(d,d.pages[0],0,{anchor:'a',free:{x:20,y:30,w:300}}))
    const deck=parseDeck(setSlideOptions(styled,[0],{comments:[review],notes:'备注'}))
    const moved=parseDeck(swapBlocks(deck,deck.pages[0],0,1))
    expect(reviewsOf(moved)).toEqual([{page:0,block:1,review}])
    expect(capture(moved,0,{}).text).not.toMatch(/AUC|备注/)
    const copy=capture(moved,0,{},1)
    expect(copy.text).not.toContain('anchor=')
    const pasted=parseDeck(pasteClip(moved,0,{},copy).source)
    expect(pageFlow(pasted,pasted.pages[0]).blocks.filter(b=>b.anchor)).toHaveLength(1)
    const lost=parseDeck(removeBlock(moved,moved.pages[0],1))
    expect(reviewsOf(lost)[0].block).toBe(-1)
  })
  it('extracts subfigures with layout, tables, math and citations, ignoring fenced examples and notes',()=>{
    const frame={w:1600,h:900},crop={x:20,y:0,w:8000,h:7000}
    const pic=figureLink('plots/a.png','实验 A')+frameComment(frame)+cropComment(crop)
    const input=[group('pair',pic,figureLink('plots/b.png','实验 B')),
      group('experiment','| 指标 | 值 |\n| --- | --- |\n| 误差 | 2 |','公式 $x_{i}^2+\\alpha$'),
      '~~~\n$ignore$\n~~~','---','## 附录',group('derivation','x=2','解释')].join('\n\n')
    const deck=parseDeck(setSlideOptions(parseDeck(input),[0],{citations:[ref],notes:'$private$'}))
    const items=materials(deck)
    expect(items.map(x=>x.kind)).toEqual(['图片','图片','表格','公式','文献','公式'])
    expect(figureFields(items[0].raw)).toMatchObject({frame,crop,caption:'实验 A'})
    expect(items[3].name).toBe('x_{i}^2+\\alpha')
    expect(items.at(-1)).toMatchObject({name:'x=2',page:1})
    expect(slice(deck.source,deck.pages[0])).toContain(pic)
  })
})
describe('Beamer source',()=>{
  it('escapes literal TeX characters in titles and captions',()=>{
    expect(texText('5% & #1_{} $')).toBe('5\\% \\& \\#1\\_\\{\\} \\$')
    expect(texText('\\end{frame}')).toBe('\\textbackslash{}end\\{frame\\}')
  })
  it('only exports known, balanced formula commands as editable source',()=>{
    expect(editableMath('\\frac{a_1}{\\sqrt{b}}\\times 100\\%')).toBe(true)
    for(const s of ['\\input{notes}','\\end{frame}','a^^b','x{','\\frac}{','a%','a&b','\\eq','\\def\\x{}'])
      expect(editableMath(s)).toBe(false)
  })
})
