import {describe,it,expect} from 'vitest'
import {importTable,ranks,gallery} from '../src/slides/results'
import {parseDeck,setSlideOptions} from '../src/slides/markdown'
import {parseBibliography,bibliography} from '../src/slides/bibliography'
import {align,snap,layers} from '../src/slides/alignment'
import {directive} from '../src/slides/catalog'
import {references} from '../src/slides/assets'
import {formatBlock,scaledBlock} from '../src/slides/scale'

describe('scientific slides',()=>{
  it('compares LaTeX measurements and scientific notation without mixing percentages and ratios',()=>{
    const table=importTable('\\begin{tabular}{lr}\n模型 & 精度 $\\uparrow$ \\\\ A & $95.7 \\pm 1.2$ \\\\ B & $89.2 \\pm 2.0$ \\\\ \\end{tabular}')
    const cells=table.split('\n').map(row=>row.split('|')[2].trim())
    expect(ranks(cells[0],cells.slice(2))).toEqual(['best','second'])
    expect(ranks('误差 ↓',['1e-3 ± 2e-4','1.1e-3 ± 1e-4'])).toEqual(['best','second'])
    expect(ranks('精度 ↑',['90 ± 1%','0.92'])).toEqual([])
    expect(ranks('精度 ↑',['90 ± 1%','**92%**','-'])).toEqual(['second','best',''])
  })
  it('pastes a rectangular Excel selection including missing measurements and ±',()=>{
    expect(importTable('方法\t准确率\t耗时\r\nA\t80 ± 3\t\r\nB\t90 ± 2\t15 s\r\n'))
      .toBe('| 方法 | 准确率 | 耗时 |\n| --- | ---: | ---: |\n| A | 80 ± 3 |  |\n| B | 90 ± 2 | 15 s |')
    expect(()=>importTable('A\tB\nC')).toThrow()
    expect(importTable('\\begin{tabular}{lr}\n\\toprule 方法 & 精度 $\\uparrow$ \\\\ \\midrule A & 89\\% \\\\ \\bottomrule\n\\end{tabular}')).toContain('精度 ↑')
  })
  it('marks ties and distinct runners-up, ignoring missing values and incompatible units',()=>{
    expect(ranks('准确率 ↑',['85 ± 2','88 ± 1','88 ± 0.3','-'])).toEqual(['second','best','best',''])
    expect(ranks('延迟 ↓',['2 ms','1 ms','3 ms'])).toEqual(['second','best',''])
    expect(ranks('延迟 ↓',['1 ms','1 s'])).toEqual([])
    expect(ranks('编号',['2','3'])).toEqual([])
  })
  it('keeps gallery captions separate from imported image references',()=>{
    const parts=Array.from({length:6},(_,i)=>'![结果](assets/'+i+'.png)')
    const raw=gallery(parts,{numbered:true,caption:'测量 --> 结果',gap:12,ratio:'1:1'})
    expect(directive(raw)).toMatchObject({parts,grid:{caption:'测量 --> 结果'}})
    expect(references(parseDeck('## 图片\n\n'+raw)).size).toBe(6)
  })
  it('imports nested BibTeX, keeps citations on the page, and generates one entry per cited paper',()=>{
    const citations=parseBibliography('@article{li,author={Li, Ming and Yang, Jie},title="A {GPU} study",year=2026,journal={工程}}')
    expect(citations[0]).toMatchObject({title:'A GPU study',short:'Li et al., 2026'})
    const deck=parseDeck(setSlideOptions(parseDeck('## 研究\r\n---\r\n## 结果'),[0,1],{citations,notes:'保留'}))
    const result=parseDeck(bibliography(deck).source)
    expect(result.pages).toHaveLength(3)
    expect(result.pages[2].blocks).toHaveLength(1)
    expect(result.pages[0].options?.notes).toBe('保留')
    expect(()=>parseBibliography('@article{a,title={unclosed}')).toThrow()
  })
  it('aligns, distributes, snaps with page margins and serializes lock and layer independently of order',()=>{
    const sizes=new Map([[0,{x:46,y:150,w:50,h:40}],[1,{x:95,y:160,w:70,h:30}],[2,{x:200,y:170,w:80,h:50}]])
    expect(align(sizes,'横向均分').get(1)?.x).toBe(113)
    expect(align(sizes,'顶端对齐').get(2)?.y).toBe(150)
    expect(snap(sizes,new Map(),-1,12,48).dx).toBe(2)
    const block={body:'结果',free:{x:88,y:97,w:102},percent:100,z:2,locked:true}
    expect(scaledBlock(formatBlock('结果',block,'\r\n'))).toMatchObject(block)
    expect(layers([block,{...block,z:1}],[1],'置顶').get(1)).toBe(2)
  })
})
