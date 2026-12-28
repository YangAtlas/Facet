// Run after pnpm build. Only the native file pickers are replaced, and all paths are temporary.
import { _electron as electron, expect } from '@playwright/test'
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import JSZip from 'jszip'

const dir = await mkdtemp(path.join(tmpdir(), 'facet-desktop-test-'))
const markdown = path.join(dir, 'report.md')
const output = path.join(dir, 'report.pdf')
const archive = path.join(dir,'archive.zip')
let app
try {
  const env = { ...process.env, FACET_DEV_URL: '' }
  app = await electron.launch({args:['--user-data-dir=' + path.join(dir, 'profile'), '.'], env, timeout:20000})
  const page = await app.firstWindow()
  page.setDefaultTimeout(15000)
  await app.evaluate(({dialog}, {markdown, output, archive}) => {
    dialog.showSaveDialog = async (_win, opts) => ({
      canceled:false, filePath:opts.defaultPath.endsWith('.pdf') ? output : opts.defaultPath.endsWith('.zip') ? archive : markdown,
    })
    dialog.showOpenDialog = async () => ({canceled:false, filePaths:[markdown]})
  }, {markdown, output, archive})
  expect(page.url()).toMatch(/^file:.*dist\/index.html/)
  const initialUpdate=await page.evaluate(()=>window.facetDesktop.updates.get())
  expect(initialUpdate).toEqual({version:JSON.parse(await readFile('package.json','utf8')).version,phase:'idle'})
  await expect(page.getByRole('button',{name:'版本更新'})).toBeVisible()
  await page.getByLabel('幻灯片标题').fill('一次桌面验证')
  await page.getByRole('button',{name:'保存', exact:true}).click()
  await expect.poll(async () => (await readFile(markdown, 'utf8').catch(() => ''))).toContain('## 一次桌面验证')
  await page.getByLabel('新建演示').click()
  await page.getByRole('button',{name:/空白演示/}).click()
  await page.getByLabel('打开 Markdown').click()
  await expect(page.getByLabel('幻灯片标题')).toHaveValue('一次桌面验证')
  await page.getByLabel('导出 PDF').click()
  await expect.poll(async () => (await readFile(output, 'latin1').catch(() => '')).match(/\/Type\s*\/Page\b/g)?.length,
    {timeout:30000}).toBe(4)
  const logo = path.resolve('Template/PPT/Template-Update-Beamer/zju.png')
  await page.getByLabel('新增幻灯片').click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button',{name:'插入图片',exact:true}).click()
  await (await chooser).setFiles(logo)
  await page.getByLabel('图注').fill('示例校徽')
  await page.getByRole('button',{name:'完成',exact:true}).click()
  await page.getByRole('button',{name:'保存',exact:true}).click()
  const saved = () => readFile(markdown,'utf8')
  await expect.poll(saved).toContain('![示例校徽](assets/')
  const relative = (await saved()).match(/!\[示例校徽\]\((assets\/[^)]+)\)/)[1]
  expect(await readFile(path.join(dir,relative))).toEqual(await readFile(logo))
  await page.getByLabel('打开 Markdown').click()
  await expect(page.getByLabel('幻灯片标题')).toHaveValue('一次桌面验证')
  await page.locator('.sd-thumbs > button').nth(1).click()
  await expect.poll(()=>page.locator('.sd-stage .sd-figure img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0)
  await page.getByLabel('导出 PDF').click()
  await expect.poll(async () => (await readFile(output,'latin1').catch(()=> '')).match(/\/Type\s*\/Page\b/g)?.length,
    {timeout:30000}).toBe(5)
  await page.getByRole('button',{name:'文稿库',exact:true}).click()
  await page.getByRole('button',{name:'导出汇总'}).click()
  await expect(page.getByRole('dialog')).toContainText('已导出')
  const zip = await JSZip.loadAsync(await readFile(archive))
  expect(await zip.file('汇报目录.md').async('string')).toContain('一次桌面验证')
  expect(await zip.file(/\.png$/)[0].async('nodebuffer')).toEqual(await readFile(logo))
  await page.getByLabel('关闭文稿库').click()
  await expect(page.getByText(/连续文档/)).toHaveCount(0)
  await writeFile(markdown, 'external change')
  await page.getByLabel('幻灯片标题').fill('本机修改')
  await page.getByRole('button',{name:'保存', exact:true}).click()
  await expect(page.getByRole('alert')).toContainText('外部更改')
  expect(await readFile(markdown, 'utf8')).toBe('external change')
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await click('源码')
  const code=page.getByLabel('Markdown 源码')
  await code.fill((await code.inputValue()).replace('---\n','---\ntopic: 测试课题\n'))
  await click('新建演示')
  await expect(page.getByLabel('所属课题')).toHaveValue('测试课题')
  await click('空白演示')
  await click('复用页面')
  await page.getByLabel('搜索可复用页面').fill('示例校徽')
  await page.getByRole('button',{name:/选择第 2 页/}).click()
  await click('插入 1 页')
  await expect(page.locator('.sd-stage .sd-figure img')).toBeVisible()
  const copy=path.join(dir,'copy','slides.md')
  await mkdir(path.dirname(copy))
  await app.evaluate(({dialog},filePath)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath})
    dialog.showOpenDialog=async()=>({canceled:false,filePaths:[filePath]})
  },copy)
  await click('保存')
  await expect.poll(()=>readFile(copy,'utf8').catch(()=> '')).toContain('![示例校徽]('+relative+')')
  expect(await readFile(path.join(path.dirname(copy),relative))).toEqual(await readFile(logo))
  expect(await saved()).toBe('external change')
  await click('打开 Markdown')
  await page.locator('.sd-thumbs > button').nth(1).click()
  await expect.poll(()=>page.locator('.sd-stage .sd-figure img').evaluate(img=>img.naturalWidth)).toBeGreaterThan(0)
  console.log('Desktop Markdown + images, ZIP, PDFs, conflict protection and cross-report reuse passed.')
} finally {
  await app?.close()
  await rm(dir, { recursive:true, force:true })
}
