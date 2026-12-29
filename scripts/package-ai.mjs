import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import JSZip from 'jszip'

// Only ship the same three files as Settings. Never archive the user's skills
// directory or include development files from the build machine.
export async function packageAI(dir,version) {
  const entries=['facet/SKILL.md','facet/agents/openai.yaml','facet/scripts/facet.cjs']
  const zip=new JSZip()
  for(const name of entries) {
    const data=await readFile(join('skills',name))
    assert(data.length>0,'Empty AI kit entry '+name)
    zip.file(name,data)
  }
  const file=join(dir,'Facet-'+version+'-AI.zip')
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})
  const kit=await JSZip.loadAsync(bytes,{checkCRC32:true})
  assert.deepEqual(Object.keys(kit.files).filter(name=>!kit.files[name].dir).sort(),entries)
  const cwd=await mkdtemp(join(tmpdir(),'facet-release-'))
  try {
    await writeFile(join(cwd,'facet.cjs'),await kit.file(entries[2]).async('nodebuffer'))
    const run=(...args)=>JSON.parse(execFileSync(process.execPath,['facet.cjs',...args],{cwd,encoding:'utf8'}))
    assert.equal(run('--version').version,version)
    assert.equal(run('new','demo.md','--template','组会汇报').ok,true)
    assert.equal(run('check','demo.md').ok,true)
  } finally {
    await rm(cwd,{recursive:true,force:true})
  }
  await writeFile(file,bytes)
  console.log('Verified offline AI kit',file)
}
