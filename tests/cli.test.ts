import {afterEach,beforeAll,beforeEach,describe,expect,it} from 'vitest'
import {execFileSync,spawnSync} from 'node:child_process'
import {copyFile,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import JSZip from 'jszip'
import {parseDeck} from '../src/slides/markdown'
import {templates} from '../src/slides/templates'
import {pageFlow} from '../src/slides/flow'

let cwd:string
const file=(name:string)=>join(cwd,name)
function run(...args:string[]){
  const child=spawnSync(process.execPath,['facet.cjs',...args],{cwd,encoding:'utf8'})
  if(!child.stdout) throw Error(child.stderr||child.error?.message)
  const data=JSON.parse(child.stdout)
  expect(child.status).toBe(data.ok?0:1)
  return data
}
beforeAll(()=>{execFileSync(process.execPath,['scripts/build-cli.mjs'])},30000)
beforeEach(async()=>{
  cwd=await mkdtemp(join(tmpdir(),'facet-offline-'))
  await copyFile('skills/facet/scripts/facet.cjs',file('facet.cjs'))
})
afterEach(async()=>{await rm(cwd,{recursive:true,force:true})})

describe('Facet CLI without a desktop or installed packages',()=>{
  it('creates a linked cover from an actual template and refuses to overwrite an existing file',async()=>{
    const list=run('templates')
    expect(list.templates.map((t:{name:string})=>t.name)).toEqual(templates.map(t=>t.name))
    const args=['new','组会 A.md','--template','组会汇报','--topic','复现','--title','本周进展']
    expect(run(...args)).toMatchObject({ok:true,pageCount:8})
    expect(run(...args).ok).toBe(false)
    expect(run('inspect','组会 A.md','--page','1')).toMatchObject({
      meta:{topic:'复现',title:'本周进展',category:'课题讨论'},
      pages:[{title:'本周进展',blocks:[{markdown:'::: cover\n组会汇报\n:::'}]}],
    })
    expect(run('inspect','组会 A.md','--page','0').ok).toBe(false)
  })
  it('applies ordered edits to a copy and preserves layout, comments, BOM, CRLF, metadata and code',async()=>{
    const text=['\uFEFF---','custom: retained','---','# 进展','## 结果','<!-- facet-slide: {"notes":"讲稿","backup":true} -->','',
      '原文','<!-- facet-layout: width=64 -->','','~~~','---','~~~','---','## 下一步'].join('\r\n')
    await writeFile(file('input.md'),text)
    await writeFile(file('changes.json'),JSON.stringify([
      {op:'comment',page:1,block:1,text:'检查误差 --> 样本'},
      {op:'replace',page:1,block:1,markdown:'实验结果'},
      {op:'append',page:1,markdown:'$$\n\\Delta A = 4\n$$'},
      {op:'insert',page:1,text:'讨论'},
      {op:'move',page:3,to:2},
      {op:'title',page:3,text:'补充讨论'},
      {op:'chapter',page:3,text:'讨论'},
      {op:'notes',page:3,text:'请补充依据'},
    ]))
    const out=run('apply','input.md','--patch','changes.json','--out','copy.md')
    expect(out).toMatchObject({ok:true,pageCount:3})
    expect(await readFile(file('input.md'),'utf8')).toEqual(text)
    const source=await readFile(file('copy.md'),'utf8')
    expect(source.startsWith('\uFEFF---\r\ncustom: retained')).toBe(true)
    expect(source).not.toMatch(/(?<!\r)\n/)
    expect(source).toContain('~~~\r\n---\r\n~~~')
    const deck=parseDeck(source)
    expect(deck.pages.map(p=>p.title?.value)).toEqual(['结果','下一步','补充讨论'])
    const first=pageFlow(deck,deck.pages[0]).blocks[0]
    expect(first).toMatchObject({width:64,body:'实验结果'})
    expect(first.anchor).toBeTruthy()
    expect(deck.pages[0].options?.comments?.[0].target).toBe(first.anchor)
    const summary=run('inspect','copy.md')
    expect(JSON.stringify(summary)).not.toMatch(/检查误差|讲稿|请补充依据/)
    expect(run('inspect','copy.md','--private').pages[0]).toMatchObject({notes:'讲稿',backup:true,comments:[{text:'检查误差 --> 样本'}]})
  })
  it('copies only linked images, packages a portable project and detects missing or unsafe references',async()=>{
    await mkdir(file('assets'))
    await mkdir(file('copies'))
    const bytes=await readFile('src/assets/zju-wordmark.png')
    await writeFile(file('assets/图 A.png'),bytes)
    await writeFile(file('assets/extra.png'),bytes)
    await writeFile(file('a.md'),'## 插图\n\n![对照](assets/图%20A.png)')
    await writeFile(file('p.json'),'[{"op":"title","page":1,"text":"比较"}]')
    expect(run('apply','a.md','--patch','p.json','--out','copies/b.md')).toMatchObject({ok:true,imageCount:1})
    expect(await readFile(file('copies/assets/图 A.png'))).toEqual(bytes)
    expect(run('pack','a.md','--out','a.zip').ok).toBe(true)
    const zip=await JSZip.loadAsync(await readFile(file('a.zip')))
    expect(zip.file(/\.png$/)).toHaveLength(1)
    expect(await zip.file('assets/图 A.png')!.async('nodebuffer')).toEqual(bytes)
    expect(await zip.file('slides.md')!.async('string')).toContain('## 插图')
    await writeFile(file('a.md'),'## 图片\n\n![](missing.png)\n\n![](../outside.png)')
    expect(run('check','a.md').errors).toHaveLength(2)
    expect(run('pack','a.md','--out','missing.zip').ok).toBe(false)
    await expect(readFile(file('missing.zip'))).rejects.toMatchObject({code:'ENOENT'})
  })
  it('reports formula and link problems and does not write partial or structurally invalid edits',async()=>{
    await writeFile(file('a.md'),'## 实验\n\n$\\badcommand{x}$ [链接](#slide-2)')
    expect(run('check','a.md')).toMatchObject({ok:false,errors:[{page:1,block:1}],warnings:[{page:1}]})
    await writeFile(file('a.md'),'## 实验\n\n正文')
    await writeFile(file('p.json'),JSON.stringify([{op:'title',page:1,text:'已更新'},{op:'append',page:1,markdown:'正文\n---\n## 额外页'}]))
    expect(run('apply','a.md','--patch','p.json','--out','b.md')).toMatchObject({ok:false,error:expect.stringContaining('第 2 项')})
    await expect(readFile(file('b.md'))).rejects.toMatchObject({code:'ENOENT'})
    await writeFile(file('.facet-library.json'),'{}')
    expect(run('new','b.md').ok).toBe(false)
    await writeFile(file('a.md'),'## 实验\n\n$$\n\\frac{1}{2}')
    expect(run('check','a.md').ok).toBe(false)
  })
})
