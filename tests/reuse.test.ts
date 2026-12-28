import { describe, expect, it } from 'vitest'
import { parseDeck, slice, type Deck } from '../src/slides/markdown'
import { capture, copyPages, pageReferences, pasteClip } from '../src/slides/reuse'
import { group } from '../src/slides/catalog'

const doc=(body:string,topic='定位')=>parseDeck('---\ntitle: 标题\ntopic: '+topic+'\n---\n'+body)
const picture='data:image/png;base64,YQ=='
const alt='data:image/png;base64,Yg=='
const path='assets/curve.png'

describe('reuse pages within one topic',()=>{
  const source=doc('# 测点实验\n## 未选页\n\n![未选](assets/not-copied.png)\n\n---\n## 已选页\n\n'+
    group('gallery','![曲线](assets/curve.png "来源 A")\n<!-- width:65 -->','![副本](assets/alias.png)')+
    '\n<!-- facet-layout: width=64 -->\n\n正文 assets/curve.png 和 \x60![曲线](assets/curve.png)\x60 以及 ![曲线](assets/curve.png)\n\n---\n## 后续')
  const images={[path]:picture,'assets/alias.png':picture}
  const selection=[{deck:source,index:1,images}]
  it('inserts in selection order, preserves following chapter, destination header, and only brings used images',()=>{
    const target=parseDeck('\uFEFF---\r\ntopic: 定位\r\ntitle: 现有汇报\r\ncustom: yes\r\n---\r\n# 引言\r\n## 开始\r\n---\r\n## 继续')
    const result=copyPages(target,0,{[path]:alt},[...selection,{deck:source,index:2,images}])
    expect(result.index).toBe(1)
    expect(result.source.startsWith(target.source.slice(0,target.pages[0].end))).toBe(true)
    expect(result.source).not.toMatch(/(?<!\r)\n/)
    const deck=parseDeck(result.source)
    expect(deck.title).toBe('现有汇报')
    expect(deck.pages.map(p=>p.section)).toEqual(['引言','测点实验','测点实验','引言'])
    expect(deck.pages.map(p=>p.title?.value)).toEqual(['开始','已选页','后续','继续'])
    expect(result.added).toEqual({'assets/curve-2.png':picture})
    expect(pageReferences(deck,deck.pages[1])).toEqual(['assets/curve-2.png'])
    expect(result.source).toContain('![曲线](assets/curve-2.png "来源 A")')
    expect(result.source).toContain('<!-- facet-layout: width=64 -->')
    expect(result.source).toContain('正文 assets/curve.png 和 \x60![曲线](assets/curve.png)\x60 以及 ![曲线](assets/curve-2.png)')
    expect(source.source).not.toContain('curve-2')
  })
  it('reuses content, reserves unresolved paths, keeps encoded relative URLs and strips source metadata',()=>{
    const target=doc('## 首页\n\n![未解析](assets/curve.png)')
    const result=copyPages(target,0,{'assets/自绘 01.png':picture},selection)
    expect(result.added).toEqual({})
    expect(result.source).toContain('![未解析](assets/curve.png)')
    expect(result.source).toContain('assets/%E8%87%AA%E7%BB%98%2001.png')
    const deck=parseDeck(result.source)
    expect(pageReferences(deck,deck.pages[1])).toEqual(['assets/自绘 01.png'])
    const added=copyPages(target,0,{},selection)
    expect(Object.keys(added.added)).toEqual(['assets/curve-2.png'])
    expect(result.source.match(/topic:/g)).toHaveLength(1)
  })
  it('blocks other topics, unassigned documents, invalid selections and any missing asset atomically',()=>{
    const strict=(target:Deck)=>copyPages(target,0,{},selection)
    expect(()=>strict(doc('## 另一个','其它'))).toThrow('同一课题')
    expect(()=>strict(doc('## 空',''))).toThrow('同一课题')
    expect(()=>copyPages(doc('## 首页'),0,{},[...selection,{deck:source,index:0,images}])).toThrow('not-copied')
    expect(()=>copyPages(doc('## 首页'),0,{},[{deck:source,index:2,images},{deck:source,index:3,images}])).toThrow('无法解析')
    const original=doc('## 未分章\n---\n## 下一页')
    const result=parseDeck(strict(original).source)
    expect(result.pages[2].section).toBe('')
    expect(slice(original.source,original.pages[1])).toBe('## 下一页')
  })
})

describe('explicit clipboard operations',()=>{
  it('copies only the selected component and appends below the selected pair, with no inherited split',()=>{
    const source=doc('## 图\n\n![其他](assets/absent.png)\n\n![实验](assets/curve.png)\n<!-- facet-scale:80 -->\n<!-- facet-layout: align=right width=75 height=110 split=40 -->')
    const clip=capture(source,0,{[path]:picture,'unused.png':alt},1)
    expect(clip.images).toEqual({[path]:picture})
    const target=parseDeck('## 测试\r\n\r\n左\r\n\r\n右\r\n<!-- facet-layout: split=60 -->\r\n\r\n结论')
    const result=pasteClip(target,0,{[path]:alt},clip,0)
    const checked=parseDeck(result.source)
    expect(checked.pages[0].blocks.map(b=>slice(result.source,b))).toEqual([
      '左','右\r\n<!-- facet-layout: split=60 -->',
      '![实验](assets/curve-2.png)\r\n<!-- facet-scale:80 -->\r\n<!-- facet-layout: align=right width=75 height=110 -->','结论',
    ])
    expect(result.added).toEqual({'assets/curve-2.png':picture})
    expect(result.editing).toEqual(checked.pages[0].blocks[2])
    expect(()=>capture(source,0,{[path]:picture})).toThrow('absent')
  })
  it('uses the destination metadata and restores its next chapter, even between different topics',()=>{
    const source=doc('# 结果\n## 第一页\n---\n## 第二页\n\n![实验](assets/curve.png)','旧课题')
    const target=doc('# 引言\n## 背景\n---\n## 动机','新课题')
    const clip=capture(source,1,{[path]:picture})
    const result=pasteClip(target,0,{'existing.png':picture},clip)
    const checked=parseDeck(result.source)
    expect(checked.meta).toEqual(target.meta)
    expect(checked.pages.map(p=>p.section)).toEqual(['引言','结果','引言'])
    expect(result.source).toContain('![实验](existing.png)')
    expect(result.added).toEqual({})
    expect(()=>pasteClip(parseDeck('$$\n'),0,{},clip)).toThrow()
  })
})
