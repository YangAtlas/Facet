import {test,expect,type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import JSZip from 'jszip'

const click=(page:Page,name:string)=>page.getByRole('button',{name,exact:true}).click()
async function libraryText(page:Page,project?:string) {
  return page.evaluate(async project=>{
    const id=project ?? JSON.parse(localStorage.getItem('facet-slides-v2')!).project
    return new Promise<string>((resolve,reject)=>{
      const db=indexedDB.open('facet-reports',1)
      db.onerror=()=>reject(db.error)
      db.onsuccess=()=>{
        const req=db.result.transaction('reports').objectStore('reports').get(id)
        req.onsuccess=()=>{db.result.close();resolve(req.result?.source || '')}
        req.onerror=()=>reject(req.error)
      }
    })
  },project)
}
test('an older draft cannot overwrite newer library content after a storage quota error',async({page})=>{
  await page.goto('/')
  const title=page.getByLabel('幻灯片标题')
  await title.fill('昨天的测试结果')
  await expect.poll(()=>libraryText(page)).toContain('昨天的测试结果')
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem
    Storage.prototype.setItem=function(key,value){
      if (key==='facet-slides-v2') throw new DOMException('Quota','QuotaExceededError')
      write.call(this,key,value)
    }
  })
  await title.fill('今天的复现实验')
  await expect.poll(()=>libraryText(page)).toContain('今天的复现实验')
  await page.reload()
  await expect(title).toHaveValue('今天的复现实验')
  await click(page,'文稿库')
  await expect.poll(()=>libraryText(page)).toContain('今天的复现实验')
})

test('a conflicting legacy draft is recovered separately without overwriting the saved version',async({page})=>{
  await page.goto('/')
  const title=page.getByLabel('幻灯片标题')
  await title.fill('库中原稿')
  await expect.poll(()=>libraryText(page)).toContain('库中原稿')
  const id=await page.evaluate(()=>{
    const draft=JSON.parse(localStorage.getItem('facet-slides-v2')!)
    delete draft.savedAt
    draft.source=draft.source.replace('库中原稿','未同步的草稿')
    localStorage.setItem('facet-slides-v2',JSON.stringify(draft))
    return draft.project as string
  })
  await page.reload()
  await expect(title).toHaveValue('未同步的草稿')
  await expect.poll(()=>libraryText(page)).toContain('未同步的草稿')
  await page.reload()
  await click(page,'文稿库')
  await expect(page.locator('.sd-file')).toHaveCount(2)
  expect(await libraryText(page,id)).toContain('库中原稿')
})

async function edit(page:Page,source:string) {
  await page.goto('/')
  await click(page,'源码')
  await page.getByLabel('Markdown 源码').fill(source)
  await click(page,'画布')
  await page.locator('.sd-thumbs > button').first().click()
}
const partial=[
  '# 开始\n## 提纲\n\n::: toc\n内容\n:::',
  '# 仅作备查\n## 不公开的试验\n<!-- facet-slide: {"backup":true,"notes":"仅演讲者"} -->',
  '# 结果\n## 补充\n<!-- facet-slide: {"backup":true} -->',
  '## 公开结论\n\n数据见[来源](https://example.org/paper?q=x&lang=zh)'
].join('\n---\n')
test('partial exports limit automatic navigation to included slides and retain original page numbers',async({page})=>{
  await edit(page,partial)
  await click(page,'检查与导出')
  await page.getByLabel('导出范围').selectOption('regular')
  await expect(page.locator('.sd-check h3')).toContainText('2 页')
  await click(page,'PDF')
  const popup=page.waitForEvent('popup')
  await page.getByRole('dialog').getByRole('button',{name:'导出 PDF',exact:true}).click()
  const pdf=await popup
  await expect(pdf.locator('article')).toHaveCount(2)
  await expect(pdf.locator('body')).not.toContainText('仅作备查')
  await expect(pdf.locator('.sd-toc a').last()).toHaveAttribute('href','#slide-4')
  await expect(pdf.locator('.sd-page-footer').last()).toContainText('04 / 04')
  await pdf.close()
  await click(page,'检查与导出')
  await page.getByLabel('导出范围').selectOption('regular')
  const download=page.waitForEvent('download')
  await click(page,'导出 PPTX')
  const zip=await JSZip.loadAsync(await readFile(await (await download).path()))
  const xml=await zip.file('ppt/slides/slide1.xml')!.async('string')
  expect(xml).not.toContain('仅作备查')
  expect(xml).toContain('结果')
  const rels=await zip.file('ppt/slides/_rels/slide1.xml.rels')!.async('string')
  expect(rels).toContain('slide2.xml')
  await expect(page.locator('.sd-check button')).toHaveCount(0)
  await click(page,'关闭导出')
  await expect(page.locator('.sd-stage .sd-toc')).toContainText('仅作备查')
})
test('a title-only index hides backup titles while a manual link to that page is flagged',async({page})=>{
  await edit(page,'## 提纲\n\n::: toc\n目录\n:::\n\n[更多](#slide-2)\n---\n## 未公开的标题\n<!-- facet-slide: {"backup":true} -->\n---\n## 公开结果')
  await click(page,'检查与导出')
  await page.getByLabel('导出范围').selectOption('regular')
  await expect(page.locator('.sd-check h3')).toContainText('2 页')
  await expect(page.locator('.sd-check button')).toHaveCount(1)
  await expect(page.locator('.sd-check button')).toContainText('第 1 页')
  await click(page,'PDF')
  const popup=page.waitForEvent('popup')
  await page.getByRole('dialog').getByRole('button',{name:'导出 PDF',exact:true}).click()
  const pdf=await popup
  await expect(pdf.locator('.sd-toc a')).toHaveCount(1)
  await expect(pdf.locator('.sd-toc a')).toHaveAttribute('href','#slide-3')
  await expect(pdf.locator('body')).not.toContainText('未公开的标题')
  await pdf.close()
})
test('links and notes with punctuation produce well-formed PPTX documents',async({page},info)=>{
  await edit(page,'## 原始结果 & 复测\n<!-- facet-slide: {"notes":"A&B < 10%\\nΔ = 8"} -->\n\n[原始数据](https://example.org/?q=A&run=2)\n\nA < B & C')
  await click(page,'检查与导出')
  await page.getByLabel('包含演讲备注').check()
  const download=page.waitForEvent('download')
  await click(page,'导出 PPTX')
  const file=await download
  await file.saveAs(info.outputPath('symbols.pptx'))
  const zip=await JSZip.loadAsync(await readFile(await file.path()))
  const files=await Promise.all(zip.file(/\.(?:xml|rels)$/).map(async x=>({name:x.name,body:await x.async('string')})))
  const errors=await page.evaluate(files=>files.filter(f=>new DOMParser().parseFromString(f.body,'application/xml').querySelector('parsererror')).map(f=>f.name),files)
  expect(errors).toEqual([])
  const notes=files.find(f=>f.name==='ppt/notesSlides/notesSlide1.xml')!.body
  expect(notes).toContain('A&amp;B &lt; 10%')
  expect(notes).toContain('Δ = 8')
})
