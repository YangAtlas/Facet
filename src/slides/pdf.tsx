import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { snapshotStyles } from '../core/export'
import { Slide } from './Slide'
import { fitBlock, contentOverflows } from './Block'
import type { Deck } from './markdown'
import type { Assets } from './assets'

const printStyles = (notes:boolean)=>`
  @page { size: 320mm ${notes?260:180}mm; margin: 0 }
  html, body { margin: 0; background: white; print-color-adjust: exact; -webkit-print-color-adjust: exact }
  .sd-app.sd-print { display: block; height: auto; width: 320mm }
  .sd-print .facet-page {
    display: block; padding: 0; margin: 0; height: ${notes?259.99:179.99}mm; width: 320mm;
    overflow: hidden; box-shadow: none; break-inside: avoid; break-after: page;
  }
  .sd-print .facet-page:last-child { break-after: auto }
  .sd-print .sd-slide { transform: scale(${320 * 96 / 25.4 / 1200}) !important }
  .sd-print .sd-handout {padding:6mm 12mm;font:18px/1.5 FacetHei,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere}
`

export type Output={ids:number[];notes?:boolean}
export type Rendered={main:HTMLElement;sheets:HTMLElement[]}
export type Finding={index:number;text:string;fatal?:boolean}
export function inspect(sheets:HTMLElement[],ids:number[]):Finding[] {
  const problems:Finding[]=[]
  sheets.forEach((sheet,n)=>{
    const index=ids[n]
    function warn(text:string,fatal=false){problems.push({index,text,fatal})}
    const body=sheet.querySelector<HTMLElement>('.sd-surface')!
    if (!body.querySelector('h2')?.textContent?.trim()) warn('没有标题')
    if (contentOverflows(body)) warn('内容溢出，请精简或拆页后导出。',true)
    if (body.querySelector('.sd-invalid, .sd-missing, img[data-failed]')) warn('请检查公式、图表或图片引用。',true)
    if (sheet.querySelector('[data-broken]')) warn('页内链接没有目标页，或目标页不在导出范围内')
    const blocks=Array.from(body.querySelectorAll<HTMLElement>('.sd-block-body'))
    if(blocks.some(b=>parseFloat(getComputedStyle(b).fontSize)*parseFloat(getComputedStyle(b).zoom)<16)) warn('组件字号小于 16 像素，投影时可能难以辨认')
    const rects=blocks.map(b=>b.getBoundingClientRect())
    if(rects.some((a,i)=>rects.slice(i+1).some(b=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>3 &&
      Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>3))) warn('组件存在重叠，请确认是否需要保留')
  })
  return problems
}

// All output formats share the same 1200 × 675 read-only geometry.
// Original slide numbers and link anchors survive a partial export.
export async function renderPages<T>(deck:Deck,images:Assets,{ids,notes}:Output,run:(pages:Rendered)=>Promise<T>) {
  if (deck.issue) throw new Error(deck.issue)
  if (!ids.length) throw new Error('请选择至少一页。')
  const host=document.createElement('div')
  host.style.cssText='position:fixed;left:-20000px;top:0;width:1200px;pointer-events:none'
  host.setAttribute('aria-hidden','true')
  document.body.append(host)
  const root=createRoot(host)
  try {
    flushSync(()=>root.render(<main className="sd-app sd-print" style={{display:'block',height:'auto'}}>
      {ids.map(i=><section id={'slide-'+(i+1)} className="facet-page" key={i} style={{width:1200,height:notes?975:675,padding:0}}>
        <Slide print deck={deck} index={i} images={images} scope={ids}/>
        {notes && <div className="sd-handout">{deck.pages[i].options?.notes}</div>}
      </section>)}
    </main>))
    await document.fonts.ready
    await Promise.all(Array.from(host.querySelectorAll('img'),async image=>{
      try {await image.decode()} catch {image.dataset.failed='true'}
    }))
    const main=host.querySelector('main')!
    main.querySelectorAll<HTMLElement>('.sd-block[data-height]').forEach(fitBlock)
    const sheets=Array.from(main.querySelectorAll<HTMLElement>('.facet-page'))
    if(sheets.length!==ids.length) throw new Error('页面数量不符，已停止导出。')
    for(const link of main.querySelectorAll('a[href^="#slide-"]')) {
      if (!ids.includes(Number(link.getAttribute('href')!.slice(7))-1)) {
        link.removeAttribute('href')
        link.setAttribute('data-broken','true')
      }
    }
    return await run({main,sheets})
  } finally {
    root.unmount()
    host.remove()
  }
}

export function validateSlides(sheets:HTMLElement[],ids:number[]) {
  const error=inspect(sheets,ids).find(f=>f.fatal)
  if (error) throw new Error('第 '+(error.index+1)+' 页'+error.text)
}

export async function exportSlides(deck:Deck,images:Assets,output:Output={ids:deck.pages.map((_,i)=>i)}) {
  const desktop=window.facetDesktop
  const preview=desktop?null:window.open('','_blank')
  if (!desktop && !preview) throw new Error('请允许打开打印窗口后重试。')
  try {
    const html=await renderPages(deck,images,output,async({main,sheets})=>{
      validateSlides(sheets,output.ids)
      sheets.forEach((sheet,n)=>{
        if(output.notes && sheet.scrollHeight>sheet.clientHeight+1) throw new Error('第 '+(output.ids[n]+1)+' 页演讲备注过长，请精简后导出讲义。')
        sheet.removeAttribute('style')
      })
      const css=await snapshotStyles()
      return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">' +
        '<style>'+css+printStyles(!!output.notes)+'</style></head><body>'+main.outerHTML+'</body></html>'
    })
    const name=(deck.title || '学术演示')+(output.notes?' - 演讲讲义':'')
    if (desktop) {
      const result=await desktop.exportPDF({name,html,pageCount:output.ids.length})
      if(result?.error) throw new Error(result.error)
    } else if(preview) {
      preview.document.write(html)
      preview.document.close()
      preview.document.title=name
      await preview.document.fonts.ready
      await Promise.all(Array.from(preview.document.images,img=>img.decode()))
      preview.focus()
      preview.print()
    }
  } catch(error) {
    preview?.close()
    throw error
  }
}
