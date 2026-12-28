export {}
declare global {
  type UpdateState = {
    version:string
    phase:'idle'|'checking'|'current'|'available'|'downloading'|'ready'|'installing'|'error'
    next?:string
    progress?:number
    manual?:string
    message?:string
  }
  interface Window {
    facetDesktop?: {
      updates:{
        get():Promise<UpdateState>
        check():Promise<UpdateState>
        download():Promise<UpdateState>
        install():Promise<UpdateState>
        onChange(callback:(state:UpdateState)=>void):()=>void
        onShow(callback:()=>void):()=>void
      }
      openSlides():Promise<{name:string;source:string;token:string}|{error:string}|null>
      slideImages(value:{token:string;refs:string[]}):Promise<Record<string,string>>
      exportCollection(value:{name:string;bytes:Uint8Array}):Promise<{name:string}|{error:string}|null>
      saveSlides(value:{token?:string;source:string;name:string;images?:Record<string,string>}):Promise<{name:string;token:string}|{error:string}|{conflict:true}|null>
      exportPDF(value:{name:string;html:string;pageCount:number}):Promise<{error?:string;name?:string}|null>
      openExternal(url:string):Promise<void | {error:string}>
      onClose(callback:()=>void):()=>void;closeReady():void;cancelClose():void;
    };
  }
}
