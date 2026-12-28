const {contextBridge,ipcRenderer}=require('electron')
const call=channel=>(...args)=>ipcRenderer.invoke(channel,...args)
const listen=channel=>callback=>{
  const handler=(_event,data)=>callback(data)
  ipcRenderer.on(channel,handler)
  return ()=>ipcRenderer.removeListener(channel,handler)
}
contextBridge.exposeInMainWorld('facetDesktop',{
  updates:{
    get:call('updates:get'),check:call('updates:check'),
    download:call('updates:download'),install:call('updates:install'),
    onChange:listen('updates:changed'),onShow:listen('updates:show'),
  },
  openSlides:call('slides:open'),saveSlides:call('slides:save'),slideImages:call('slides:images'),
  exportCollection:call('slides:collection'),
  exportPDF:call('export:pdf'),openExternal:call('link:open'),
  onClose:callback=>{const handler=()=>callback();ipcRenderer.on('app:closing',handler);return()=>ipcRenderer.removeListener('app:closing',handler)},
  closeReady:()=>ipcRenderer.send('app:close-ready'),cancelClose:()=>ipcRenderer.send('app:close-cancel'),
})
