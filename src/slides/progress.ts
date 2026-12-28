import type {SlideOptions} from './markdown'

// Use the actual rendered content so nested Markdown lists, inline formulas
// and component layouts cannot disagree with the number of steps.
export function revealSteps(root:HTMLElement,mode:SlideOptions['reveal'],step:number) {
  let count=0
  for (const block of root.querySelectorAll<HTMLElement>('.sd-block-body')) {
    const first=count++
    block.toggleAttribute('data-pending',!!mode && step<first)
    if (mode!=='items') continue
    const parts=block.querySelectorAll<HTMLElement>(
      'li, .sd-icon-list > div, .sd-cols > div, .sd-research > *, .sd-flow > div, .sd-derivation > *, .sd-analysis > *, .sd-pair > *, .sd-gallery > *')
    let started=false
    for (const part of parts) {
      // Nested lists or lists inside a column stay with their parent item.
      if (part.parentElement?.closest('li,.sd-icon-list > div,.sd-cols > div,.sd-research > *,.sd-flow > div,.sd-derivation > *,.sd-analysis > *')) continue
      if (started) count++
      started=true
      const pending=step<count-1
      part.toggleAttribute('data-pending',pending)
      if (part.previousElementSibling?.matches('.sd-flow > svg')) part.previousElementSibling.toggleAttribute('data-pending',pending)
    }
  }
  return mode ? Math.max(1,count) : 1
}
