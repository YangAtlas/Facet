const {contextBridge,ipcRenderer}=require('electron')
const call=channel=>(...args)=>ipcRenderer.invoke(channel,...args)
const listen=channel=>callback=>{
  const handler=(_event,data)=>callback(data)
  ipcRenderer.on(channel,handler)
  return ()=>ipcRenderer.removeListener(channel,handler)
}
const libraryCall=name=>async arg=>{
  const value=await ipcRenderer.invoke('library:'+name,arg)
  if(value?.error) throw new Error(value.error)
  return value
}
contextBridge.exposeInMainWorld('facetDesktop',{
  library:{
    info:libraryCall('info'),pick:libraryCall('pick'),reveal:libraryCall('reveal'),
    begin:libraryCall('begin'),append:libraryCall('append'),finish:libraryCall('finish'),
    abort:libraryCall('abort'),read:libraryCall('read'),write:libraryCall('write'),
    onShow:listen('library:settings'),
  },
  updates:{
    get:call('updates:get'),check:call('updates:check'),
    download:call('updates:download'),install:call('updates:install'),
    onChange:listen('updates:changed'),onShow:listen('updates:show'),
  },
  openSlides:call('slides:open'),releaseSlides:call('slides:release'),saveSlides:call('slides:save'),slideImages:call('slides:images'),
  exportCollection:call('slides:collection'),
  exportFile:call('export:file'),exportPDF:call('export:pdf'),openExternal:call('link:open'),
  onClose:callback=>{const handler=()=>callback();ipcRenderer.on('app:closing',handler);return()=>ipcRenderer.removeListener('app:closing',handler)},
  closeReady:()=>ipcRenderer.send('app:close-ready'),cancelClose:()=>ipcRenderer.send('app:close-cancel'),
})
