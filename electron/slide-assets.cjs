const fs = require('node:fs/promises')
const path = require('node:path')
const { constants } = require('node:fs')

const maxImage = 16 * 1024 * 1024
const maxProject = 64 * 1024 * 1024
const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }

function checkImage(ref, data) {
  const type = mime[path.extname(ref).slice(1).toLowerCase()]
  if (!data.length || data.length > maxImage) throw new Error('图片需要小于 16 MB。')
  const actual = data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'image/png'
    : data.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'image/jpeg'
    : data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp' : null
  if (!type || type !== actual) throw new Error('图片格式或扩展名不正确。')
  return type
}

// Only regular raster files below the user-selected document folder are accessible.
async function resolveImage(root, ref, create) {
  if (typeof ref !== 'string' || !/\.(?:png|jpe?g|webp)$/i.test(ref) || /[\\:\0-\x1f]/.test(ref)) {
    throw new Error('图片路径无效。')
  }
  const parts = ref.split('/')
  if (parts.some(p => !p || p.startsWith('.') || /[. ]$/.test(p))) throw new Error('图片路径须位于文稿目录内。')
  const name = parts.pop()
  let dir = root
  for (const part of parts) {
    dir = path.join(dir, part)
    if (create) {
      try { await fs.mkdir(dir) } catch (e) { if (e.code !== 'EEXIST') throw e }
    }
    const stat = await fs.lstat(dir)
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('图片目录不能是链接。')
  }
  const relative = path.relative(root, await fs.realpath(dir))
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('图片路径超出文稿目录。')
  return path.join(dir, name)
}

async function readImage(file, ref) {
  const stat = await fs.lstat(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxImage) throw new Error('图片不可用。')
  const h = await fs.open(file, constants.O_RDONLY | (constants.O_NOFOLLOW || 0))
  try {
    const data = await h.readFile()
    checkImage(ref, data)
    return data
  } finally { await h.close() }
}

async function readImages(file, refs) {
  const root = await fs.realpath(path.dirname(file))
  const images = {}
  let size = 0
  for (const ref of new Set(refs)) {
    try {
      const data = await readImage(await resolveImage(root, ref, false), ref)
      if (size + data.length > maxProject) break
      size += data.length
      images[ref] = 'data:' + checkImage(ref, data) + ';base64,' + data.toString('base64')
    } catch { /* An unresolved reference is shown with a relink action in the editor. */ }
  }
  return images
}

async function saveImages(file, images) {
  const root = await fs.realpath(path.dirname(file))
  let size = 0
  const pending = []
  for (const [ref, src] of Object.entries(images)) {
    const match = /^data:image\/(?:png|jpeg|webp);base64,/.exec(src)
    if (!match) throw new Error('图片数据无效。')
    const data = Buffer.from(src.slice(match[0].length), 'base64')
    checkImage(ref, data)
    size += data.length
    if (size > maxProject) throw new Error('当前演示引用的图片总大小超过 64 MB。')
    const target = await resolveImage(root, ref, true)
    try {
      const existing = await readImage(target, ref)
      if (!existing.equals(data)) throw new Error(ref + ' 已存在且内容不同，请更换图片或另存到空目录。')
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
      pending.push({target, data})
    }
  }
  for (const {target, data} of pending) {
    await fs.writeFile(target, data, {flag:'wx', mode:0o600})
  }
}

module.exports = { readImages, saveImages }
