import {toPng} from 'html-to-image'
import type JSZip from 'jszip'
import {geometry,hideOverlay,textGeometry,visibleImage} from './exportGeometry'

export const instructions='Facet · LaTeX Beamer\n\n解压后在项目目录运行两次 xelatex -no-shell-escape main.tex。\n需要安装 ctex、Fandol、Latin Modern、TikZ、adjustbox 和 booktabs（可使用完整 TeX Live）。\nmain.tex 保留可编辑文字、简单公式和表格。assets 存放图像与其余装饰。布局单位为毫米，坐标从左上角计算。\n不含演讲备注与批注。'

const escape:Record<string,string>={
  '\\':'\\textbackslash{}','~':'\\textasciitilde{}','^':'\\textasciicircum{}',
  '<':'\\textless{}','>':'\\textgreater{}','|':'\\textbar{}',
}
export function texText(text:string) {
  return text.replace(/[\x00-\x1f\x7f]/g,' ').replace(/[\\{}%#&$^_~<>|]/g,c=>escape[c]||'\\'+c)
}

// Reuse only a small, explicitly supported subset of KaTeX source.
// Other mathematics stays in the rendered artwork, never executable TeX.
const commands=new Set(('alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho sigma tau upsilon phi varphi chi psi omega '+
  'Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega frac dfrac tfrac sqrt sum prod int iint oint lim min max log ln exp sin cos tan '+
  'infty cdot dots ldots cdots times div pm mp approx sim simeq equiv neq le ge leq geq ll gg propto in notin subset subseteq '+
  'mathbb mathbf mathrm mathcal mathit operatorname text left right big Big bigg Bigg langle rangle lvert rvert lVert rVert '+
  'hat tilde bar dot ddot overline underline vec partial nabla emptyset forall exists to rightarrow leftarrow mapsto Rightarrow '+
  'top bot perp ast circ otimes oplus cap cup mid vert Vert quad qquad displaystyle').split(' '))
export function editableMath(value:string) {
  if (!value || /[\x00-\x1f#$&~]|\^\^|[^\x20-\x7e\u3400-\u9fff]/.test(value)) return false
  let level=0
  for(let i=0;i<value.length;i++){
    if(value[i]==='\\'){
      const cmd=/^\\([a-zA-Z]+|[!,;: {}|%])/.exec(value.slice(i))
      if(!cmd || (cmd[1].length>1 || /[a-zA-Z]/.test(cmd[1])) && !commands.has(cmd[1])) return false
      i+=cmd[1].length
    } else if(value[i]==='%') return false
    else if(value[i]==='{') level++
    else if(value[i]==='}' && --level<0) return false
  }
  return level===0
}

function content(node:Node):string|undefined {
  if(node.nodeType===Node.TEXT_NODE) return texText(node.textContent||'')
  if(!(node instanceof HTMLElement)) return
  if(node.matches('.katex')){
    const source=node.querySelector('annotation')?.textContent?.trim()||''
    return editableMath(source)?'\\(\\displaystyle '+source+'\\)':undefined
  }
  if(node.matches('br')) return '\\newline{}'
  if(node.matches('img,i,pre,code,mark,.sd-badge,.sd-trend,ul,ol')) return
  const runs=Array.from(node.childNodes,content)
  if(runs.some(r=>r===undefined)) return
  const text=runs.join('')
  if(node.matches('b,strong') || node.dataset.rank==='best') return '\\textbf{'+text+'}'
  if(node.matches('em')) return '\\emph{'+text+'}'
  if(node.dataset.rank==='second') return '\\underline{'+text+'}'
  if(node.matches('a')) {
    const target=/^#slide-(\d+)$/.exec(node.getAttribute('href')||'')
    if(target) return '\\hyperlink{facet'+target[1]+'}{'+text+'}'
  }
  return text
}

function tableBody(table:HTMLTableElement) {
  const lines:string[]=[]
  const format=Array.from(table.rows[0].cells,cell=>{
    const width=cell.offsetWidth/table.offsetWidth
    const align=getComputedStyle(cell).textAlign==='right'?'raggedleft':'raggedright'
    return '>{\\'+align+'\\arraybackslash}p{\\dimexpr'+(width*.99).toFixed(4)+'\\linewidth-2\\tabcolsep\\relax}'
  }).join('')
  for(const row of table.rows) {
    const values=Array.from(row.cells,content)
    if(values.some(v=>v===undefined)) return
    lines.push(values.join(' & ')+' \\\\'+(row.rowIndex===0?' \\midrule':''))
  }
  return ['\\setlength{\\tabcolsep}{1mm}\\begin{tabular}{'+format+'}','\\toprule',...lines,'\\bottomrule','\\end{tabular}'].join('\n')
}

function mm(inches:number){return (inches*12).toFixed(3)}
function box(r:ReturnType<typeof geometry>) {
  return [r.x,r.y,r.w,r.h].map(n=>'{'+mm(n)+'}').join('')
}
function textBox(el:HTMLElement,root:DOMRect) {
  const rect=textGeometry(el,root)
  const table=el instanceof HTMLTableElement
  let text=table?tableBody(el):content(el)
  if(!text?.trim()) return
  if(el.matches('.sd-page-top>div,.sd-page-footer>span')) text='\\mbox{'+text+'}'
  if(el.matches('li')) {
    const list=el.parentElement!
    const label=list instanceof HTMLOListElement?list.start+Array.from(list.children).indexOf(el)+'.':'\\textbullet{}'
    text='\\leavevmode\\llap{'+label+'\\enspace}'+text
  }
  if(el.matches('.sd-figure figcaption:not([data-letter])')){
    const figures=el.closest('.sd-slide')!.querySelectorAll('.sd-figure')
    text='图 '+(Array.from(figures).indexOf(el.parentElement!)+1)+'\\quad '+text
  }
  const style=getComputedStyle(table?el.rows[0].cells[0]:el)
  const color=(style.color.match(/\d+/g)||[]).slice(0,3).join(',')
  const zoom=Number(el.closest<HTMLElement>('.sd-block-body')?.style.zoom)||1
  const size=(parseFloat(style.fontSize)*zoom*160/1200*72/25.4).toFixed(2)
  const align=style.textAlign==='center'||el.matches('.sd-formula')?'centering':
    style.textAlign==='right'?'raggedleft':'raggedright'
  const bold=!table && parseInt(style.fontWeight)>=600?'\\bfseries ':''
  return '\\FacetText'+box(rect)+'{'+size+'}{'+color+'}{\\'+align+'}{'+bold+text+'}'
}

export async function frame(article:HTMLElement,index:number,zip:JSZip,fonts:string) {
  const root=article.getBoundingClientRect()
  const prefix='assets/slide-'+(index+1)
  const elements:string[]=[]
  let images=0
  const add=(file:string,data:string)=>zip.file(file,data.slice(data.indexOf(',')+1),{base64:true})
  const selectors=['.sd-heading h2','.sd-block p','.sd-block h3','.sd-block li','.sd-block table',
    '.sd-block .sd-formula','.sd-block img','.sd-emblem','.sd-citation','.sd-grid-caption','.sd-figure figcaption',
    '.sd-figure small','.sd-page-top>div','.sd-page-footer>span','.sd-byline>*']
  for(const node of article.querySelectorAll<HTMLElement>(selectors.join(','))) {
    if(!node.offsetWidth || !node.offsetHeight || node.closest('[data-tex],.sd-snippet,.sd-trend,.katex')) continue
    if(node instanceof HTMLImageElement) {
      const file=prefix+'-figure-'+(++images)+'.png'
      const image=visibleImage(node,root)
      add(file,image.data)
      elements.push('\\FacetImage'+box(image)+'{'+file+'}')
    } else {
      const text=textBox(node,root)
      if(!text) continue
      elements.push(text)
    }
    node.dataset.tex='true'
    hideOverlay(node)
  }
  const art=prefix+'.png'
  add(art,await toPng(article,{pixelRatio:1.5,fontEmbedCSS:fonts,style:{position:'relative',transform:'none'}}))
  return ['\\begin{frame}[plain,label=facet'+(index+1)+']','\\begin{tikzpicture}[remember picture,overlay]',
    '\\FacetImage{0}{0}{160}{90}{'+art+'}',...elements,'\\end{tikzpicture}','\\end{frame}'].join('\n')
}

export function documentSource(frames:string[]) {
  return String.raw`% !TeX program = xelatex
% Compile twice to resolve the overlay positions and links.
\documentclass[aspectratio=169,UTF8,fontset=fandol]{ctexbeamer}
\usepackage{lmodern,tikz,adjustbox,array,booktabs,amsmath,amssymb}
\setbeamertemplate{navigation symbols}{}
\usefonttheme{serif}
\newcommand{\FacetImage}[5]{%
  \node[anchor=north west,inner sep=0pt,outer sep=0pt] at
    ([xshift=#1mm,yshift=-#2mm]current page.north west)
    {\includegraphics[width=#3mm,height=#4mm]{#5}};}
\newcommand{\FacetText}[8]{%
  \node[anchor=north west,inner sep=0pt,outer sep=0pt] at
    ([xshift=#1mm,yshift=-#2mm]current page.north west)
    {\begin{adjustbox}{max totalsize={#3mm}{#4mm}}
       \begin{minipage}{#3mm}
         \linespread{1.23}\fontsize{#5bp}{#5bp}\selectfont\color[RGB]{#6}#7 #8
       \end{minipage}
     \end{adjustbox}};}
\begin{document}
`+frames.join('\n\n')+'\n\\end{document}\n'
}
