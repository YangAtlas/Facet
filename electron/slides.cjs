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

// Only the most recently opened or saved Markdown file has a valid write token.
function createSlideFiles(dialog, window) {
  let active
  async function open() {
    const result = await dialog.showOpenDialog(window(), {
      properties: ['openFile'], filters: [{ name: 'Markdown', extensions: ['md', 'markdown'] }],
    })
    if (result.canceled) return null
    const file = result.filePaths[0]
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
      active = { token: randomUUID(), file, hash: hash(bytes) }
      return { name: path.basename(file), source, token: active.token }
    },
    async images({token, refs}) {
      if (!active || token !== active.token || !Array.isArray(refs)) throw new Error('文稿已切换。')
      return readImages(active.file, refs)
    },
    async save({ token, source, name, images = {} }) {
      if (typeof source !== 'string' || source.includes('\0') || Buffer.byteLength(source) > limit) {
        throw new Error('请保存不超过 4 MB 的 Markdown 文本。')
      }
      if (token && token !== active?.token) throw new Error('文件已切换，请另存为。')
      let file, expected
      if (token) {
        file = active.file
        expected = active.hash
      } else {
        const result = await dialog.showSaveDialog(window(), {
          defaultPath: name + '.md', filters: [{ name: 'Markdown', extensions: ['md'] }],
        })
        if (result.canceled) return null
        file = result.filePath
        checkPath(file)
        if (active?.file === file) expected = active.hash
      }
      if (Object.keys(images).length) {
        if (expected && await fs.readFile(file).then(hash, () => null) !== expected) return {conflict:true}
        await saveImages(file, images)
      }
      const result = await atomicWrite(file, Buffer.from(source, 'utf8'), expected)
      if (result.conflict) return { conflict: true }
      active = { token: randomUUID(), file, hash: result.hash }
      return { token: active.token, name: path.basename(file) }
    },
  }
}
module.exports = { createSlideFiles }
