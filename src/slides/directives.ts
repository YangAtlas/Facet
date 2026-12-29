import {readGrid} from './results'

export const divider = '\n+++\n'
export const group = (kind:string,...parts:string[]) => '::: ' + kind + '\n' + parts.join(divider) + '\n:::'
export const labels:Record<string,string[]> = {
  columns:['左栏','右栏'],
  text:['内容'],
  toc:['目录标题'],
  card:['卡片标题','卡片内容','卡片颜色','卡片图标'],
  icons:['图标条目'],
  gallery:['子图一','子图二','子图三','子图四','子图五','子图六'],
  trend:['趋势图数据'],
  summary:['第一栏','第二栏','第三栏'],
  research:['研究问题','解决思路','检验条件'],
  definition:['概念名称','定义与适用范围'],
  derivation:['LaTeX 公式','符号与解释'],
  workflow:['研究步骤'],
  reference:['论文题目','作者与出处','与本研究的关系'],
  experiment:['实验表格','结果分析'],
  'figure-left':['图片','右侧说明'],
  'figure-right':['图片','左侧说明'],
  pair:['左图','右图'],
  cover:['副标题'],
  plot:['趋势图数据','结果分析'],
}

export function directive(raw:string) {
  const match = /^:::[ \t]*([\w-]+)(?: (\d{2}))?\n([\s\S]*?)\n:::$/.exec(raw)
  if (!match || !Object.hasOwn(labels,match[1])) return
  const kind = match[1], parts = match[3].split(divider)
  if (match[2] && kind!=='columns') return
  const ratio = Math.min(75,Math.max(25,Number(match[2] || 50)))
  if (kind==='gallery' && parts.length>=2 && parts.length<=6) {
    const mark=/^<!-- facet-grid: (.+) -->\n/.exec(parts[0])
    const grid=mark?readGrid(mark[1]):undefined
    if (mark && !grid) return
    if (mark) parts[0]=parts[0].slice(mark[0].length)
    return {kind,parts,labels:labels[kind].slice(0,parts.length),ratio,grid}
  }
  if (parts.length !== labels[kind].length) return
  return {kind,parts,labels:labels[kind],ratio}
}
