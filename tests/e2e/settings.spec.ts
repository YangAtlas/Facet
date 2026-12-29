import {expect,test} from '@playwright/test'
import {readFile,writeFile} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'
import JSZip from 'jszip'

test('settings export a document-free offline CLI whose edits open directly on the canvas',async({page},info)=>{
  await page.goto('/')
  await page.getByLabel('幻灯片标题').fill('私人内容不得出现在工具包内')
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
  await click('设置')
  const pending=page.waitForEvent('download')
  await click('导出 AI 工具包')
  const download=await pending
  await download.saveAs(info.outputPath('Facet-AI.zip'))
  const kit=await JSZip.loadAsync(await readFile(await download.path()))
  expect(Object.keys(kit.files).filter(key=>!kit.files[key].dir).sort()).toEqual([
    'facet/SKILL.md','facet/agents/openai.yaml','facet/scripts/facet.cjs',
  ])
  for(const path of ['SKILL.md','agents/openai.yaml','scripts/facet.cjs']){
    expect(await kit.file('facet/'+path)!.async('string')).toBe(await readFile('skills/facet/'+path,'utf8'))
  }
  const cli=info.outputPath('facet.cjs')
  await writeFile(cli,await kit.file('facet/scripts/facet.cjs')!.async('nodebuffer'))
  const run=(...args:string[])=>JSON.parse(execFileSync(process.execPath,[cli,...args],{cwd:info.outputDir,encoding:'utf8'}))
  expect(run('new','组会.md','--template','组会汇报','--title','采样对照').pageCount).toBe(8)
  await writeFile(info.outputPath('edit.json'),JSON.stringify([
    {op:'title',page:2,text:'实验分为两组'},
    {op:'append',page:2,markdown:'::: columns\n基线条件\n+++\n实验条件 $x_1$\n:::'},
    {op:'comment',page:2,block:1,text:'请说明抽样方法'},
  ]))
  expect(run('apply','组会.md','--patch','edit.json','--out','修订稿.md').ok).toBe(true)
  await click('关闭设置')
  await page.locator('input[type=file]').setInputFiles(info.outputPath('修订稿.md'))
  await expect(page.locator('.sd-thumbs > button')).toHaveCount(8)
  await page.locator('.sd-thumbs > button').nth(1).click()
  await expect(page.getByLabel('幻灯片标题')).toHaveValue('实验分为两组')
  await expect(page.locator('.sd-stage .sd-cols .katex')).toHaveCount(1)
  await click('批注')
  await expect(page.locator('.sd-comment')).toContainText('请说明抽样方法')
})

test('web settings explain storage and never suggest an inaccessible local path',async({page})=>{
  await page.goto('/')
  await page.getByRole('button',{name:'设置',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'设置'})
  await expect(dialog).toContainText('当前浏览器')
  await expect(dialog.getByText('更改位置')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'文稿库',exact:true}).click()
  await page.getByRole('button',{name:'文稿库位置'}).click()
  await expect(dialog).toContainText('导出汇总')
  await dialog.getByRole('button',{name:'完成'}).click()
  await expect(page.getByRole('dialog',{name:'本机文稿库'})).toBeVisible()
})
test('folder picker previews paths, supports cancellation, and keeps the active store on failure',async({page},info)=>{
  await page.addInitScript(()=>{
    Object.assign(window,{facetDesktop:{
      onClose:()=>()=>{},
      library:{
        onShow:()=>()=>{},
        info:async()=>({path:'/Users/Example/Library/Application Support/Facet/IndexedDB',custom:false}),
        pick:async()=>({path:'/Users/Example/Documents/科研汇报/Facet 文稿库',id:'picked'}),
        begin:async()=>{},
        append:async()=>{throw new Error('磁盘空间不足')},
        abort:async()=>{},
      },
    }})
  })
  await page.goto('/')
  await page.getByLabel('幻灯片标题').fill('记在文稿库里的实验结果')
  await page.getByRole('button',{name:'设置',exact:true}).click()
  const dialog=page.getByRole('dialog',{name:'设置'})
  const pick=dialog.getByRole('button',{name:'更改位置'})
  await pick.click()
  await expect(dialog).toContainText('将复制 1 份文稿')
  await dialog.getByRole('button',{name:'取消'}).click()
  await expect(dialog).not.toContainText('科研汇报')
  await pick.click()
  await page.mouse.move(0,0)
  await dialog.screenshot({path:info.outputPath('location.png')})
  await dialog.getByRole('button',{name:'确认更改'}).click()
  await expect(dialog.getByRole('alert')).toContainText('磁盘空间不足')
  await expect(dialog.getByLabel('当前文稿库路径')).toContainText('IndexedDB')
  await dialog.getByLabel('关闭设置').click()
  await page.getByRole('button',{name:'文稿库',exact:true}).click()
  await expect(page.locator('.sd-file')).toHaveCount(1)
})
