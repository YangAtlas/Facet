const {app,BrowserWindow,ipcMain,dialog,shell,Menu,net}=require('electron')
const path=require('node:path'),fs=require('node:fs/promises'),crypto=require('node:crypto')
const {atomicWrite}=require('./storage.cjs')
const {createSlideFiles}=require('./slides.cjs')
const {desktopUpdates}=require('./updates.cjs')
const {createLibraryFolders}=require('./library.cjs')
let main,closing=false,closeRequested=false,quitting=false
// Deferring the window close for draft persistence also interrupts macOS Quit.
app.on('before-quit',()=>{quitting=true})
const cleanName=s=>String(s||'未命名文档').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,100)
function register(channel,handler){ipcMain.handle(channel,async(event,...args)=>{if(!main || event.sender!==main.webContents || event.senderFrame!==main.webContents.mainFrame)throw new Error('非法调用来源');try{return await handler(...args)}catch(e){return {error:e.message||String(e)}}})}
const slides = createSlideFiles(dialog, () => main)
function setupIPC(){
  const library=createLibraryFolders({
    profile:app.getPath('userData'),
    internal:path.join(app.getPath('sessionData'),'IndexedDB'),
    choose:async()=>{
      const choice=await dialog.showOpenDialog(main,{
        title:'选择文稿库的存放位置',buttonLabel:'选择位置',
        properties:['openDirectory','createDirectory'],
      })
      return choice.canceled ? null : choice.filePaths[0]
    },
    open:folder=>shell.openPath(folder),
  })
  for (const [name,fn] of Object.entries(library)) register('library:'+name,fn)
  const updates=desktopUpdates({
    app,net,
    send:state=>main?.webContents.send('updates:changed',state),
    installing:active=>{closing=active;if (!active) quitting=false},
  })
  register('updates:get',()=>updates.get())
  register('updates:check',()=>updates.check())
  register('updates:download',()=>updates.download())
  register('updates:install',()=>closeRequested ? updates.get() : updates.install())
  register('slides:open', () => slides.open())
  register('slides:release', token => slides.release(token))
  register('slides:images', data => slides.images(data))
  register('slides:save', data => slides.save({...data, name:cleanName(data.name)}))
  register('slides:collection',async ({name,bytes})=>{
    if (!(bytes instanceof Uint8Array) || bytes[0]!==0x50 || bytes[1]!==0x4b) throw new Error('汇总包无效。')
    const result=await dialog.showSaveDialog(main,{defaultPath:cleanName(name)+'.zip',filters:[{name:'汇报汇总',extensions:['zip']}]})
    if (result.canceled) return null
    if (path.extname(result.filePath).toLowerCase()!=='.zip') throw new Error('请选择 ZIP 文件。')
    await atomicWrite(result.filePath,Buffer.from(bytes))
    return {name:path.basename(result.filePath)}
  })
  register('export:file',async({name,type,bytes})=>{
    const formats={pptx:'PowerPoint',png:'PNG',json:'Facet 主题',zip:'ZIP 压缩包'}
    if(typeof type!=='string'||!Object.hasOwn(formats,type)||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>512*1024*1024)
      throw new Error('导出内容无效或超过 512 MB。')
    const result=await dialog.showSaveDialog(main,{defaultPath:cleanName(name)+'.'+type,filters:[{name:formats[type],extensions:[type]}]})
    if(result.canceled)return null
    if(path.extname(result.filePath).toLowerCase()!=='.'+type)throw new Error('请使用 .'+type+' 扩展名。')
    await atomicWrite(result.filePath,Buffer.from(bytes))
    return {name:path.basename(result.filePath)}
  })
  register('export:pdf',async({name,html,pageCount})=>{
    if(typeof html!=='string'||html.length>120*1024*1024||!Number.isInteger(pageCount)||pageCount<1)throw new Error('导出数据无效')
    const result=await dialog.showSaveDialog(main,{defaultPath:`${cleanName(name)}.pdf`,filters:[{name:'PDF 文档',extensions:['pdf']}]});if(result.canceled)return null
    const win=new BrowserWindow({show:false,width:1100,height:1300,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,partition:`export-${crypto.randomUUID()}`}})
    const tempDir=await fs.mkdtemp(path.join(app.getPath('temp'),'facet-export-')),source=path.join(tempDir,'index.html');await fs.writeFile(source,html,'utf8')
    const timer=setTimeout(()=>{if(!win.isDestroyed())win.destroy()},120000)
    try{
      win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
      win.webContents.session.webRequest.onBeforeRequest((details,cb)=>cb({cancel:!details.url.startsWith('data:')&&!details.url.startsWith('about:')&&!details.url.startsWith('file:')}))
      await win.loadFile(source)
      await win.webContents.executeJavaScript(`Promise.all([document.fonts.ready,...Array.from(document.images).map(i=>i.decode())]).then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))`)
      const count=await win.webContents.executeJavaScript(`document.querySelectorAll('.facet-page').length`)
      if(count!==pageCount)throw new Error('页面快照不完整，已停止导出')
      const pdf=await win.webContents.printToPDF({printBackground:true,preferCSSPageSize:true,scale:1,margins:{top:0,bottom:0,left:0,right:0},displayHeaderFooter:false})
      await atomicWrite(result.filePath,pdf);return {name:path.basename(result.filePath)}
    }finally{clearTimeout(timer);if(!win.isDestroyed())win.destroy();await fs.rm(tempDir,{recursive:true,force:true})}
  })
  register('link:open',async value=>{if(typeof value!=='string')return;const url=new URL(value);if(['https:','http:','mailto:'].includes(url.protocol))await shell.openExternal(url.href)})
  ipcMain.on('app:close-ready',event=>{
    if(event.sender!==main?.webContents || !closeRequested)return
    closing=true
    if(quitting)app.quit()
    else main.close()
  })
  ipcMain.on('app:close-cancel',event=>{
    if(event.sender!==main?.webContents)return
    closeRequested=false
    quitting=false
  })
}
function createWindow(){
  main=new BrowserWindow({width:1460,height:960,minWidth:900,minHeight:640,title:'Facet',backgroundColor:'#f5f4f0',titleBarStyle:process.platform==='darwin'?'hiddenInset':'default',autoHideMenuBar:process.platform!=='darwin',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false}})
  main.webContents.on('did-navigate',()=>slides.clear())
  // Only the local, scriptless presenter surface may share the opener.
  main.webContents.setWindowOpenHandler(({url,frameName})=>{
    if(url!=='about:blank' || frameName!=='facet-presenter')return {action:'deny'}
    return {action:'allow',overrideBrowserWindowOptions:{
      title:'Facet · 演讲者视图',autoHideMenuBar:true,minWidth:600,minHeight:460,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
    }}
  })
  main.webContents.on('did-create-window',child=>{
    child.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    child.webContents.on('will-navigate',e=>e.preventDefault())
  })
  main.webContents.on('will-navigate',e=>e.preventDefault())
  const dev=process.env.FACET_DEV_URL
  if(!app.isPackaged&&dev&&/^http:\/\/127\.0\.0\.1:\d+$/.test(dev)) main.loadURL(dev);else main.loadFile(path.join(__dirname,'../dist/index.html'))
  main.on('close',e=>{if(!closing){e.preventDefault();if(!closeRequested){closeRequested=true;main.webContents.send('app:closing')}}})
  main.webContents.on('context-menu',(_event,params)=>{
    if(params.isEditable) Menu.buildFromTemplate([
      {role:'cut',label:'剪切'},{role:'copy',label:'复制'},{role:'paste',label:'粘贴'},
      {role:'pasteAndMatchStyle',label:'粘贴为纯文本'},{role:'selectAll',label:'全选'},
    ]).popup({window:main})
  })
  main.on('closed',()=>{slides.clear();main=null})
}
function showWindow(){
  if(!main){closing=false;closeRequested=false;createWindow()}
  if(main.isMinimized()) main.restore()
  main.focus()
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance',()=>{if(app.isReady())showWindow()})
  app.whenReady().then(()=>{
    setupIPC()
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      {label:'Facet',submenu:[{role:'about'},{
        label:'设置…',accelerator:'CmdOrCtrl+,',click:()=>{
          showWindow()
          const show=()=>main?.webContents.send('library:settings')
          if (main.webContents.isLoading()) main.webContents.once('did-finish-load',show)
          else show()
        },
      },{
        label:'检查更新…',click:()=>{
          showWindow()
          const check=()=>main?.webContents.send('updates:show')
          if (main.webContents.isLoading()) main.webContents.once('did-finish-load',check)
          else check()
        },
      },{type:'separator'},{role:'quit'}]},
      {label:'编辑',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'selectAll'}]},
      {label:'窗口',submenu:[{role:'minimize'},{role:'zoom'}]},
    ]))
    createWindow()
    app.on('activate',showWindow)
  })
  app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit()})
}
