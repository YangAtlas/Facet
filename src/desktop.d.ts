import type {DocumentEntry,FolderEntry} from './slides/library'
declare global {
  type LibraryLocation={path:string;custom:boolean;unavailable?:boolean}
  type LibraryChoice={path:string;id:string}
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
      library:{
        info():Promise<LibraryLocation>
        pick():Promise<LibraryChoice|null>
        reveal():Promise<void>
        begin(request:{id:string;count:number}):Promise<void>
        append(request:{id:string;item:FolderEntry}):Promise<void>
        finish(id:string):Promise<LibraryLocation>
        abort(id:string):Promise<void>
        read(request:{kind:'list'}):Promise<DocumentEntry[]>
        read(request:{kind:'entry';id:string}):Promise<DocumentEntry|undefined>
        read(request:{kind:'pictures';id:string}):Promise<Record<string,string>|undefined>
        write(batch:FolderEntry[]):Promise<void>
        onShow(callback:()=>void):()=>void
      }
      updates:{
        get():Promise<UpdateState>
        check():Promise<UpdateState>
        download():Promise<UpdateState>
        install():Promise<UpdateState>
        onChange(callback:(state:UpdateState)=>void):()=>void
        onShow(callback:()=>void):()=>void
      }
      openSlides():Promise<{name:string;source:string;token:string}|{error:string}|null>
      releaseSlides(token:string):Promise<void>
      slideImages(value:{token:string;refs:string[]}):Promise<Record<string,string>>
      exportCollection(value:{name:string;bytes:Uint8Array}):Promise<{name:string}|{error:string}|null>
      saveSlides(value:{token?:string;asCopy?:boolean;source:string;name:string;images?:Record<string,string>}):Promise<{name:string;token:string}|{error:string}|{conflict:true}|null>
      exportFile(value:{name:string;type:'pptx'|'png'|'json'|'zip';bytes:Uint8Array}):Promise<{name:string}|{error:string}|null>
      exportPDF(value:{name:string;html:string;pageCount:number}):Promise<{error?:string;name?:string}|null>
      openExternal(url:string):Promise<void | {error:string}>
      onClose(callback:()=>void):()=>void;closeReady():void;cancelClose():void;
    };
  }
}
