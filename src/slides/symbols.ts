export const colors: Record<string, string> = { darkblue: '#123b78', harvardcrimson: '#a51c30', emeraldgreen: '#00846c', royalpurple: '#663399', goldenyellow: '#c18a16', orange: '#bd692d', lightgray: '#707885' }
export const palette = [
  {name:'深蓝',color:colors.darkblue}, {name:'青绿',color:colors.emeraldgreen},
  {name:'暗红',color:colors.harvardcrimson}, {name:'赭橙',color:colors.orange},
  {name:'深紫',color:colors.royalpurple}, {name:'金黄',color:colors.goldenyellow},
  {name:'石墨灰',color:colors.lightgray},
]
export const accentValue = (accent: string) => Object.hasOwn(colors,accent) ? colors[accent] : (/^#[0-9a-f]{6}$/i.test(accent) ? accent : colors.darkblue)
export const variants: Record<string, { title: string; icon: string; color: string }> = {
  info: { title: '信息', icon: 'info-circle', color: 'darkblue' }, tip: { title: '建议', icon: 'lightbulb', color: 'emeraldgreen' },
  warning: { title: '注意', icon: 'exclamation-triangle', color: 'orange' }, important: { title: '重点', icon: 'exclamation-circle', color: 'harvardcrimson' },
  reflection: { title: '思考', icon: 'brain', color: 'royalpurple' }, highlight: { title: '', icon: '', color: 'goldenyellow' },
  definition: { title: '定义', icon: 'book', color: 'darkblue' },
  question: { title: '问题', icon: 'question-circle', color: 'orange' }, insight: { title: '洞见', icon: 'lightbulb', color: 'emeraldgreen' },
  experiment: { title: '实验', icon: 'flask', color: 'darkblue' }, result: { title: '结果', icon: 'chart-line', color: 'emeraldgreen' },
  conclusion: { title: '结论', icon: 'check-circle', color: 'harvardcrimson' }, literature: { title: '文献', icon: 'book-open', color: 'royalpurple' },
  custom: { title: '我的卡片', icon: 'star', color: 'royalpurple' },
}
export const icons = ['book','lightbulb','rocket','flask','chart-line','graduation-cap','code','brain','check-circle','exclamation-triangle','star','arrow-right','tools','question-circle','heart','users','calendar-check','info-circle','exclamation-circle','book-open']
export const semanticItems = [
  { key: 'good', label: '完成', icon: 'check', color: 'emeraldgreen' }, { key: 'bad', label: '问题', icon: 'times', color: 'harvardcrimson' },
  { key: 'tool', label: '工具', icon: 'cog', color: 'darkblue' }, { key: 'idea', label: '想法', icon: 'lightbulb', color: 'goldenyellow' },
  { key: 'warning', label: '注意', icon: 'exclamation-triangle', color: 'orange' }, { key: 'star', label: '重点', icon: 'star', color: 'goldenyellow' },
  { key: 'arrow', label: '下一步', icon: 'arrow-right', color: 'darkblue' },
]
