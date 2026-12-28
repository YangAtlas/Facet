// Scientific comparisons are opt-in per column. Keep the source numbers intact.
export function ranks(header:string,values:string[]) {
  const sign=header.trim().endsWith('↑')?1:header.trim().endsWith('↓')?-1:0
  if (!sign) return []
  const parsed=values.map(text=>{
    const value=text.trim().replace(/^\*\*(.*)\*\*$/,'$1').replace(/[−]/g,'-')
    const m=/^([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*(%?)(?:\s*±\s*\d+(?:\.\d+)?%?)?\s*([a-zμ]+)?$/i.exec(value)
    return m && Number.isFinite(+m[1]) ? {n:+m[1],unit:m[2]+(m[3]||'')} : null
  })
  if (new Set(parsed.flatMap(v=>v?[v.unit]:[])).size>1) return []
  const ordered=[...new Set(parsed.flatMap(v=>v?[v.n]:[]))].sort((a,b)=>(b-a)*sign)
  return parsed.map(v=>v && v.n===ordered[0]?'best':v && v.n===ordered[1]?'second':'')
}

export function importTable(input:string) {
  let text=input.trimEnd().replace(/\r\n?/g,'\n')
  let rows:string[][]
  if (/\\begin\{tabular\}/.test(text)) {
    const match=/\\begin\{tabular\}(?:\[[^\]]*\])?\s*\{[lcr|\s]+\}([\s\S]*?)\\end\{tabular\}/.exec(text)
    if (!match || /\\(?:multirow|multicolumn|cmidrule)/.test(match[1])) throw new Error('仅支持不含合并单元格的 l、c、r 列格式。')
    text=match[1].replace(/\\(?:toprule|midrule|bottomrule|hline)\b/g,'').replace(/\\%/g,'%')
      .replace(/\\textbf\{([^{}]+)\}/g,'**$1**').replace(/\$?\\(uparrow|downarrow|pm)\$?/g,(_,c)=>({uparrow:'↑',downarrow:'↓',pm:'±'}[c as string] || ''))
    rows=text.split(/\\\\/).filter(r=>r.trim()).map(r=>r.split(/(?<!\\)&/).map(v=>v.replace(/\\&/g,'&').replace(/\s+/g,' ').trim()))
  } else {
    rows=input.replace(/\r\n?/g,'\n').replace(/\n+$/,'').split('\n').map(r=>r.split('\t'))
  }
  const size=rows[0]?.length
  if (!size || size<2 || rows.length<2 || rows.some(r=>r.length!==size)) throw new Error('请包含表头和至少一行数据，各行列数应相同。')
  if (rows.length>101 || size>30) throw new Error('请分批导入，每次最多 100 行数据、30 列。')
  rows.splice(1,0,Array.from({length:size},(_,i)=>i?'---:':'---'))
  return rows.map(r=>'| '+r.map(v=>v.trim().replace(/\|/g,'｜')).join(' | ')+' |').join('\n')
}

export type Grid={gap?:number; frame?:boolean; caption?:string; ratio?:'1:1'|'4:3'|'16:9';numbered?:boolean}
export function readGrid(raw:string):Grid|undefined {
  try {
    const grid=JSON.parse(raw)
    if (!grid || typeof grid!=='object' || Array.isArray(grid) ||
      ![undefined,6,12,20].includes(grid.gap) || ![undefined,'1:1','4:3','16:9'].includes(grid.ratio) ||
      ![undefined,true,false].includes(grid.frame) || ![undefined,true,false].includes(grid.numbered) ||
      (grid.caption!==undefined && typeof grid.caption!=='string')) return
    return grid
  } catch { return }
}
export function gallery(parts:string[],grid?:Grid) {
  const settings=grid?'<!-- facet-grid: '+JSON.stringify(grid).replace(/>/g,'\\u003e').replace(/</g,'\\u003c')+' -->\n':''
  return '::: gallery\n'+settings+parts.join('\n+++\n')+'\n:::'
}
