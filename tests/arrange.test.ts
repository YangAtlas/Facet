import {describe,expect,it} from 'vitest'
import {arrangePages,deleteBlocks,distance,paint,reorderBlocks,revise,takeFormat,transform,type Boxes} from '../src/slides/arrange'
import {parseDeck,slice} from '../src/slides/markdown'
import {pageFlow} from '../src/slides/flow'
import {formatBlock,scaledBlock} from '../src/slides/scale'
import {capture,pasteClip} from '../src/slides/reuse'
import {cropComment,figureFields} from '../src/slides/assets'
import {group} from '../src/slides/catalog'

describe('manual layout data',()=>{
  const free={x:92,y:121,w:470}
  it('round-trips free positioning alongside older size, split and scale data',()=>{
    const block={body:'左\r\n右',percent:88,split:45,align:'left' as const,height:150,width:72,free,group:'group-1'}
    const text=formatBlock(block.body,block,'\r\n')
    expect(scaledBlock(text)).toEqual(block)
    const restored=formatBlock(block.body,{...block,free:undefined},'\r\n')
    expect(restored).toBe('左\r\n右\r\n<!-- facet-scale:88 -->\r\n<!-- facet-layout: align=left width=72 height=150 split=45 -->')
    expect(scaledBlock('正文\n<!-- facet-layout: x=0 y=0 w=520 -->').free).toEqual({x:0,y:0,w:520})
    expect(scaledBlock('正文\n<!-- facet-layout: x=0 y=0 w=520 extra=yes -->').body).toContain('extra=yes')
  })
  it('clamps translation and scale once for the group, never independently for each member',()=>{
    const doc=parseDeck('## 标题\n\n一\n\n二')
    const sizes:Boxes=new Map([[0,{x:20,y:170,w:450,h:100}],[1,{x:500,y:170,w:650,h:100}]])
    expect(distance(sizes,80,400)).toEqual({dx:50,dy:341})
    const moved=parseDeck(transform(doc,doc.pages[0],sizes,80,400))
    expect(pageFlow(moved,moved.pages[0]).blocks.map(b=>b.free?.x)).toEqual([70,550])
    const shrunk=parseDeck(transform(doc,doc.pages[0],sizes,0,0,.1))
    const parts=pageFlow(shrunk,shrunk.pages[0]).blocks
    expect(parts.map(b=>b.percent)).toEqual([30,30])
    expect(parts.map(b=>b.free?.x)).toEqual([20,164])
  })
  it('keeps adjacent pairs while moving or deleting multiple components',()=>{
    const doc=parseDeck('## 标题\n\n甲\n\n乙\n\n丙\n<!-- facet-layout: split=40 -->\n\n丁')
    const next=reorderBlocks(doc,doc.pages[0],[1,2],-1)!
    const moved=parseDeck(next.source)
    expect(pageFlow(moved,moved.pages[0]).blocks.map(b=>b.body)).toEqual(['乙','丙','甲','丁'])
    expect(pageFlow(moved,moved.pages[0]).rows[0].split).toBe(40)
    const deleted=parseDeck(deleteBlocks(doc,doc.pages[0],[0,1]))
    expect(deleted.source).not.toContain('split')
    expect(deleted.pages[0].blocks).toHaveLength(2)
  })
  it('keeps original and pasted groups separate and strips an orphaned split',()=>{
    const deck=parseDeck('## 对比\n\n第一列\n\n第二列\n<!-- facet-layout: split=50 -->')
    const raw=revise(deck,deck.pages[0],[0,1],(block,i)=>({...block,free:{...free,x:i*700},group:'original'}))
    const doc=parseDeck(raw)
    const clip=capture(doc,0,{},0,[0,1])
    const pasted=parseDeck(pasteClip(doc,0,{},clip).source)
    const {blocks}=pageFlow(pasted,pasted.pages[0])
    expect(blocks[0].group).toBe('original')
    expect(blocks[2].group).toBe(blocks[3].group)
    expect(blocks[2].group).not.toBe('original')
    expect(blocks[3].free!.x-blocks[2].free!.x).toBe(700)
    expect(blocks[3].split).toBe(50)
    expect(capture(doc,0,{},1).text).not.toMatch(/split|group=/)
  })
  it('uses destination formatting for position and retains card content and icon',()=>{
    const template=takeFormat({body:group('card','初始','旧正文','#663399','brain'),width:70,percent:95})
    const result=paint({body:group('card','目标','新正文','#123b78','book'),free,group:'target',percent:100},template,'\r\n')
    expect(result.body).toBe(group('card','目标','新正文','#663399','book').replace(/\n/g,'\r\n'))
    expect(result.free).toEqual({x:92,y:121,w:773})
    expect(result.group).toBe('target')
  })
  it('keeps non-destructive image cropping across style painting and rejects malformed bounds',()=>{
    const crop={x:320,y:480,w:4500,h:6000}
    const image='![曲线](assets/p.png "来源")'
    const body=image+cropComment(crop)
    expect(figureFields(body)?.crop).toEqual(crop)
    expect(figureFields(image+cropComment({...crop,w:10000}))).toBeUndefined()
    const style=takeFormat({body:image+'\n<!-- width:60 -->',percent:95})
    const next=paint({body,percent:100},style,'\n')
    expect(figureFields(next.body)).toMatchObject({key:'assets/p.png',crop,width:60,credit:'来源'})
  })
  it('reorders a batch without losing front matter or legacy CRLF separators',()=>{
    const deck=parseDeck('---\r\ntitle: A\r\nextra: true\r\n---\r\n## 1\r\n---\r\n## 2\r\n---\r\n## 3')
    const moved=parseDeck(arrangePages(deck,[1,2],0)!.source)
    expect(moved.source).toContain('extra: true\r\n')
    expect(moved.pages.map(p=>slice(moved.source,p).trim())).toEqual(['## 2','## 3','## 1'])
    expect(arrangePages(deck,[0,1,2])).toBeUndefined()
  })
})
