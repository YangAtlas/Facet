import { describe, expect, it } from 'vitest'
import JSZip from 'jszip'
import { components, layouts, cards, componentSections, findComponents } from '../src/slides/catalog'
import { categories, templates } from '../src/slides/templates'
import { parseDeck, setName, slice, pageAction } from '../src/slides/markdown'
import { scaledBlock, withScale, formatBlock } from '../src/slides/scale'
import { collection, describe as summary, readLabels } from '../src/slides/library'
import { pageFlow, addBeside, styleBlock, removeBlock, swapBlocks } from '../src/slides/flow'
import { references } from '../src/slides/assets'

describe('report templates and portable sizes',()=>{
  it('preserves six editable outlines under three purposes and includes a linked cover',()=>{
    expect(categories.map(c=>templates.filter(t=>t.category===c).length)).toEqual([1,2,3])
    for (const template of templates) {
      const deck = parseDeck(template.source)
      expect(deck.meta.category).toBe(template.category)
      expect(deck.pages).toHaveLength(template.count)
      expect(slice(deck.source,deck.pages[0].blocks[0])).toContain('::: cover')
      const next = parseDeck(setName(deck,'主标题'))
      expect(next.pages[0].title?.value).toBe('主标题')
      expect(next.pages[1].title?.value).toBe(deck.pages[1].title?.value)
      const custom = parseDeck(next.source.replace('## 主标题','## 自定义封面'))
      expect(setName(custom,'另一名称')).toContain('## 自定义封面')
    }
  })
  it('resizes every built-in block without altering the original body or the next slide',()=>{
    for (const content of [...[...components,...cards].map(c=>c.value),...layouts.map(l=>l.body),'![图片](assets/a.png)\n<!-- width:65 -->']) {
      const body = content.replace(/\n/g,'\r\n')
      const resized = withScale(body,73,'\r\n')
      const deck = parseDeck('## 题目\r\n\r\n'+resized+'\r\n\r\n---\r\n## 下一页')
      expect(deck.pages).toHaveLength(2)
      expect(deck.pages[0].blocks).toHaveLength(1)
      const recovered = scaledBlock(slice(deck.source,deck.pages[0].blocks[0]))
      expect(recovered).toEqual({body,percent:73})
      expect(withScale(recovered.body,100,'\r\n')).toBe(body)
      const copy = parseDeck(pageAction(deck,0,'copy').source)
      expect(slice(copy.source,copy.pages[1].blocks[0])).toBe(resized)
      if (content.startsWith('![')) expect(references(copy).get('assets/a.png')).toEqual([1,2])
    }
  })
  it('keeps same-name documents and resources in separate folders, excluding trash and unused pictures',async()=>{
    const source='---\ntitle: 同名/文稿\ncategory: 课题讨论\n---\n## 研究结果\n\n![图](assets/plot.png)'
    const rows=['a','b','c'].map(id=>summary({id,source,updated:1000,trashed:id==='c'}))
    const bytes = await collection(rows,readLabels(),async id=>({
      'assets/plot.png':'data:image/png;base64,'+Buffer.from(id).toString('base64'),
      'assets/unused.png':'data:image/png;base64,QQ=='
    }))
    const zip=await JSZip.loadAsync(bytes)
    expect(zip.file(/slides\.md$/)).toHaveLength(2)
    const files=zip.file(/\.png$/)
    expect(await Promise.all(files.map(f=>f.async('string')))).toEqual(['a','b'])
    const text=await zip.file('汇报目录.md')!.async('string')
    expect(text).toContain('2 份文稿 · 2 页')
    expect(text).toContain('研究结果')
  })
})

describe('independent slide blocks',()=>{
  it('round-trips CRLF, layout and zoom on every type, including a paired figure',()=>{
    const style={width:62,height:156,percent:85,align:'right' as const,split:56}
    for (const raw of [...components,...cards,{value:'![图](assets/plot.png)\n<!-- width:85 -->'}]) {
      const body=raw.value.replace(/\n/g,'\r\n')
      const text=formatBlock(body,style,'\r\n')
      expect(scaledBlock(text)).toEqual({body,...style})
      const start=parseDeck('\uFEFF## 结果\r\n\r\n基线\r\n\r\n---\r\n## 下一页')
      const deck=parseDeck(addBeside(start,start.pages[0],0,body))
      const edited=parseDeck(styleBlock(deck,deck.pages[0],1,style))
      expect(edited.pages).toHaveLength(2)
      expect(edited.pages[0].blocks).toHaveLength(2)
      expect(slice(edited.source,edited.pages[0].blocks[1])).toBe(text)
      expect(edited.source).toMatch(/\r\n---\r\n## 下一页$/)
      expect(edited.source).not.toMatch(/(?<!\r)\n/)
      if (body.includes('plot.png')) expect(references(edited).get('assets/plot.png')).toEqual([1])
    }
  })
  it('preserves unknown extensions, separate rows and their proportions across swaps and deletion',()=>{
    const source='甲\n\n乙\n\n丙\n<!-- facet-layout: align=right split=45 -->\n\n丁\n\n戊\n<!-- facet-layout: split=66 -->'
    const deck=parseDeck(source)
    const swapped=parseDeck(swapBlocks(deck,deck.pages[0],1,2))
    const result=pageFlow(swapped,swapped.pages[0])
    expect(result.rows.map(row=>row.split)).toEqual([undefined,45,66])
    expect(result.blocks[1]).toMatchObject({body:'丙',align:'right'})
    const cut=parseDeck(removeBlock(swapped,swapped.pages[0],1))
    expect(pageFlow(cut,cut.pages[0]).rows.map(row=>row.split)).toEqual([undefined,undefined,66])
    const foreign='some content\n<!-- facet-layout: custom=5 -->'
    expect(scaledBlock(foreign)).toEqual({body:foreign,percent:100})
  })
})

describe('component catalog',()=>{
  it('places every component, card and upload action once, including their aliases',()=>{
    const all=componentSections.flatMap(section=>section.items.map(item=>item.label))
    expect(all.sort()).toEqual([...components,...cards].map(c=>c.label).concat('插入图片').sort())
    expect(new Set(all).size).toBe(all.length)
    const matches=(query:string)=>findComponents(query).flatMap(section=>section.items.map(item=>item.label))
    expect(matches(' 折线图 ')).toEqual(['趋势图'])
    expect(matches('公式')).toEqual(['公式','公式讲解'])
    expect(matches('LATEX 符号')).toEqual(['公式讲解'])
    expect(matches('科研卡片')).toHaveLength(8)
    expect(matches('图片')).toEqual(['插入图片','子图排列'])
  })
})
