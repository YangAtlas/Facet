const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { atomicWrite, hash } = require('./storage.cjs')
const { readImages, saveImages } = require('./slide-assets.cjs')

const limit = 4 * 1024 * 1024
function checkPath(file) {
  if (!['.md', '.markdown'].includes(path.extname(file).toLowerCase())) {
    throw new Error('请选择 .md 或 .markdown 文件。')
  }
}

// One capability per open document. Renderer code never supplies a filesystem path.
function createSlideFiles(dialog, window) {
  const files = new Map()
  const find = file => [...files.values()].find(item => item.file === file)
  function remember(file, digest) {
    const entry = { token:randomUUID(), file, hash:digest }
    files.set(entry.token, entry)
    return entry.token
  }
  async function open() {
    const result = await dialog.showOpenDialog(window(), {
      properties: ['openFile'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    })
    if (result.canceled) return null
    checkPath(result.filePaths[0])
    const file = await fs.realpath(result.filePaths[0])
    checkPath(file)
    if ((await fs.stat(file)).size > limit) throw new Error('Markdown 文件超过 4 MB。')
    const bytes = await fs.readFile(file)
    const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    if (source.includes('\0')) throw new Error('请选择 UTF-8 文本文件。')
    return { file, source, bytes }
  }
  return {
    async open() {
      const data = await open()
      if (!data) return null
      const { file, source, bytes } = data
      const token = find(file)?.token ?? remember(file,hash(bytes))
      return { name: path.basename(file), source, token }
    },
    release(token) { files.delete(token) },
    clear() { files.clear() },
    async images({token, refs}) {
      const active = files.get(token)
      if (!active || !Array.isArray(refs)) throw new Error('文稿已切换。')
      return readImages(active.file, refs)
    },
    async save({ token, asCopy, source, name, images = {} }) {
      if (typeof source !== 'string' || source.includes('\0') || Buffer.byteLength(source) > limit) {
        throw new Error('请保存不超过 4 MB 的 Markdown 文本。')
      }
      const active = files.get(token)
      if (token && !active) throw new Error('文件已切换，请另存为。')
      let file, expected
      if (token && !asCopy) {
        file = active.file
        expected = active.hash
      } else {
        const result = await dialog.showSaveDialog(window(), {
          defaultPath: name + '.md', filters: [{ name: 'Markdown', extensions: ['md'] }],
        })
        if (result.canceled) return null
        file = result.filePath
        checkPath(file)
        const target = await fs.realpath(file).catch(error=>{
          if (error.code!=='ENOENT') throw error
          return file
        })
        const owner = find(target)
        if (owner && owner!==active) throw new Error('文件已在另一标签页打开，请选择其他文件。')
        if (owner) expected = owner.hash
      }
      if (Object.keys(images).length) {
        if (expected && await fs.readFile(file).then(hash, () => null) !== expected) return {conflict:true}
        await saveImages(file, images)
      }
      const result = await atomicWrite(file, Buffer.from(source, 'utf8'), expected)
      if (result.conflict) return { conflict: true }
      files.delete(token)
      return { token: remember(await fs.realpath(file),result.hash), name: path.basename(file) }
    },
  }
}
module.exports = { createSlideFiles }
