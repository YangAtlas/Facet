import {createReadStream} from 'node:fs'
import {readFile,stat} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {load} from 'js-yaml'
import {packageAI} from './package-ai.mjs'

const [, ,platform,dir='release']=process.argv
const {version}=JSON.parse(await readFile('package.json','utf8'))
assert(['mac','win'].includes(platform))
const manifest=platform==='mac'?'latest-mac.yml':'latest.yml'
const update=load(await readFile(join(dir,manifest),'utf8'))
assert.equal(update.version,version)
const targets=platform==='mac'
  ? ['arm64','x64'].map(arch=>'Facet-'+version+'-mac-'+arch+'.zip')
  : ['Facet-'+version+'-win-x64-setup.exe']
const installers=platform==='mac'
  ? targets.map(name=>name.replace(/\.zip$/,'.dmg'))
  : ['Facet-'+version+'-win-x64-portable.exe']
for (const name of installers) {
  assert((await stat(join(dir,name))).size>0,'Empty installer '+name)
}
for (const name of targets) {
  const entry=update.files.find(f=>f.url===name)
  assert(entry,manifest+' is missing '+name)
  const file=join(dir,name)
  assert.equal(entry.size,(await stat(file)).size)
  assert((await stat(file+'.blockmap')).size>0)
  const hash=createHash('sha512')
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  assert.equal(entry.sha512,hash.digest('base64'),'Digest mismatch for '+name)
}
console.log('Verified',manifest,'for',targets.join(', '))

// The workflow uploads release/*.zip. Produce the platform-independent kit
// once, after electron-builder has finished generating both Mac update ZIPs.
if (platform==='mac') await packageAI(dir,version)
