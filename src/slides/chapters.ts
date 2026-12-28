import {composePages, patch, slice, type Deck} from './markdown'

export function sections(deck:Deck) {
  const groups:{name:string;ids:number[]}[]=[]
  deck.pages.forEach((page,i)=>{
    if (groups.at(-1)?.name!==page.section) groups.push({name:page.section,ids:[]})
    groups.at(-1)!.ids.push(i)
  })
  return groups
}

// Only rewrite chapter headings where the original one no longer describes
// the page. A moved or deleted chapter opener must not orphan its successors.
export function orderedPages(deck:Deck,order:number[],index:number,names=new Map<number,string>()) {
  let previous=''
  const list=order.map(i=>{
    const page=deck.pages[i]
    let raw=slice(deck.source,page)
    const name=names.get(i) ?? page.section
    if (page.chapter && page.section!==name) {
      const {start,end}=page.chapter
      raw=patch(raw,{start:start-page.start,end:end-page.start},(deck.source[start-1]==='#'?' ':'')+name)
    } else if (!page.chapter && name!==previous) raw=(name?'# '+name:'#')+deck.eol+raw
    previous=name
    return raw
  })
  return composePages(deck,list,index)
}

export function renameSection(deck:Deck,ids:number[],name:string) {
  const order=deck.pages.map((_,i)=>i)
  return orderedPages(deck,order,ids[0],new Map(ids.map(i=>[i,name.replace(/[\r\n]/g,' ')])))
}

export function moveSection(deck:Deck,n:number,direction:1|-1) {
  const groups=sections(deck)
  const group=groups[n]
  if (!group || !groups[n+direction]) return
  groups.splice(n,1)
  groups.splice(n+direction,0,group)
  const order=groups.flatMap(g=>g.ids)
  return orderedPages(deck,order,order.indexOf(group.ids[0]))
}

export function adjacent(deck:Deck,index:number,direction:1|-1) {
  for (let i=index+direction;deck.pages[i];i+=direction) {
    if (!deck.pages[i].options?.backup) return i
  }
  return -1
}
