// All editable export formats measure the 1200 × 675 slide at 90 px/in.
export function geometry(el:Element,root:DOMRect) {
  const r=el.getBoundingClientRect()
  return {x:(r.left-root.left)/90,y:(r.top-root.top)/90,w:r.width/90,h:r.height/90}
}
// Column headings have their own shaded, padded box. Place the editable
// text inside it, leaving the shading and rules in the slide artwork.
export function textGeometry(el:HTMLElement,root:DOMRect) {
  const rect=geometry(el,root)
  if(!el.matches('h3')) return rect
  const s=getComputedStyle(el)
  const scale=(Number(el.closest<HTMLElement>('.sd-block-body')?.style.zoom)||1)/90
  const [l,r,t,b]=[s.paddingLeft,s.paddingRight,s.paddingTop,s.paddingBottom].map(v=>parseFloat(v)*scale)
  return {x:rect.x+l,y:rect.y+t,w:rect.w-l-r,h:rect.h-t-b}
}
export function hideOverlay(el:HTMLElement) {
  if(el.matches('h3') && !el.querySelector('.katex')) el.style.webkitTextFillColor='transparent'
  else el.style.opacity='0'
}
// Export only the visible crop. A recipient cannot uncover discarded pixels
// in the PPTX by resetting a crop in PowerPoint.
export function visibleImage(image:HTMLImageElement,root:DOMRect) {
  const crop=image.closest('.sd-crop-fit')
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
  return {...frame,data:canvas.toDataURL(),altText:image.alt}
}
