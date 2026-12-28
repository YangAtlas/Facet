import {describe,it,expect,vi,afterEach} from 'vitest'
import {createRequire} from 'node:module'
import {mkdtemp,readFile,mkdir,readdir,writeFile,rename,realpath,rm,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import path from 'node:path'

const {createLibraryFolders}=createRequire(import.meta.url)('../electron/library.cjs')
const logo=await readFile('src/assets/zju-wordmark.png')
const images={'assets/图一.png':'data:image/png;base64,'+logo.toString('base64')}
const doc=(id:string,trashed=false)=>({
  entry:{id,source:'---\ntopic: 旧课题\n---\n## 结果\n\n![图一](assets/图一.png)',filename:'报告.md',updated:50,created:10,trashed},
  title:'相同 / 标题',pictures:images,
})
let root:string
async function setup() {
  root=await realpath(await mkdtemp(path.join(tmpdir(),'facet-library-')))
  const profile=path.join(root,'profile')
  await mkdir(profile)
  const choose=vi.fn(async():Promise<string|null>=>root)
  const open=vi.fn(async()=>'')
  const internal=path.join(profile,'IndexedDB')
  const create=()=>createLibraryFolders({profile,internal,choose,open})
  return {store:create(),create,choose,open,internal}
}
afterEach(async()=>{if(root) await rm(root,{recursive:true,force:true})})

describe('desktop library folders',()=>{
  it('switches only on confirmation, preserves images and trash, and reopens the chosen location',async()=>{
    const {store,create,choose,open,internal}=await setup()
    expect(await store.info()).toEqual({path:internal,custom:false})
    choose.mockResolvedValueOnce(null)
    expect(await store.pick()).toBeNull()
    await mkdir(path.join(root,'Facet 文稿库'))
    const target=await store.pick()
    expect(target.path).toBe(path.join(root,'Facet 文稿库 2'))
    expect((await store.info()).custom).toBe(false)
    const id=target.id
    await store.begin({id,count:2})
    await store.append({id,item:doc('one')})
    await expect(store.finish(id)).rejects.toThrow('数量')
    await expect(readdir(target.path)).rejects.toThrow()
    await store.append({id,item:doc('two',true)})
    expect(await store.finish(id)).toEqual({path:target.path,custom:true})
    const after=create()
    await after.reveal()
    expect(open).toHaveBeenCalledWith(target.path)
    expect((await after.read({kind:'list'}))).toEqual([doc('one').entry,doc('two',true).entry])
    expect(await after.read({kind:'pictures',id:'one'})).toEqual(images)
    const first=path.join(target.path,'相同 _ 标题 - one')
    expect(await readFile(path.join(first,'assets/图一.png'))).toEqual(logo)
    const entry={...doc('one').entry,source:'## 新结果'}
    await after.write([{entry}])
    expect(await readFile(path.join(first,'slides.md'),'utf8')).toBe(entry.source)
    expect(await after.read({kind:'entry',id:'one'})).toEqual(entry)
    expect(await after.read({kind:'pictures',id:'one'})).toEqual(images)
    expect(await after.read({kind:'entry',id:'missing'})).toBeUndefined()
  })
  it('does not switch on invalid images, stale directory selections or an occupied target',async()=>{
    const {store,create}=await setup()
    const target=await store.pick()
    await expect(store.begin({id:'bogus',count:0})).rejects.toThrow('重新选择')
    const {id}=target
    await store.begin({id,count:1})
    const item={...doc('unsafe'),pictures:{'../escape.png':images['assets/图一.png']}}
    await expect(store.append({id,item})).rejects.toThrow()
    await store.abort(id)
    expect((await create().info()).custom).toBe(false)
    expect(await readdir(root)).toEqual(['profile'])
    const other=await store.pick()
    await store.begin({id:other.id,count:0})
    await mkdir(other.path)
    await writeFile(path.join(other.path,'keep.md'),'keep')
    await expect(store.finish(other.id)).rejects.toThrow('占用')
    await store.abort(other.id)
    expect(await readFile(path.join(other.path,'keep.md'),'utf8')).toBe('keep')
    expect((await create().info()).custom).toBe(false)
  })
  it('retains the old folder, refuses to overwrite edits and never falls back to an empty library',async()=>{
    const {store,create}=await setup()
    const migrate=async()=>{
      const {id,path:dir}=await store.pick()
      await store.begin({id,count:1})
      await store.append({id,item:doc('paper')})
      await store.finish(id)
      return dir
    }
    const old=await migrate()
    const current=await migrate()
    const file=path.join('相同 _ 标题 - paper','slides.md')
    await writeFile(path.join(current,file),'external')
    await expect(store.write([doc('paper')])).rejects.toThrow('外部修改')
    expect(await readFile(path.join(current,file),'utf8')).toBe('external')
    expect(await readFile(path.join(old,file),'utf8')).toBe(doc('paper').entry.source)
    await rename(current,current+'-disconnected')
    const again=create()
    expect(await again.info()).toEqual({path:current,custom:true,unavailable:true})
    await expect(again.write([doc('new')])).rejects.toThrow()
    await symlink(old,current,'dir')
    await expect(again.read({kind:'list'})).rejects.toThrow()
  })
  it('resumes an interrupted index commit and serializes overlapping writes',async()=>{
    const {store,create}=await setup()
    const {id,path:dir}=await store.pick()
    await store.begin({id,count:0})
    await store.finish(id)
    await Promise.all([store.write([doc('a')]),store.write([doc('b')])])
    const {rows}=JSON.parse(await readFile(path.join(dir,'.facet-library.json'),'utf8'))
    expect(rows).toHaveLength(2)
    const row=rows[0]
    const folder=path.join(dir,row.folder)
    await rename(path.join(folder,'slides.md'),path.join(folder,'.'+row.pending+'.tmp'))
    expect((await create().read({kind:'entry',id:'a'})).source).toBe(doc('a').entry.source)
    expect(await readFile(path.join(folder,'slides.md'),'utf8')).toBe(doc('a').entry.source)
  })
})
