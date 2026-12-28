import {download} from '../core/export'

const formats={
  pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  png:'image/png', json:'application/json', zip:'application/zip',
}
export async function deliver(name:string,type:keyof typeof formats,bytes:Uint8Array) {
  if (window.facetDesktop) {
    const result=await window.facetDesktop.exportFile({name,type,bytes})
    if (result && 'error' in result) throw new Error(result.error)
    return result?.name
  }
  const file=name.replace(/[\\/:*?"<>|]/g,'_')+'.'+type
  download(bytes,file,formats[type])
  return file
}
