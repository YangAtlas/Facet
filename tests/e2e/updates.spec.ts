import {test,expect,type Page} from '@playwright/test'

async function offer(page:Page,option:'normal'|'manual'|'blocked'='normal'){
  await page.addInitScript(mode=>{
    let state:UpdateState={phase:'available',version:'0.2.0',next:'0.2.1',
      manual:mode==='manual'?'请从 GitHub 下载。':''}
    let listener=(s:UpdateState)=>{void s}
    function emit(change:Partial<UpdateState>) {
      state={...state,...change}
      listener(state)
      return state
    }
    let finish=()=>{}
    const calls={install:0,download:0,url:'',finish:()=>finish()}
    if (mode==='blocked') {
      const original=Storage.prototype.setItem
      Storage.prototype.setItem=function(key,value){
        if (key==='facet-slides-v2') throw new DOMException('Quota','QuotaExceededError')
        return original.call(this,key,value)
      }
    }
    Object.assign(window,{calls,facetDesktop:{
      onClose:()=>()=>{},
      openExternal:(url:string)=>{calls.url=url},
      updates:{
        get:async()=>state, check:async()=>emit({}),
        onChange:(fn:typeof listener)=>{listener=fn;return ()=>{}},
        onShow:()=>()=>{},
        download:()=>{
          calls.download++
          emit({phase:'downloading',progress:38})
          return new Promise(resolve=>{finish=()=>resolve(emit({phase:'ready'}))})
        },
        install:()=>{calls.install++;return emit({phase:'installing'})},
      },
    }})
  },option)
  await page.goto('/')
  await expect(page.getByRole('complementary',{name:'新版本提醒'}).getByText('发现新版本 v0.2.1')).toBeVisible()
}
const finish=(page:Page)=>page.evaluate(()=> (window as any).calls.finish())
const counts=(page:Page)=>page.evaluate(()=> {
  const {install,download,url}=(window as any).calls
  return {install,download,url}
})
const click=(page:Page,name:string)=>page.getByRole('button',{name,exact:true}).click()
test('an update only downloads on click and automatically proceeds after the draft is saved',async({page},info)=>{
  await offer(page)
  await page.getByLabel('幻灯片标题').fill('本周进展')
  await page.evaluate(()=>document.fonts.ready)
  await page.locator('.sd-updates aside').screenshot({path:info.outputPath('notice.png')})
  expect(await counts(page)).toMatchObject({install:0,download:0})
  await click(page,'更新并重启')
  await expect(page.getByRole('progressbar')).toHaveAttribute('value','38')
  await page.getByRole('dialog',{name:'版本更新'}).screenshot({path:info.outputPath('progress.png')})
  await finish(page)
  await expect(page.getByText('正在安装 v0.2.1，即将重启…')).toBeVisible()
  expect(await counts(page)).toMatchObject({install:1,download:1})
  expect(await page.evaluate(()=>localStorage.getItem('facet-slides-v2'))).toContain('本周进展')
})
test('postpone a restart and later install a downloaded update without downloading twice',async({page})=>{
  await offer(page)
  await click(page,'稍后提醒')
  await expect(page.getByRole('complementary',{name:'新版本提醒'}).getByText('发现新版本 v0.2.1')).toBeHidden()
  await click(page,'版本更新')
  await click(page,'更新并重启')
  await click(page,'稍后安装')
  await finish(page)
  await expect(page.getByText('更新已就绪')).toBeVisible()
  expect((await counts(page)).install).toBe(0)
  await click(page,'版本更新')
  await click(page,'安装并重启')
  await expect.poll(()=>counts(page)).toMatchObject({install:1,download:1})
})
test('an unavailable local draft blocks automatic restart',async({page})=>{
  await offer(page,'blocked')
  await click(page,'更新并重启')
  await expect(page.getByRole('progressbar')).toBeVisible()
  await finish(page)
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('已暂停重启')
  expect((await counts(page)).install).toBe(0)
})
test('manual-only builds lead to the official release without invoking the installer',async({page})=>{
  await offer(page,'manual')
  await click(page,'前往下载')
  expect(await counts(page)).toEqual({install:0,download:0,url:'https://github.com/YangAtlas/Facet/releases/latest'})
})
