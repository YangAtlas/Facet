import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { snapshotStyles } from '../core/export'
import { Slide } from './Slide'
import { fitBlock, contentOverflows } from './Block'
import type { Deck } from './markdown'
import type { Assets } from './assets'

const printStyles = `
  @page { size: 320mm 180mm; margin: 0 }
  html, body { margin: 0; background: white; print-color-adjust: exact; -webkit-print-color-adjust: exact }
  .sd-app.sd-print { display: block; height: auto; width: 320mm }
  .sd-print .facet-page {
    display: block; padding: 0; margin: 0; height: 179.99mm; width: 320mm;
    overflow: hidden; box-shadow: none; break-inside: avoid; break-after: page;
  }
  .sd-print .facet-page:last-child { break-after: auto }
  .sd-print .sd-slide { transform: scale(${320 * 96 / 25.4 / 1200}) !important }
`

// Render read-only slides at full size, independent of which editor view is open.
async function snapshot(deck: Deck, images:Assets) {
  if (deck.issue) throw new Error(deck.issue)
  const host = document.createElement('div')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:1200px;visibility:hidden'
  document.body.append(host)
  const root = createRoot(host)
  try {
    flushSync(() => root.render(<main className="sd-app sd-print" style={{display:'block',height:'auto'}}>
      {deck.pages.map((_, i) => <section id={'slide-'+(i+1)} className="facet-page" key={i} style={{width:'1200px',height:'675px',padding:0}}>
        <Slide print deck={deck} index={i} images={images}/>
      </section>)}
    </main>))
    await document.fonts.ready
    await Promise.all(Array.from(host.querySelectorAll('img'),async image => {
      try { await image.decode() } catch { throw new Error('图片无法解码，请检查图片后重新导出。') }
    }))
    const main = host.querySelector('main')!
    main.querySelectorAll<HTMLElement>('.sd-block[data-height]').forEach(fitBlock)
    const sheets = main.querySelectorAll<HTMLElement>('.facet-page')
    if (sheets.length !== deck.pages.length) throw new Error('页面数量不符，已停止导出。')
    sheets.forEach((sheet, i) => {
      const body = sheet.querySelector<HTMLElement>('.sd-surface')!
      if (contentOverflows(body)) {
        throw new Error('第 ' + (i+1) + ' 页内容溢出，请精简或拆页后导出。')
      }
      if (body.querySelector('.sd-invalid, .sd-missing')) {
        throw new Error('请先检查第 ' + (i+1) + ' 页的公式、图表或图片引用。')
      }
      sheet.removeAttribute('style')
    })
    const css = await snapshotStyles()
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">` +
      '<style>' + css + printStyles + '</style></head><body>' + main.outerHTML + '</body></html>'
  } finally {
    root.unmount()
    host.remove()
  }
}

export async function exportSlides(deck: Deck, images:Assets) {
  const desktop = window.facetDesktop
  const preview = desktop ? null : window.open('', '_blank')
  if (!desktop && !preview) throw new Error('请允许打开打印窗口后重试。')
  try {
    const html = await snapshot(deck,images)
    const name = deck.title || '学术演示'
    if (desktop) {
      const result = await desktop.exportPDF({ name, html, pageCount:deck.pages.length })
      if (result?.error) throw new Error(result.error)
    } else if (preview) {
      preview.document.write(html)
      preview.document.close()
      preview.document.title = name
      await preview.document.fonts.ready
      await Promise.all(Array.from(preview.document.images,img => img.decode()))
      preview.focus()
      preview.print()
    }
  } catch (error) {
    preview?.close()
    throw error
  }
}
