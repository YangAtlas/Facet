// Positions always refer to the original UTF-16 string, including its BOM and line endings.
export type Span = { start: number; end: number }
export type Heading = Span & { value: string }
export type Citation={id:string;title:string;by:string;short:string}
export function validCitations(value:unknown):value is Citation[] {
  return Array.isArray(value) && value.every(c=>c && ['id','title','by','short'].every(k=>typeof c[k]==='string'))
}
export type Review={id:string;author:string;text:string;created:number;target?:string;resolved?:boolean}
function validReviews(value:unknown):value is Review[] {
  return Array.isArray(value) && value.every(r=>r && typeof r.id==='string' && typeof r.text==='string' &&
    typeof r.author==='string' && Number.isFinite(r.created) && (r.target===undefined || typeof r.target==='string') &&
    (r.resolved===undefined || typeof r.resolved==='boolean'))
}
export type SlideOptions = {citations?:Citation[]; comments?:Review[]; notes?:string; backup?:boolean; reveal?:'blocks'|'items'}
export type Page = Span & {
  options?:SlideOptions
  optionsLine?:Span
  chapter?: Heading
  title?: Heading
  section: string
  bodyStart: number
  blocks: Span[]
}
export type Deck = ReturnType<typeof parseDeck>
export type Frame = { source: string; index: number }
export type PageAction = 'insert' | 'copy' | 'remove' | 'move'
export type MetaKey = 'title' | 'author' | 'institute' | 'date' | 'theme' | 'category' | 'topic' | 'facetStyle'

type Line = Span & { text: string; next: number }
function linesOf(source: string) {
  const lines: Line[] = []
  let start = source.startsWith('\uFEFF') ? 1 : 0
  while (start < source.length) {
    const lf = source.indexOf('\n', start)
    const end = lf < 0 ? source.length : lf - Number(source[lf - 1] === '\r')
    const next = lf < 0 ? source.length : lf + 1
    lines.push({ start, end, next, text: source.slice(start, end) })
    start = next
  }
  return lines
}
const boundary = /^---[ \t]*$/
const blank = (s: string) => !s.trim()
const heading = (line: Line, mark: '#' | '##'): Heading | undefined => {
  const match = line.text.match(/^(#{1,2})([ \t]+|$)(.*)$/s)
  if (match?.[1] !== mark) return
  return { start: line.end - match[3].length, end: line.end, value: match[3] }
}

// A page delimiter or an empty line inside one of these blocks is literal content.
function guard() {
  let fence = '', math = '', comment = false, depth = 0
  function accept(text: string) {
    const s = text.trim()
    if (fence) {
      if (s.length >= fence.length && [...s].every(c => c === fence[0])) fence = ''
      return true
    }
    if (math) {
      if (s.endsWith(math)) math = ''
      return true
    }
    if (comment) {
      if (s.includes('-->')) comment = false
      return true
    }
    const open = text.match(/^ {0,3}(\x60{3,}|~{3,})/)
    if (open) fence = open[1]
    else if (s.startsWith('$$') || s.startsWith('\\[')) {
      const close = s.startsWith('$$') ? '$$' : '\\]'
      if (!s.slice(2).endsWith(close)) math = close
    } else if (s.includes('<!--')) comment = !s.slice(s.indexOf('<!--') + 4).includes('-->')
    else if (/^:::\s*[\w-]/.test(s)) depth++
    else if (depth && s === ':::') depth--
    else return depth > 0
    return true
  }
  return { accept, unfinished: () => !!(math || fence || comment || depth) }
}

export function parseDeck(source: string) {
  const lines = linesOf(source)
  const eol = source.match(/\r?\n/)?.[0] ?? '\n'
  const pages: Page[] = []
  const separators: Span[] = []
  let first = 0, issue = ''
  const meta:Record<MetaKey,string> = {title:'', theme:'academic', author:'', institute:'',date:'',category:'',topic:'',facetStyle:''}
  let start = source.startsWith('\uFEFF') ? 1 : 0
  // A leading separator without metadata is a valid empty first slide.
  const firstKey = lines[0] && boundary.test(lines[0].text)
    ? lines.slice(1).find(line => !blank(line.text) && !/^#(?:\s|$)/.test(line.text))
    : undefined
  if (firstKey && /^[\w.-]+\s*:/.test(firstKey.text)) {
    const close = lines.findIndex((line, i) => i > 0 && boundary.test(line.text))
    if (close < 0) issue = '文件头缺少结束行 ---，请在源码中补全。'
    else {
      first = close + 1
      start = lines[close].next
      for (const line of lines.slice(1,close)) {
        const match = /^(title|theme|author|date|institute|category|topic|facetStyle)\s*:\s*(.*)$/s.exec(line.text)
        if (!match) continue
        const key = match[1] as MetaKey
        const raw = match[2]
        meta[key] = raw.replace(/^(['"])(.*)\1$/s, '$2')
        if (raw.startsWith('"')) {
          try { meta[key] = JSON.parse(raw) } catch { /* Preserve unfamiliar YAML. */ }
        }
      }
    }
  }
  const headerEnd = start
  const state = guard()
  let section = '', chapter: Heading | undefined, pageTitle: Heading | undefined
  let options:SlideOptions|undefined, optionsLine:Span|undefined
  let blocks: Span[] = [], current: Span | undefined
  function finish(end: number) {
    pages.push({ start, end, chapter, title: pageTitle, section, blocks, options, optionsLine, bodyStart: blocks[0]?.start ?? end })
    options = optionsLine = undefined
    blocks = []
    current = chapter = pageTitle = undefined
  }
  for (let i = first; i < lines.length; i++) {
    const line = lines[i]
    // Recognise page settings only in the preamble. Code examples and
    // malformed or unknown comments remain ordinary Markdown.
    if (!blocks.length && !optionsLine) {
      const match=/^<!-- facet-slide: (\{.*\}) -->[ \t]*$/s.exec(line.text)
      if (match && !match[1].includes('-->')) {
        try {
          const value=JSON.parse(match[1])
          if ((value.notes===undefined || typeof value.notes==='string') &&
              (value.citations===undefined || validCitations(value.citations)) &&
              (value.comments===undefined || validReviews(value.comments)) &&
              (value.backup===undefined || typeof value.backup==='boolean') &&
              [undefined,'blocks','items'].includes(value.reveal)) {
            options=value
            optionsLine={start:line.start,end:line.next}
            continue
          }
        } catch { /* Keep malformed comments verbatim. */ }
      }
    }
    const protectedLine = state.accept(line.text)
    if (!protectedLine && boundary.test(line.text)) {
      finish(line.start)
      separators.push({ start: line.start, end: line.next })
      start = line.next
      continue
    }
    if (!protectedLine && blank(line.text)) { current = undefined; continue }
    if (!protectedLine && !blocks.length && !pageTitle) {
      if (!chapter && (chapter = heading(line, '#'))) { section = chapter.value; continue }
      if ((pageTitle = heading(line, '##'))) continue
    }
    if (!current) {
      current = { start: line.start, end: line.end }
      blocks.push(current)
    } else current.end = line.end
  }
  finish(source.length)
  if (state.unfinished()) issue = '代码、公式、注释或组件尚未闭合。请在源码中检查后再调整页面。'
  return { source, eol, pages, separators, headerEnd, title:meta.title, meta, issue }
}

export const slice = (source: string, part: Span) => source.slice(part.start, part.end)
export const patch = (source: string, part: Span, value: string) =>
  source.slice(0, part.start) + value + source.slice(part.end)
export const normalizeEol = (value: string, eol: string) => value.replace(/\r?\n/g, eol)

// Textareas expose LF even if individual lines of an imported document use CRLF.
export function originalOffset(source: string, cursor: number) {
  let next = 0, offset = cursor
  while ((next = source.indexOf('\r\n', next)) !== -1 && next < offset) {
    offset++
    next += 2
  }
  return offset
}

export function textareaEdit(source: string, value: string, eol: string) {
  if (!source.includes('\r\n')) return normalizeEol(value, eol)
  const previous = normalizeEol(source, '\n')
  let left = 0, a = previous.length, b = value.length
  while (left < a && left < b && previous[left] === value[left]) left++
  while (a > left && b > left && previous[a-1] === value[b-1]) { a--; b-- }
  return source.slice(0, originalOffset(source,left)) + normalizeEol(value.slice(left,b), eol)
    + source.slice(originalOffset(source,a))
}

export function setName(deck: Deck, value: string) {
  const cover = deck.pages[0]
  if (linkedCover(deck)) deck = parseDeck(setHeading(deck,cover,'title',value))
  return setMeta(deck, 'title', value)
}

export function linkedCover(deck:Deck) {
  const first = deck.pages[0]
  return first.title?.value === deck.title && first.blocks.some(b=>slice(deck.source,b).startsWith('::: cover'))
}

// Pasted U+2028 and U+2029 are valid JSON, but older readers interpreted
// them as line breaks, exposing the slide settings as ordinary content.
function inlineJSON(value:string|SlideOptions) {
  return JSON.stringify(value).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')
}
export function setMeta(deck:Deck,key:MetaKey,value:string) {
  const { source, headerEnd, eol } = deck
  const name = key + ': ' + inlineJSON(value)
  const front = source.slice(0, headerEnd)
  const field = new RegExp('^'+key+'[ \\t]*:[^\\r\\n]*$', 'm')
  if (front.trim()) {
    if (field.test(front)) {
      return front.replace(field, () => name) + source.slice(headerEnd)
    }
    const at = front.indexOf('\n') + 1
    return source.slice(0, at) + name + eol + source.slice(at)
  }
  return front + ['---', name, 'aspect-ratio: "16:9"', '---', '', ''].join(eol) + source.slice(headerEnd)
}

export function setHeading(deck: Deck, page: Page, kind: 'chapter' | 'title', value: string) {
  const previous = page[kind]
  const { source, eol } = deck
  const mark = kind === 'chapter' ? '#' : '##'
  const line = value.replace(/[\r\n]+/g, ' ')
  if (previous) {
    const space = source[previous.start - 1] === '#' ? ' ' : ''
    return patch(source, previous, space + line)
  }
  const at = kind === 'chapter' ? page.start : page.bodyStart
  const prefix = at > 0 && !['\n', '\uFEFF'].includes(source[at - 1]) ? eol : ''
  return source.slice(0, at) + prefix + mark + ' ' + line + eol + source.slice(at)
}

export function pageAction(deck: Deck, index: number, action: PageAction, target = index): Frame {
  const { pages, eol, source } = deck
  const list = pages.map(p => slice(source, p))
  if (deck.issue || !pages[index] || !pages[target]) return { source, index }
  if (action === 'move') {
    if (target === index) return { source, index }
    list.splice(target, 0, ...list.splice(index, 1))
    index = target
  } else if (action === 'remove') {
    if (list.length === 1) return { source, index }
    list.splice(index, 1)
    index = Math.min(list.length - 1, index)
  } else {
    const raw = action === 'copy' ? list[index] : eol + '## ' + eol + eol
    list.splice(index + 1, 0, raw)
    index++
  }
  return composePages(deck,list,index)
}

export function composePages(deck:Deck,list:string[],index:number):Frame {
  const {source,eol,separators}=deck
  let text = source.slice(0, deck.headerEnd)
  if (text && text !== '\uFEFF' && !text.endsWith('\n')) text += eol
  list.forEach((raw, i) => {
    if (i) {
      if (!text.endsWith('\n') && text !== '\uFEFF' && text) text += eol
      const sep = separators[i - 1]
      text += sep ? slice(source, sep) : '---' + eol
      if (!text.endsWith('\n')) text += eol
    }
    text += raw
  })
  return { source: text, index }
}

export function appendBlock(deck: Deck, page: Page, value: string) {
  const { source, eol } = deck
  const before = source.slice(0, page.end)
  const insert = (before && !before.endsWith('\n') ? eol : '') + eol
  const start = before.length + insert.length
  const text = normalizeEol(value, eol)
  return {
    source: before + insert + text + eol + source.slice(page.end),
    span: { start, end: start + text.length },
  }
}

export function pageAt(deck: Deck, cursor: number) {
  const index = deck.pages.findIndex(page => page.end >= cursor)
  return index === -1 ? deck.pages.length - 1 : index
}

// Apply in descending source order so that one batch is a single undo frame.
export function setSlideOptions(deck:Deck,indices:number[],changes:SlideOptions) {
  if (deck.issue) return deck.source
  let source=deck.source
  for (const i of [...new Set(indices)].sort((a,b)=>b-a)) {
    const page=deck.pages[i]
    if (!page) continue
    const settings={...page.options,...changes}
    if (!settings.notes) delete settings.notes
    if (!settings.backup) delete settings.backup
    const json=inlineJSON(settings).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/--/g,'\\u002d\\u002d')
    const marker=json==='{}'?'':'<!-- facet-slide: '+json+' -->'
    if (page.optionsLine) {
      const end=slice(source,page.optionsLine).match(/\r?\n$/)?.[0] ?? ''
      source=patch(source,page.optionsLine,marker && marker+end)
    } else if (marker) {
      const pos=page.bodyStart
      const prefix=pos && !['\n','\uFEFF'].includes(source[pos-1]) ? deck.eol : ''
      source=source.slice(0,pos)+prefix+marker+deck.eol+source.slice(pos)
    }
  }
  return source
}
