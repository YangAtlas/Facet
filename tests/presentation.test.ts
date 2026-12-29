import {describe,it,expect} from 'vitest'
import {parseDeck,setSlideOptions,setHeading,slice} from '../src/slides/markdown'
import {adjacent,moveSection,renameSection,sections} from '../src/slides/chapters'
import {arrangePages} from '../src/slides/arrange'
import {capture,pasteClip} from '../src/slides/reuse'

const source='\uFEFF---\r\ntitle: A\r\nextra: 3\r\n---\r\n## 开场\r\n---\r\n# 实验\r\n## 任务\r\n\r\n测试\r\n---\r\n## 结果\r\n---\r\n# 讨论\r\n## 总结'
const notes='第二条\n---\n# 不改章节\n--> <!--\n![仅备注](a.png)'
describe('演讲设置和章节',()=>{
  it('keeps pasted Unicode line and paragraph separators inside private notes',()=>{
    const notes='先讲结果\u2028不公开的实验细节\u2029再讲计划'
    const original='## 结果\n\n正文'
    const pasted='## 结果\n\n<!-- facet-slide: '+JSON.stringify({notes})+' -->\n正文'
    for (const raw of [pasted,setSlideOptions(parseDeck(original),[0],{notes})]) {
      const deck=parseDeck(raw)
      expect(deck.pages[0].options?.notes).toBe(notes)
      expect(capture(deck,0,{}).text).toBe(original)
      expect(setSlideOptions(deck,[0],{notes:''})).toBe(original)
    }
  })
  it('keeps notes out of blocks and preserves BOM, CRLF and adjacent text',()=>{
    const updated=setSlideOptions(parseDeck(source),[1],{notes,reveal:'items',backup:true})
    const deck=parseDeck(updated)
    expect(deck.issue).toBe('')
    expect(deck.pages).toHaveLength(4)
    expect(deck.pages[1].options).toEqual({notes,reveal:'items',backup:true})
    expect(deck.pages[1].blocks.map(b=>slice(updated,b))).toEqual(['测试'])
    expect(updated).not.toMatch(/(?<!\r)\n/)
    expect(setSlideOptions(deck,[1],{notes:'',backup:false,reveal:undefined})).toBe(source)
  })
  it('does not consume literal markers in examples or other extension data',()=>{
    const marker='<!-- facet-slide: {"notes":"示例"} -->'
    for (const raw of ['~~~\n'+marker+'\n~~~','::: text\n'+marker+'\n:::','<!-- facet-slide: {bad} -->','$$\n'+marker+'\n$$']) {
      const page=parseDeck(raw).pages[0]
      expect(page.options).toBeUndefined()
      expect(slice(raw,page.blocks[0])).toBe(raw)
    }
    const deck=parseDeck('<!-- facet-slide: {"custom":"x"} -->\n')
    const next=parseDeck(setSlideOptions(deck,[0],{notes}))
    expect(parseDeck(setHeading(next,next.pages[0],'title','新增')).pages[0]).toMatchObject({options:{notes,custom:'x'},title:{value:'新增'},blocks:[]})
  })
  it('moves whole chapters including an untitled opening and restores inherited sections',()=>{
    const deck=parseDeck(setSlideOptions(parseDeck(source),[2],{notes}))
    const next=parseDeck(moveSection(deck,1,-1)!.source)
    expect(next.pages.map(p=>p.section)).toEqual(['实验','实验','','讨论'])
    expect(next.pages[1].options?.notes).toBe(notes)
    const renamed=parseDeck(renameSection(next,[0,1],'方法').source)
    expect(sections(renamed)).toEqual([{name:'方法',ids:[0,1]},{name:'',ids:[2]},{name:'讨论',ids:[3]}])
    const removed=parseDeck(arrangePages(renamed,[0])!.source)
    expect(removed.pages[0].section).toBe('方法')
    expect(removed.pages[0].options?.notes).toBe(notes)
    expect(removed.source.startsWith('\uFEFF---\r\ntitle: A\r\nextra: 3')).toBe(true)
  })
  it('skips consecutive backup slides and keeps page settings on cross-document paste',()=>{
    const deck=parseDeck(setSlideOptions(parseDeck(source),[1,2],{backup:true,notes}))
    expect(adjacent(deck,0,1)).toBe(3)
    expect(adjacent(deck,3,-1)).toBe(0)
    expect(adjacent(deck,0,-1)).toBe(-1)
    expect(capture(deck,2,{}).text).not.toContain('第二条')
    const pasted=parseDeck(pasteClip(parseDeck('## 新稿'),0,{},capture(deck,2,{})).source)
    expect(pasted.pages[1]).toMatchObject({section:'实验',options:{backup:true,notes},blocks:[]})
  })
})
