import {parseDeck, type Frame, type Span} from './markdown'
import {blank, sample} from './templates'
import type {Assets} from './assets'
import type {DocumentEntry} from './library'

const draftKey='facet-slides-v2'
export type Current={source:string; name?:string; token?:string}
type Revision=Frame & {added?:Assets}
type History={past:Revision[]; future:Revision[]; key?:string; time:number}
type Bookmark={id:string; index:number; title:string}
export type Selection={kind:'pages'|'blocks';indices:number[];anchor:number}
export type View='画布'|'大纲'|'浏览'|'源码'
export type Session={
  id:string
  deck:ReturnType<typeof parseDeck>
  index:number
  images:Assets
  imageDirty:boolean
  file:Current
  view:View
  selection?:Selection
  editing?:Span
  focusField?:boolean
  panel:string
  // Only the active draft stores Markdown in localStorage. Other tabs are
  // short bookmarks into the library, with images loaded on first activation.
  bookmark?:Bookmark
  history:History
  storage:{created:number; draftTime?:number; saved?:{source:string;images:Assets}}
}

export function session(file:Current,images:Assets={},id:string=crypto.randomUUID(),index=0):Session {
  return {id,file,deck:parseDeck(file.source),index,images,imageDirty:false,view:'画布',panel:'组件',
    history:{past:[],future:[],time:0},storage:{created:Date.now()}}
}

export function librarySession(entry:DocumentEntry,images:Assets,index=0) {
  const tab=session({source:entry.source},images,entry.id,index)
  tab.storage={created:entry.created ?? entry.updated,saved:{source:entry.source,images}}
  return tab
}
export function tabTitle(tab:Session) {
  return tab.bookmark?.title || tab.deck.title.trim() || tab.deck.pages[0].title?.value || tab.file.name || '未命名演示'
}
export function restore() {
  try {
    const draft=JSON.parse(localStorage.getItem(draftKey) || 'null')
    if (typeof draft?.source==='string') {
      const id=String(draft.project || crypto.randomUUID())
      const current=session({source:draft.source},{},id,Number.isInteger(draft.index)?draft.index:0)
      if (Number.isFinite(draft.savedAt)) current.storage.draftTime=draft.savedAt
      if (draft.source!==sample) current.file={source:'\0'}
      const tabs=new Map<string,Session>()
      if (Array.isArray(draft.tabs)) for (const item of draft.tabs) {
        if (item?.id===id) tabs.set(id,current)
        else if (typeof item?.id==='string' && item.id && typeof item.title==='string' && Number.isInteger(item.index)) {
          const tab=session({source:item.template==='sample'?sample:blank},{},item.id,item.index)
          if (item.template!=='blank' && item.template!=='sample') tab.bookmark=item
          tabs.set(item.id,tab)
        }
      }
      tabs.set(id,current)
      return {tabs:[...tabs.values()],project:id,recover:!!draft.project}
    }
  } catch { /* Storage may be disabled. Explicit save remains available. */ }
  const current=session({source:sample})
  return {tabs:[current],project:current.id,recover:false}
}
export function persist(frame:Frame,project:string,tabs:Session[]) {
  try {
    const bookmarks=tabs.map(t=>{
      const template=t.bookmark || t.storage.saved || t.id===project ? undefined :
        t.deck.source===sample?'sample':t.deck.source===blank?'blank':undefined
      return {id:t.id,index:t.index,title:tabTitle(t),template}
    })
    localStorage.setItem(draftKey,JSON.stringify({...frame,project,tabs:bookmarks,savedAt:Date.now()}))
    return true
  } catch {return false}
}

export function push(stack:Revision[],frame:Revision) {
  stack.push(frame)
  let size=0
  for (let i=stack.length-1;i>=0;i--) {
    size+=stack[i].source.length
    if (i<stack.length-80 || size>8_000_000 && i<stack.length-1) {
      stack.splice(0,i+1)
      break
    }
  }
}
