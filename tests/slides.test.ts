import { describe, it, expect } from 'vitest'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseDeck, slice, appendBlock, pageAction, setHeading, pageAt, setName, textareaEdit } from '../src/slides/markdown'

describe('Markdown slides', () => {
  it('edits one span without normalizing other line endings or discarding metadata', () => {
    const original = '---\r\n# comment\ncustom: 1\r\ntitle: Test\n---\n## Old\r\n\r\nBody\n'
    expect(textareaEdit(original, original.replace(/\r/g, '').replace('Old', 'New'), '\r\n')).toBe(original.replace('Old','New'))
    const renamed = setName(parseDeck(original), '图表 "A"')
    expect(renamed).toBe(original.replace('Test','"图表 \\"A\\""'))
    expect(parseDeck(renamed).title).toBe('图表 "A"')
  })
  it('changes only a heading, including with a BOM, metadata, unknown blocks and Windows newlines', () => {
    const text = ['\uFEFF---', 'title: "汇报"', 'unknown: true', '---', '# 问题', '## 一', '',
      '::: custom', '---', '::: nested', '', '保持原文', ':::', ':::', '', '---  ', '## 二', 'x  ', ''].join('\r\n')
    const deck = parseDeck(text)
    expect(deck.title).toBe('汇报')
    expect(deck.pages.map(p => p.section)).toEqual(['问题', '问题'])
    expect(deck.pages[0].blocks).toHaveLength(1)
    expect(setHeading(deck, deck.pages[1], 'title', '修改')).toBe(text.replace('## 二', '## 修改'))
    expect(pageAt(deck, text.indexOf('二'))).toBe(1)
  })

  it.each([['~~~ts', '~~~'], ['\x60\x60\x60\x60js', '\x60\x60\x60\x60'], ['$$', '$$'],
    ['\\[', '\\]'], ['<!--', '-->'], ['::: evidence', ':::']])('protects lines inside %s', (start, end) => {
    const text = [start, '---', '## bogus', '', '---', end, '---', '## 标题'].join('\n')
    const deck = parseDeck(text)
    expect(deck.pages).toHaveLength(2)
    expect(deck.pages[0].title).toBeUndefined()
    expect(deck.pages[1].title?.value).toBe('标题')
    expect(deck.issue).toBe('')
  })

  it('preserves empty pages and edits a page without headings', () => {
    const deck = parseDeck('---\n正文\n---\n')
    expect(deck.pages).toHaveLength(3)
    expect(setHeading(deck, deck.pages[1], 'title', '观察')).toBe('---\n## 观察\n正文\n---\n')
    expect(pageAction(parseDeck(''), 0, 'remove')).toEqual({ source: '', index: 0 })
    expect(parseDeck(pageAction(parseDeck(''), 0, 'insert').source).pages).toHaveLength(2)
  })

  it('keeps page content, boundaries and selection through structural edits', () => {
    const deck = parseDeck('---\ntitle: 测试\n---\n## A\n\nfirst\n---\n## B\n\nlast')
    const moved = pageAction(deck, 1, 'move', 0)
    expect(moved.index).toBe(0)
    expect(moved.source).toBe('---\ntitle: 测试\n---\n## B\n\nlast\n---\n## A\n\nfirst\n')
    const copy = pageAction(parseDeck(moved.source), 0, 'copy')
    expect(copy.index).toBe(1)
    expect(pageAction(parseDeck(copy.source), 1, 'remove').source).toBe(moved.source)
    const inserted = appendBlock(deck, deck.pages[0], '> 结果')
    expect(slice(inserted.source, inserted.span)).toBe('> 结果')
    expect(parseDeck(inserted.source).pages[1].title?.value).toBe('B')
  })

  it('guards against structural changes while a block is unfinished', () => {
    const deck = parseDeck('## 公式\n\n$$\n---\n## 仍在输入')
    expect(deck.issue).toBeTruthy()
    expect(pageAction(deck, 0, 'insert').source).toBe(deck.source)
  })
})

const { createSlideFiles } = createRequire(import.meta.url)('../electron/slides.cjs')
it('desktop Markdown I/O keeps the BOM, detects external changes and never targets .facet archives', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'facet-md-'))
  try {
    let file = path.join(dir, 'test.md')
    const original = '\uFEFF## 测试\r\n'
    await writeFile(file, original)
    const files = createSlideFiles({
      showOpenDialog: async () => ({filePaths: [file]}),
      showSaveDialog: async () => ({filePath: file}),
    }, () => undefined)
    const opened = await files.open()
    expect(opened.source).toBe(original)
    const saved = await files.save({token: opened.token, source: '## 变化'})
    expect(await readFile(file + '.bak', 'utf8')).toBe(original)
    expect(await readFile(file, 'utf8')).toBe('## 变化')
    await writeFile(file, 'external')
    expect(await files.save({token: saved.token, source: 'x'})).toEqual({conflict: true})
    expect(await readFile(file, 'utf8')).toBe('external')
    file = path.join(dir, 'notes.facet')
    await writeFile(file, 'archive')
    await expect(files.save({source: 'x', name: 'test'})).rejects.toThrow('.md')
    await expect(files.open()).rejects.toThrow('.md')
    expect(await readFile(file, 'utf8')).toBe('archive')
  } finally {
    await rm(dir, {recursive: true, force: true})
  }
})

it('keeps file access separate across tabs and releases closed and replaced capabilities',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'facet-tabs-'))
  try {
    const first=path.join(dir,'a.md'),second=path.join(dir,'b.md')
    await writeFile(first,'a')
    await writeFile(second,'b')
    let chosen=first
    const files=createSlideFiles({
      showOpenDialog:async()=>({filePaths:[chosen]}),
      showSaveDialog:async()=>({filePath:chosen}),
    },()=>undefined)
    const a=await files.open()
    chosen=second
    const b=await files.open()
    expect((await files.open()).token).toBe(b.token)
    await expect(files.save({token:a.token,asCopy:true,source:'overwrite'})).rejects.toThrow('另一标签页')
    expect(await readFile(second,'utf8')).toBe('b')
    const saved=await files.save({token:a.token,source:'a2'})
    expect(await readFile(first,'utf8')).toBe('a2')
    await expect(files.save({token:a.token,source:'old'})).rejects.toThrow()
    await writeFile(second,'external')
    expect(await files.save({token:b.token,source:'b2'})).toEqual({conflict:true})
    chosen=path.join(dir,'copy.md')
    const copy=await files.save({token:saved.token,asCopy:true,source:'copy'})
    expect(await readFile(first,'utf8')).toBe('a2')
    await expect(files.images({token:saved.token,refs:[]})).rejects.toThrow()
    files.release(copy.token)
    await expect(files.save({token:copy.token,source:'closed'})).rejects.toThrow()
    files.clear()
    await expect(files.save({token:b.token,source:'closed'})).rejects.toThrow()
  } finally {await rm(dir,{recursive:true,force:true})}
})
