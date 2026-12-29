import {lstat,readFile,realpath,writeFile} from 'node:fs/promises'
import {dirname,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {saveImages} from '../../electron/slide-assets.cjs'
import {bundle,references} from '../slides/assets'
import {labels} from '../slides/directives'
import {setHeading,setMeta,setName,slice,type Deck} from '../slides/markdown'
import {scaledBlock} from '../slides/scale'
import {blank,templates} from '../slides/templates'
import {apply,indexOfPage,limit,parse} from './edit'
import {check} from './check'

declare const __FACET_VERSION__:string
const usage=[
  'templates',
  'new FILE.md [--template NAME] [--title TEXT] [--topic TEXT]',
  'inspect FILE.md [--page N] [--private]',
  'check FILE.md',
  'apply FILE.md --patch CHANGES.json --out COPY.md',
  'pack FILE.md --out PROJECT.zip',
]
const allowed:Record<string,string[]>={
  templates:[],new:['template','title','topic'],inspect:['page','private'],check:[],apply:['patch','out'],pack:['out'],
}
const isMarkdown=(s:string)=>/\.(md|markdown)$/i.test(s)
async function read(file:string) {
  const stat=await lstat(file)
  if(!stat.isFile() || stat.size>limit) throw new Error('请使用 4 MB 以内的普通文件。')
  const bytes=await readFile(file)
  if(bytes.length>limit) throw new Error('输入文件超过 4 MB。')
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
}
async function destination(file:string) {
  // Never replace an existing document, even when the source changed since inspect.
  if(await lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e})) throw new Error('输出已存在，请另选文件名。')
  const root=await realpath(dirname(file))
  for(const dir of [root,dirname(root)]){
    if(await lstat(resolve(dir,'.facet-library.json')).catch(e=>{if(e.code!=='ENOENT')throw e}))
      throw new Error('请将新文稿保存到 Facet 管理的文稿库之外。')
  }
  return root
}
function inspect(deck:Deck,page?:string,details=false) {
  const only=page===undefined?undefined:indexOfPage(Number(page),deck.pages.length)
  return {
    meta:deck.meta,pageCount:deck.pages.length,
    images:Array.from(references(deck),([path,pages])=>({path,pages})),
    pages:deck.pages.flatMap((p,i)=>only!==undefined&&i!==only?[]:[{
      page:i+1,chapter:p.section,title:p.title?.value||'',blockCount:p.blocks.length,
      backup:!!p.options?.backup,citations:p.options?.citations||[],
      ...(details?{notes:p.options?.notes||'',comments:p.options?.comments||[]}:{}),
      ...(only!==undefined?{blocks:p.blocks.map((b,j)=>{
        const {body,...layout}=scaledBlock(slice(deck.source,b))
        return {block:j+1,markdown:body,layout}
      })}:{}),
    }]),
  }
}

async function main(){
  const {positionals,values}=parseArgs({allowPositionals:true,options:{
    help:{type:'boolean',short:'h'},version:{type:'boolean'},template:{type:'string'},
    title:{type:'string'},topic:{type:'string'},page:{type:'string'},private:{type:'boolean'},
    patch:{type:'string'},out:{type:'string'},
  }})
  const [command,file]=positionals
  if(values.version) return {version:__FACET_VERSION__}
  if(values.help||!command||command==='help') return {version:__FACET_VERSION__,usage,
    operations:['title','chapter','notes','comment','append','replace','insert','move'],
    example:[{op:'title',page:2,text:'实验结果'},{op:'append',page:2,markdown:'需要验证的假设。'}]}
  if(!Object.hasOwn(allowed,command) || positionals.length!==(command==='templates'?1:2) ||
    Object.keys(values).some(k=>!allowed[command].includes(k))) throw new Error('命令或参数不正确，请使用 --help。')
  if(command==='templates') return {templates:templates.map(({name,category,count,description})=>({name,category,count,description})),components:labels}
  if(!isMarkdown(file)) throw new Error('需要 .md 或 .markdown 文件。')
  const options={flag:'wx',mode:0o600}
  if(command==='new'){
    const template=templates.find(t=>t.name===values.template)
    if(values.template!==undefined&&!template) throw new Error('没有对应模板，请用 templates 查询。')
    let deck=parse(template?.source??blank)
    if(values.title!==undefined){
      if(/[\r\n]/.test(values.title)) throw new Error('标题只能有一行。')
      deck=parse(setName(deck,values.title))
      if(!template) deck=parse(setHeading(deck,deck.pages[0],'title',values.title))
    }
    if(values.topic!==undefined) deck=parse(setMeta(deck,'topic',values.topic))
    await destination(file)
    await writeFile(file,deck.source,options)
    return {file,pageCount:deck.pages.length}
  }
  let deck=parse(await read(file))
  if(command==='inspect') return inspect(deck,values.page,values.private)
  if(command==='apply'){
    if(!values.patch || !/\.json$/i.test(values.patch)) throw new Error('请用 --patch 指定 JSON 修改文件。')
    deck=apply(deck,JSON.parse((await read(values.patch)).replace(/^\uFEFF/,'')))
  }
  const {images,errors,warnings}=await check(file,deck)
  const report={pageCount:deck.pages.length,imageCount:Object.keys(images).length,errors,warnings}
  if(errors.length) {process.exitCode=1; return report}
  if(command==='check') return report
  const output=values.out
  if(!output || !(command==='pack'?/\.zip$/i.test(output):isMarkdown(output)))
    throw new Error('请用 --out 指定新的 '+(command==='pack'?'.zip':'.md')+' 输出文件。')
  const root=await destination(output)
  if(command==='pack') await writeFile(output,await bundle('slides',deck.source,images),options)
  else {
    if(root!==await realpath(dirname(file))) await saveImages(output,images)
    await writeFile(output,deck.source,options)
  }
  return {file:output,...report}
}
main().then(result=>{
  console.log(JSON.stringify({ok:!process.exitCode,...result}))
}).catch(error=>{
  console.log(JSON.stringify({ok:false,error:error.message}))
  process.exitCode=1
})
