import {expect,test} from '@playwright/test'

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
