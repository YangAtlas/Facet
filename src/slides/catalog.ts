import {readGrid, gallery} from './results'
import {
  AlignLeft, BookMarked, ChartLine, Columns2, Heading, List, Quote, Sigma, Table2,
  CodeXml, Workflow, BookOpenCheck, Lightbulb, PanelsTopLeft, TextSearch, FlaskConical,
  ImagePlus, ListOrdered, ListChecks, Minus, GalleryHorizontal, ListTree, Link2, Tag, Smile, ListTodo, Highlighter,
} from 'lucide-react'
import { compare, trend } from './templates'
import { variants, accentValue } from './symbols'
import { normalizeEol, pageAction, parseDeck, patch, setHeading, type Deck } from './markdown'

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

const table = '| 方法 | 准确率 | 耗时 |\n| --- | ---: | ---: |\n| 基线 | 82% | 12 s |\n| 改进 | **86%** | 10 s |'
const experiment = group('experiment',table,'### 固定评估条件\n两种方法使用相同的验证集和测试设备。\n\n### 主要发现\n示例中，准确率提高了 **4 个百分点**，耗时缩短了 2 秒。')
const summary = group('summary','### 研究问题\n哪些因素限制了模型表现？','### 关键证据\n哪个实验支持了我们的解释？','### 下一步\n如何验证剩下的猜想？')
const research = group('research','### 观测限制\n验证集准确率的变化可能来自随机波动。','### 重复实验\n固定验证集，使用不同的随机种子独立训练。','**检验条件**　保持训练轮数、网络结构与评估流程一致。')
const workflow = group('workflow','采集 | 统一采样条件\n预处理 | 去除异常记录\n训练 | 固定评估协议\n验证 | 报告均值与方差')
const derivation = group('derivation','\\Delta A(n) = A(2n) - A(n)','- $n$ 表示训练样本量。\n- $A(n)$ 表示模型的验证准确率。\n- $\\Delta A$ 衡量增加样本带来的收益。')
const reference = group('reference','论文题目','作者 · 会议或期刊 · 年份','**研究启发**　说明这篇工作的观察与当前假设之间的联系。')
const def = group('definition','定义 · 边际收益','在其他条件不变时，额外投入一单位资源带来的性能提升。')

const writingItems = [
  {label:'正文', icon:AlignLeft, value:'在这里写下你的观点。', aliases:'文本 段落 观点 text'},
  {label:'小标题', icon:Heading, value:'### 小标题', aliases:'标题 层级 heading'},
  {label:'要点列表', icon:List, value:'- 第一条要点\n- 第二条要点', aliases:'无序列表 项目符号 bullet list'},
  {label:'有序列表',icon:ListOrdered,value:'1. 第一步\n2. 第二步', aliases:'编号 数字 list'},
  {label:'图标列表',icon:ListTodo,value:group('icons','good | 已完成数据清洗\nidea | 增加一组对照\narrow | 复核结果'), aliases:'清单 进度 list'},
  {label:'待办清单',icon:ListChecks,value:'- [x] 确认实验设置\n- [ ] 复核实验结果', aliases:'任务 复选框 todo checklist'},
]
const figureItems = [
  {label:'子图排列',icon:GalleryHorizontal,value:gallery(['','',''],{numbered:true}), aliases:'多图 图片 并排 对照 组图 gallery'},
  {label:'三线表', icon:Table2, value:table, aliases:'表格 数据 table'},
  {label:'趋势图', icon:ChartLine, value:trend, aliases:'图表 折线图 曲线 数据 chart plot'},
  {label:'公式', icon:Sigma, value:'$$\nE = mc^2\n$$', aliases:'数学 方程 latex katex math'},
  {label:'公式讲解', icon:TextSearch, value:derivation, aliases:'推导 符号 解释 数学 latex math'},
]
const researchItems = [
  {label:'定义', icon:BookOpenCheck, value:def, aliases:'概念 术语 definition'},
  {label:'代码', icon:CodeXml, value:'\x60\x60\x60python\nscores = [0.82, 0.86]\nprint(max(scores))\n\x60\x60\x60', aliases:'程序 算法 python code'},
  {label:'问题与解法', icon:Lightbulb, value:research, aliases:'研究问题 解决方案 方法'},
  {label:'研究流程', icon:Workflow, value:workflow, aliases:'流程图 步骤 路线 方法 workflow'},
  {label:'双栏对比', icon:Columns2, value:compare, aliases:'比较 对照 并排 分栏 两列'},
  {label:'实验分析', icon:FlaskConical, value:experiment, aliases:'结果 表格 数据 对照'},
  {label:'结论', icon:Quote, value:'> **结论**　用一句话总结关键发现。', aliases:'关键发现 小结 总结'},
  {label:'三栏总结', icon:PanelsTopLeft, value:summary, aliases:'三列 小结 展望 讨论'},
]
const referenceItems = [
  {label:'文献', icon:BookMarked, value:reference, aliases:'参考文献 论文 引用 出处 reference'},
  {label:'引用',icon:Quote,value:'> 这里填写引用的观点与出处。', aliases:'引文 原文 quote'},
  {label:'章节目录',icon:ListTree,value:group('toc','汇报提纲'), aliases:'大纲 提纲 导航 跳转 toc'},
  {label:'超链接',icon:Link2,value:'[跳到首页](#slide-1)', aliases:'网址 链接 跳转 link url'},
]
const markItems = [
  {label:'高亮文字',icon:Highlighter,value:'==标出值得关注的观察。==', aliases:'重点 强调 标记 highlight'},
  {label:'状态标签',icon:Tag,value:':badge[进行中] 补充实验', aliases:'进度 标记 badge'},
  {label:'行内图标',icon:Smile,value:':icon[lightbulb] 研究思路', aliases:'符号 标记 icon'},
  {label:'分隔线',icon:Minus,value:'***', aliases:'横线 分割线 divider'},
]

const insertImage = {label:'插入图片',icon:ImagePlus,value:null,aliases:'插图 照片 截图 导入 image figure'}
const hints = new Set(['info','tip','warning','important','reflection','highlight'])
export const cards = Object.entries(variants).map(([id,item])=>({
  label:id==='custom'?'自定义卡片':id==='highlight'?'重点段落':item.title+(hints.has(id)?'提示':'卡片'),
  icon:PanelsTopLeft, value:group('card',item.title,'在这里写下你的观察或证据。',accentValue(item.color),item.icon),
  aliases:id, symbol:item.icon || 'highlighter', color:accentValue(item.color), hint:hints.has(id),
}))
export const components = [...writingItems,...figureItems,...researchItems,...referenceItems,...markItems]
export type InsertItem = typeof components[number] | typeof insertImage | typeof cards[number]
type Section = {id:string; title:string; items:InsertItem[]}
export const componentSections:Section[] = [
  {id:'words',title:'文字与列表',items:writingItems},
  {id:'figures',title:'图表与公式',items:[insertImage,...figureItems]},
  {id:'research',title:'研究与分析',items:researchItems},
  {id:'cards',title:'科研卡片',items:cards.filter(item=>!item.hint)},
  {id:'references',title:'文献与导航',items:referenceItems},
  {id:'hints',title:'提示与强调',items:cards.filter(item=>item.hint)},
  {id:'marks',title:'标记与分隔',items:markItems},
]

// Similar names are kept separate: one is a structured block, the other a short callout.
const usage:Record<string,string>={
  定义:'说明概念的含义和适用范围',
  文献:'列出论文题目、作者、出处与研究启发',
  引用:'摘录原文并注明出处',
  结论:'用一句话突出本页的关键发现',
  问题与解法:'并列呈现研究问题、解决思路和检验条件',
  公式:'输入 LaTeX 公式',
  公式讲解:'把公式与符号说明并排展示',
  实验分析:'把实验数据表和结果解释并排展示',
  双栏对比:'用左右两栏文字比较两种方案',
  子图排列:'排列两到六幅图片，统一裁剪和编号',
}
export function componentHint(item:InsertItem) {
  if ('symbol' in item) return item.label+' · 可编辑标题、正文、颜色和图标'
  return usage[item.label]
}

export function findComponents(input:string):Section[] {
  const terms=input.trim().toLowerCase().split(/\s+/)
  if (!terms[0]) return componentSections
  return componentSections.map(section=>({...section,items:section.items.filter(item=>{
    const keys=[item.label,item.aliases].join(' ').toLowerCase()
    return terms.every(term=>section.title===term || keys.includes(term))
  })})).filter(section=>section.items.length)
}

const explain = '### 阅读顺序\n1. 识别输入与输出。\n2. 说明关键模块的作用。\n3. 指出需要验证的假设。'
export const layouts = [
  {name:'学术封面', title:'研究报告题目', body:group('cover','学术组会')},
  {name:'左图右文', title:'研究方法与系统架构', body:group('figure-left','',explain)},
  {name:'左文右图', title:'实验现象与解释', body:group('figure-right','',explain)},
  {name:'双图对照', title:'两种条件下的实验结果', body:group('pair','','')},
  {name:'方法对照', title:'现有方法与研究设想', body:compare},
  {name:'问题与解法', title:'如何判断实验结果是否稳定？', body:research},
  {name:'过程与步骤', title:'研究流程与验证方案', body:workflow},
  {name:'公式推导', title:'如何量化新增样本的收益？', body:derivation},
  {name:'实验分析', title:'精度与计算开销的定量比较', body:experiment},
  {name:'总结讨论', title:'研究结论与开放问题', body:summary},
]
export type Layout = typeof layouts[number]

// Layouts populate empty slides. Applying one to a populated slide inserts a new page.
export function applyLayout(deck:Deck,index:number,layout:Layout) {
  if (deck.issue) return {source:deck.source,index}
  if (deck.pages[index].blocks.length) {
    const next = pageAction(deck,index,'insert')
    deck = parseDeck(next.source)
    index = next.index
  }
  let page = deck.pages[index]
  if (!page.title?.value.trim()) {
    deck = parseDeck(setHeading(deck,page,'title',layout.title))
    page = deck.pages[index]
  }
  const {source,eol} = deck
  const at = page.end
  const body = eol + eol + normalizeEol(layout.body,eol) + eol + eol
  return {source:patch(source,{start:at,end:at},body),index}
}
