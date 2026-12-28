const fs=require('node:fs/promises')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {hash}=require('./storage.cjs')
const {saveImages,readImages}=require('./slide-assets.cjs')

const indexName='.facet-library.json'
const validId=id=>typeof id==='string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id)
const conflict='文稿库中的文件被外部修改。已保留文件，请先另存当前文稿。'
const missing='无法访问文稿库，请检查文件夹位置、磁盘连接与权限。'
async function stat(file) {
  try {return await fs.lstat(file)} catch(e) {if(e.code!=='ENOENT') throw e}
}
async function bytes(file) {
  const info=await stat(file)
  if (!info) return
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('文稿库文件不能是链接。')
  return fs.readFile(file)
}
async function writeNew(file,data) {
  const handle=await fs.open(file,'wx',0o600)
  try {await handle.writeFile(data);await handle.sync()} finally {await handle.close()}
}
async function replaceJson(file,value) {
  const tmp=file+'.'+randomUUID()+'.tmp'
  try {
    await writeNew(tmp,JSON.stringify(value))
    await fs.rename(tmp,file)
  } finally {await fs.rm(tmp,{force:true}).catch(()=>{})}
}
async function directory(dir) {
  const info=await stat(dir)
  if (!info?.isDirectory() || info.isSymbolicLink() || path.relative(dir,await fs.realpath(dir))!=='') throw new Error(missing)
  return dir
}
function folderName(title,id) {
  const name=String(title||'未命名演示').replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').replace(/^[. ]+|[. ]+$/g,'')
  return (Array.from(name).slice(0,40).join('') || '未命名演示')+' - '+id.slice(0,12)
}
async function folder(root,row) {
  if (!validId(row.id) || row.folder!==folderName(row.name,row.id)) throw new Error('文稿库目录记录无效。')
  return directory(path.join(root,row.folder))
}
async function catalog(location) {
  await directory(location.path)
  const content=await bytes(path.join(location.path,indexName))
  if (!content) throw new Error(missing)
  const data=JSON.parse(content.toString())
  if (data.format!==1 || data.id!==location.id || !Array.isArray(data.rows)) throw new Error('当前位置的文稿库与设置不符。')
  return data
}

// An index rename commits the entire batch. If interrupted afterwards, finish
// materialising the committed Markdown on the next read before accepting edits.
async function materialize(root,row) {
  const dir=await folder(root,row)
  const file=path.join(dir,'slides.md')
  const old=await bytes(file)
  const current=old?hash(old):null
  if (current===row.digest) return old.toString()
  if (current!==row.previous || !validId(row.pending)) throw new Error(conflict)
  const staged=path.join(dir,'.'+row.pending+'.tmp')
  const next=await bytes(staged)
  if (!next || hash(next)!==row.digest) throw new Error(conflict)
  await fs.rename(staged,file)
  return next.toString()
}
async function pictures(root,row) {
  const dir=await folder(root,row)
  const images=await readImages(path.join(dir,'slides.md'),row.images)
  if (Object.keys(images).length!==row.images.length) throw new Error('库内图片无法读取，请检查「'+row.folder+'」。')
  return images
}
async function writeBatch(location,batch) {
  const root=location.path
  const data=await catalog(location)
  const rows=new Map(data.rows.map(row=>[row.id,row]))
  const changed=[],staged=[]
  let committed=false
  try {
    for (const {entry,pictures:images,title} of batch) {
      const {id,source,updated,filename,trashed,created}=entry
      if (!validId(id) || typeof source!=='string' || !Number.isFinite(updated)) throw new Error('文稿数据无效。')
      const before=rows.get(id)
      if (before) await materialize(root,before)
      const initial=String(title||'未命名演示')
      let name=before?.name || initial
      // A failed batch may have left unindexed files. Never reuse that folder.
      if (!before && await stat(path.join(root,folderName(name,id)))) name=randomUUID().slice(0,8)+' '+initial
      const row={id,updated,created:created??updated,filename,trashed:!!trashed,name,
        folder:folderName(name,id),images:images?Object.keys(images):(before?.images||[]),
        digest:hash(source),previous:before?.digest??null}
      if (!before) await fs.mkdir(path.join(root,row.folder),{mode:0o700})
      const dir=await folder(root,row)
      if (images) await saveImages(path.join(dir,'slides.md'),images)
      if (row.digest!==row.previous) {
        row.pending=randomUUID()
        const file=path.join(dir,'.'+row.pending+'.tmp')
        await writeNew(file,source)
        staged.push(file)
      }
      rows.set(id,row)
      changed.push(row)
    }
    await replaceJson(path.join(root,indexName),{...data,rows:[...rows.values()]})
    committed=true
    for (const row of changed) await materialize(root,row)
  } finally {
    if (!committed) for (const file of staged) await fs.rm(file,{force:true}).catch(()=>{})
  }
}

function createLibraryFolders({profile,internal,choose,open}) {
  const config=path.join(profile,'library-location.json')
  let location,selected,copying
  async function active() {
    if (location!==undefined) return location
    const file=await bytes(config)
    if (!file) return location=null
    const saved=JSON.parse(file.toString())
    if (!path.isAbsolute(saved.path) || !validId(saved.id)) throw new Error('文稿库位置设置无效。')
    return location=saved
  }
  async function info() {
    const store=await active()
    if (!store) return {path:internal,custom:false}
    try {
      await catalog(store)
      return {path:store.path,custom:true}
    } catch {return {path:store.path,custom:true,unavailable:true}}
  }
  async function pick() {
    selected=undefined
    const parent=await choose()
    if (!parent) return null
    const dir=await fs.realpath(parent)
    const current=await active()
    for (const existing of [internal,current?.path].filter(Boolean)) {
      const relative=path.relative(existing,dir)
      if (!path.isAbsolute(relative) && relative!=='..' && !relative.startsWith('..'+path.sep)) {
        throw new Error('请选择现有文稿库以外的位置。')
      }
    }
    let target=path.join(dir,'Facet 文稿库')
    for (let n=2;await stat(target);n++) target=path.join(dir,'Facet 文稿库 '+n)
    selected={path:target,id:randomUUID()}
    return {path:target,id:selected.id}
  }
  async function begin({id,count}) {
    if (!selected || selected.id!==id || !Number.isSafeInteger(count) || count<0 || copying) throw new Error('请重新选择目标文件夹。')
    const parent=await directory(path.dirname(selected.path))
    if (await stat(selected.path)) throw new Error('目标位置已被占用，请重新选择。')
    const stage=await fs.mkdtemp(path.join(parent,'.facet-copy-'))
    copying={id,path:stage,destination:selected.path,count}
    selected=undefined
    try {await replaceJson(path.join(stage,indexName),{format:1,id,rows:[]})}
    catch(e) {await abort(id);throw e}
  }
  async function append({id,item}) {
    if (!copying || copying.id!==id) throw new Error('迁移已中断。')
    await writeBatch(copying,[item])
    const row=(await catalog(copying)).rows.at(-1)
    if (row.id!==item.entry.id || await materialize(copying.path,row)!==item.entry.source) throw new Error('文稿校验失败。')
    const media=await pictures(copying.path,row)
    if (Object.keys(item.pictures).some(key=>media[key]!==item.pictures[key])) throw new Error('图片校验失败。')
  }
  async function finish(id) {
    if (!copying || copying.id!==id || (await catalog(copying)).rows.length!==copying.count) throw new Error('文稿数量不符，原文稿库已保留。')
    const target={path:copying.destination,id}
    if (await stat(target.path)) throw new Error('目标位置已被占用，已保留原文稿库。')
    await fs.rename(copying.path,target.path)
    copying=undefined
    await replaceJson(config,target)
    location=target
    return info()
  }
  async function read({kind,id}) {
    const store=await active()
    if (!store) throw new Error('尚未选择文件夹。')
    const {rows}=await catalog(store)
    const result=[]
    for (const row of rows) {
      if (kind!=='list' && id!==row.id) continue
      if (kind==='pictures') return pictures(store.path,row)
      const source=await materialize(store.path,row)
      const item={id:row.id,created:row.created,updated:row.updated,filename:row.filename,trashed:row.trashed,source}
      if (kind==='entry') return item
      result.push(item)
    }
    return kind==='list'?result:undefined
  }
  async function write(batch) {
    if (copying) throw new Error('正在迁移文稿库。')
    const store=await active()
    if (!store) throw new Error(missing)
    await writeBatch(store,batch)
  }
  async function reveal() {
    const store=await active()
    if (store) await catalog(store)
    const target=store?.path || internal
    const error=await open((await stat(target))?target:path.dirname(target))
    if (error) throw new Error('无法打开文稿库文件夹。')
  }
  async function abort(id) {
    if (!copying || copying.id!==id) return
    const stage=copying.path
    copying=undefined
    await fs.rm(stage,{recursive:true,force:true})
  }
  // All callers share a single writer, including file imports and topic changes.
  const methods={info,pick,begin,append,finish,abort,read,write,reveal}
  let queue=Promise.resolve()
  return Object.fromEntries(Object.entries(methods).map(([key,fn])=>[key,arg=>{
    const task=queue.then(()=>fn(arg))
    queue=task.catch(()=>{})
    return task
  }]))
}
module.exports={createLibraryFolders}
