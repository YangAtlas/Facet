import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, writeFile, rm, mkdir, rename, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseDeck, setMeta } from '../src/slides/markdown'
import { applyLayout, components, directive, layouts } from '../src/slides/catalog'
import { imageKey, figureFields, figureLink, references } from '../src/slides/assets'

const { createSlideFiles } = createRequire(import.meta.url)('../electron/slides.cjs')
const { saveImages } = createRequire(import.meta.url)('../electron/slide-assets.cjs')
const png = await readFile('src/assets/zju-wordmark.png')
const pngData = 'data:image/png;base64,' + png.toString('base64')
const ref = 'assets/实验 1.png'
const text = '## 实验\n\n' + figureLink(ref,'示意图','作者自绘')

describe('academic layouts', () => {
  it.each(layouts)('adds $name on a separate page and leaves existing blocks intact', layout => {
    const next = applyLayout(parseDeck(text),0,layout)
    const result = parseDeck(next.source)
    expect(result.issue).toBe('')
    expect(result.pages).toHaveLength(2)
    expect(next.source.startsWith(text)).toBe(true)
    expect(result.pages[1].title?.value).toBe(layout.title)
    expect(directive(layout.body)).toBeDefined()
    const page = applyLayout(parseDeck('## Original'),0,layout)
    expect(parseDeck(page.source).pages[0].title?.value).toBe('Original')
  })
  it('preserves unknown metadata and the body during theme edits',()=>{
    const raw = '---\r\ntitle: Results\r\nother: true\r\n---\r\n' + text
    const next = setMeta(parseDeck(raw),'author','Y. Zhang')
    expect(next).toContain('other: true\r\n')
    expect(next.endsWith(text)).toBe(true)
    expect(parseDeck(next).meta.author).toBe('Y. Zhang')
    expect(components.every(c => parseDeck(c.value).pages.length===1)).toBe(true)
  })
})

describe('portable image references', () => {
  it('decodes Markdown once and encodes unmatched parentheses in file names',()=>{
    for (const key of ['assets/95%.png','assets/率)实验.png','assets/图%20.png','assets/图%2F.png']) {
      const link=figureLink(key,'原图')
      expect(figureFields(link)?.key).toBe(key)
      expect([...references(parseDeck(link)).keys()]).toEqual([key])
    }
  })
  it('preserves labels, escaped paths and credits and skips code samples',()=>{
    const link = figureLink(ref,'图 [1]','A "B"')
    expect(figureFields(link)).toEqual({caption:'图 [1]',key:ref,credit:'A "B"',width:100})
    const source = text + '\n\n---\n\n::: figure-left\n'+link+'\n+++\nabc\n:::\n\n\x60\x60\x60md\n' + link + '\n\x60\x60\x60'
    expect(references(parseDeck(source)).get(ref)).toEqual([1,2])
    for (const value of ['file:///tmp/a.png','../a.png','http://x/a.png','a/%2e%2e/a.png','C:\\a.jpg','/tmp/a.png','a.svg']) {
      expect(imageKey(value)).toBe('')
    }
  })
  it('reopens after a directory move, copies on Save As, refuses collisions, escapes and symlinks',async()=>{
    const root = await mkdtemp(path.join(tmpdir(),'facet-images-'))
    try {
      const old = path.join(root,'old'), current = path.join(root,'current'), copy = path.join(root,'copy')
      await mkdir(old); await mkdir(copy)
      let file = path.join(old,'slides.md')
      const files = createSlideFiles({
        showOpenDialog:async()=>({filePaths:[file]}),
        showSaveDialog:async()=>({filePath:file}),
      },()=>undefined)
      const images = {[ref]:pngData}
      await files.save({source:text,name:'稿件',images})
      expect(await readFile(path.join(old,ref))).toEqual(png)
      await rename(old,current)
      file = path.join(current,'slides.md')
      const {token} = await files.open()
      await writeFile(path.join(root,'private.png'),png)
      await symlink(root,path.join(current,'alias'),'dir')
      await symlink(path.join(root,'private.png'),path.join(current,'link.png'))
      expect(await files.images({token,refs:[ref,'alias/private.png','../private.png','link.png','missing.png']})).toEqual(images)
      await expect(files.images({token:'stale',refs:[ref]})).rejects.toThrow()
      for(const key of ['../escape.png','link.png','alias/write.png','assets/file.tex']) {
        await expect(saveImages(file,{[key]:pngData})).rejects.toThrow()
      }
      await expect(readFile(path.join(root,'write.png'))).rejects.toThrow()
      file = path.join(copy,'slides.md')
      const result = await files.save({name:'copy',source:text,images})
      expect(await readFile(path.join(copy,ref))).toEqual(png)
      await expect(files.save({token:result.token,source:'changed',images:{[ref]:pngData.slice(0,128)}})).rejects.toThrow('不同')
      expect(await readFile(file,'utf8')).toBe(text)
      await files.save({token:result.token,source:'## Removed'})
      expect(await readFile(path.join(copy,ref))).toEqual(png)
    } finally { await rm(root,{recursive:true,force:true}) }
  })
})
