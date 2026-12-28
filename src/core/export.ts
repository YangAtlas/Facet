export function download(bytes:Uint8Array,name:string,mime:string){const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:mime}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}

export async function snapshotStyles(){
  let css=Array.from(document.styleSheets).map(sheet=>{try{return Array.from(sheet.cssRules).map(x=>x.cssText).join('\n')}catch{return ''}}).join('\n')
  // Vite development serves fonts as URLs; packages inline them in production.
  const urls=[...new Set(Array.from(css.matchAll(/url\(["']?([^)'"\s]+)["']?\)/g)).map(m=>m[1]).filter(x=>!x.startsWith('data:')&&!x.startsWith('#')))]
  for(const url of urls){const response=await fetch(new URL(url,document.baseURI));if(!response.ok)throw new Error('字体资源加载失败，无法导出');const blob=await response.blob();const data=await new Promise<string>(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result as string);r.readAsDataURL(blob)});css=css.split(url).join(data)}
  return css
}
