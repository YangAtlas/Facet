import PptxGenJS from 'pptxgenjs'
import {getFontEmbedCSS,toPng} from 'html-to-image'
import JSZip from 'jszip'
import type {Deck} from './markdown'
import type {Assets} from './assets'
import {renderPages,validateSlides,type Output} from './pdf'
import {deliver} from './deliver'

// Facet's physical slide is 1200 × 675. The PowerPoint wide layout is
// 13 1/3 × 7 1/2 inches, so 90 canvas pixels correspond to one inch.
const inch=90
function color(css:string) {
  return (css.match(/\d+/g)||[]).slice(0,3).map(x=>Number(x).toString(16).padStart(2,'0')).join('') || '192D47'
}
function geometry(el:Element,root:DOMRect) {
  const r=el.getBoundingClientRect()
  return {x:(r.left-root.left)/inch,y:(r.top-root.top)/inch,w:r.width/inch,h:r.height/inch}
}
function typeface(el:Element) {
  const s=getComputedStyle(el)
  const zoom=el.closest<HTMLElement>('.sd-block-body')?.style.zoom
  return {color:color(s.color),bold:parseInt(s.fontWeight)>=600,italic:s.fontStyle==='italic',
    fontFace:/[\p{Script=Han}，。！？、]/u.test(el.textContent || '')?
      (s.fontFamily.includes('FacetHei')?'Microsoft YaHei':'SimSun'):s.fontFamily.split(',')[0].replace(/["']/g,''),
    fontSize:parseFloat(s.fontSize)*(Number(zoom)||1)*72/inch}
}
function nativeTable(table:HTMLTableElement,root:DOMRect,slide:PptxGenJS.Slide) {
  const rows=Array.from(table.rows)
  const line:PptxGenJS.BorderProps={type:'solid',color:'213E60',pt:1}
  const empty:PptxGenJS.BorderProps={type:'none',pt:0}
  const cells:PptxGenJS.TableRow[]=rows.map((row,i)=>Array.from(row.cells,cell=>({
    text:cell.innerText,options:{
      ...typeface(cell),bold:!!cell.querySelector('strong') || typeface(cell).bold,
      underline:cell.dataset.rank==='second'?{style:'sng'}:undefined,
      border:[i===0?line:empty,empty,i===0 || i===rows.length-1?line:empty,empty],
      align:getComputedStyle(cell).textAlign==='right'?'right':'left',
    }
  })))
  slide.addTable(cells,{...geometry(table,root),autoPage:false,margin:[0,.10,0,.10],valign:'middle',
    colW:Array.from(rows[0].cells,c=>c.getBoundingClientRect().width/inch),rowH:rows.map(r=>r.getBoundingClientRect().height/inch)})
}

// Export only the visible crop. A recipient cannot uncover discarded pixels
// in the PPTX by resetting a crop in PowerPoint.
function nativeImage(image:HTMLImageElement,root:DOMRect,slide:PptxGenJS.Slide) {
  const crop=image.closest('.sd-cropped')
  const frame=geometry(crop||image,root)
  const original=geometry(image,root)
  const srcW=image.naturalWidth,srcH=image.naturalHeight
  let sx=0,sy=0,sw=srcW,sh=srcH
  if(crop) {
    sx=(frame.x-original.x)*srcW/original.w
    sy=(frame.y-original.y)*srcH/original.h
    sw=frame.w*srcW/original.w
    sh=frame.h*srcH/original.h
  } else if (getComputedStyle(image).objectFit==='cover') {
    const scale=Math.max(frame.w/srcW,frame.h/srcH)
    sw=frame.w/scale;sh=frame.h/scale;sx=(srcW-sw)/2;sy=(srcH-sh)/2
  } else {
    const scale=Math.min(frame.w/srcW,frame.h/srcH)
    frame.x+=(frame.w-srcW*scale)/2;frame.y+=(frame.h-srcH*scale)/2
    frame.w=srcW*scale;frame.h=srcH*scale
  }
  const canvas=document.createElement('canvas')
  const ratio=Math.min(1,3200/Math.max(sw,sh))
  canvas.width=Math.max(1,Math.round(sw*ratio));canvas.height=Math.max(1,Math.round(sh*ratio))
  canvas.getContext('2d')!.drawImage(image,sx,sy,sw,sh,0,0,canvas.width,canvas.height)
  slide.addImage({...frame,data:canvas.toDataURL(),altText:image.alt})
}

function textBox(el:HTMLElement,root:DOMRect,slide:PptxGenJS.Slide,ids:number[]) {
  const style=getComputedStyle(el)
  const rect=geometry(el,root)
  const runs:PptxGenJS.TextProps[]=[]
  if (el.matches('li')) {
    const list=el.parentElement!
    runs.push({text:list.tagName==='OL'?((list as HTMLOListElement).start+Array.from(list.children).indexOf(el))+'. ':'• '})
    rect.x-=.23;rect.w+=.23
  }
  if(el.matches('.sd-figure figcaption:not([data-letter])')) {
    const figures=el.closest('.sd-slide')!.querySelectorAll('.sd-figure')
    runs.push({text:'图 '+(Array.from(figures).indexOf(el.parentElement!)+1)+'　'})
  }
  function visit(node:Node) {
    if (node.nodeType===Node.TEXT_NODE) {
      const parent=node.parentElement!
      const href=parent.closest('a')?.getAttribute('href')
      const dest=href?.startsWith('#slide-')?ids.indexOf(+href.slice(7)-1)+1:0
      const hyperlink=dest?{slide:dest}:href && /^(https?:\/\/|mailto:)/i.test(href)?{url:href}:undefined
      runs.push({text:(node.nodeValue||'').replace(/\s+/g,' '),options:{...typeface(parent),hyperlink}})
    } else if(node.nodeName==='BR') runs.push({text:'\n'})
    else node.childNodes.forEach(visit)
  }
  visit(el)
  if(!runs.length) return
  const align=style.textAlign==='center'?'center':style.textAlign==='right'?'right':'left'
  slide.addText(runs,{...rect,...typeface(el),margin:0,paraSpaceAfter:0,paraSpaceBefore:0,
    align,valign:'middle',fit:'shrink',wrap:true,objectName:el.innerText.trim().slice(0,48)})
}

const nativeSelectors=['.sd-heading h2','.sd-block p','.sd-block h3','.sd-block li','.sd-figure figcaption',
  '.sd-figure small','.sd-grid-caption','.sd-citation','.sd-byline > *','.sd-page-footer > span',
  '.sd-page-top > div','.sd-block table','.sd-block img','.sd-emblem'].join(',')
async function pageToPowerPoint(el:HTMLElement,slide:PptxGenJS.Slide,ids:number[],fonts:string) {
  const root=el.getBoundingClientRect()
  const overlays:Array<()=>void>=[]
  // Preserve rules, icons, mathematics and complex illustrations together
  // on the underlying artwork. Remove the editable objects from that image.
  for(const node of el.querySelectorAll<HTMLElement>(nativeSelectors)) {
    if (!node.offsetWidth || !node.offsetHeight || node.closest('[data-native],.sd-trend,.sd-snippet')) continue
    if (node.querySelector('.katex,svg,i,img,ul,ol') || node.closest('.katex')) continue
    if (node instanceof HTMLImageElement) overlays.push(()=>nativeImage(node,root,slide))
    else if (node instanceof HTMLTableElement) overlays.push(()=>nativeTable(node,root,slide))
    else if (node.innerText.trim()) overlays.push(()=>textBox(node,root,slide,ids))
    else continue
    node.dataset.native='true'
    node.style.opacity='0'
  }
  const art=await toPng(el,{pixelRatio:1.5,fontEmbedCSS:fonts,style:{position:'relative',transform:'none'}})
  slide.background={data:art}
  overlays.forEach(add=>add())
}
export async function exportVisual(deck:Deck,images:Assets,mode:'png'|'pptx',output:Output,progress:(n:number)=>void) {
  const name=deck.title || '学术演示'
  const {ids}=output
  return renderPages(deck,images,{ids},async({main,sheets})=>{
    validateSlides(sheets,ids)
    const fonts=await getFontEmbedCSS(main)
    const pptx=new PptxGenJS()
    pptx.layout='LAYOUT_WIDE'
    pptx.title=name
    pptx.author=deck.meta.author || 'Facet'
    const zip=new JSZip()
    for(const [n,sheet] of sheets.entries()) {
      progress(n+1)
      const article=sheet.querySelector<HTMLElement>('.sd-slide')!
      // html-to-image deep-clones inline SVG, skipping computed styles on
      // descendants. Resolve theme colours and labels on the export copy.
      for (const item of article.querySelectorAll<SVGElement>('.sd-trend svg :is(polyline,circle,text)')) {
        const style=getComputedStyle(item)
        item.style.stroke=style.stroke
        item.style.fill=style.fill
        item.style.fontSize=style.fontSize
        item.style.fontWeight=style.fontWeight
      }
      if(mode==='pptx') {
        const slide=pptx.addSlide()
        await pageToPowerPoint(article,slide,ids,fonts)
        const notes=deck.pages[ids[n]].options?.notes
        if (output.notes && notes) slide.addNotes(notes)
      } else {
        const png=await toPng(article,{pixelRatio:2,fontEmbedCSS:fonts,style:{position:'relative',transform:'none'}})
        const bytes=Uint8Array.from(atob(png.split(',')[1]),c=>c.charCodeAt(0))
        const pageName=name+'-'+String(ids[n]+1).padStart(3,'0')
        if(ids.length===1) return deliver(pageName,'png',bytes)
        zip.file('slide-'+String(ids[n]+1).padStart(3,'0')+'.png',bytes)
      }
    }
    if (mode==='png') return deliver(name,'zip',await zip.generateAsync({type:'uint8array'}))
    const data=await pptx.write({outputType:'arraybuffer',compression:true}) as ArrayBuffer
    return deliver(name,'pptx',new Uint8Array(data))
  })
}
