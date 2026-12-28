import {describe,it,expect,vi} from 'vitest'
import {createRequire} from 'node:module'
import {EventEmitter} from 'node:events'
const {createUpdates}=createRequire(import.meta.url)('../electron/updates.cjs')

function service() {
  const info={version:'0.2.10',files:[{url:'Facet-0.2.10-win-x64-setup.exe',sha512:'A'.repeat(86)+'=='}]}
  const release={tag_name:'v0.2.10',assets:[{name:'latest.yml'}]}
  const load=vi.fn(async()=>release)
  const updater=Object.assign(new EventEmitter(),{
    checkForUpdates:vi.fn(async()=>({isUpdateAvailable:true,updateInfo:info})),
    downloadUpdate:vi.fn(async()=>{}),quitAndInstall:vi.fn(),
  })
  const reason=vi.fn(async()=>'')
  const installing=vi.fn(),send=vi.fn()
  const updates=createUpdates({version:'0.2.9',platform:'win32',load,updater,reason,installing,send})
  return {updates,updater,load,info,reason,installing,release}
}
describe('desktop updates',()=>{
  it('announces a new stable version without downloading it, validates and installs only once',async()=>{
    const {updates,updater,installing}=service()
    expect(updater).toMatchObject({autoDownload:false,autoInstallOnAppQuit:false,allowPrerelease:false,allowDowngrade:false})
    await updates.check(true)
    expect(updates.get()).toMatchObject({phase:'available',next:'0.2.10'})
    updates.install()
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
    const pending=updates.download()
    updater.emit('download-progress',{percent:36.91})
    expect(updates.get()).toMatchObject({phase:'downloading',progress:37})
    await Promise.all([pending,updates.download(),updates.check(true)])
    expect(updater.downloadUpdate).toHaveBeenCalledOnce()
    expect(updates.get().phase).toBe('ready')
    updates.install()
    updates.install()
    expect(installing).toHaveBeenCalledWith(true)
    expect(updater.quitAndInstall).toHaveBeenCalledExactlyOnceWith(true,true)
    updater.emit('error',new Error('not signed'))
    expect(installing).toHaveBeenLastCalledWith(false)
    expect(updates.get().phase).toBe('error')
  })
  it('never offers an old, same, malformed or prerelease tag',async()=>{
    for (const tag of ['v0.1.3','v0.2.9','v1.0.0-beta.1','v1.2.3/other']) {
      const {updates,release,updater}=service()
      release.tag_name=tag
      await updates.check(true)
      await updates.download()
      expect(updates.get().next).toBeUndefined()
      expect(updater.checkForUpdates).not.toHaveBeenCalled()
    }
  })
  it('falls back to the release page for unsigned builds and missing manifests',async()=>{
    const {updates,reason,release,updater}=service()
    reason.mockResolvedValueOnce('未签名')
    expect((await updates.check()).manual).toBe('未签名')
    await updates.download()
    release.assets=[]
    expect((await updates.check()).manual).toContain('GitHub')
    await updates.download()
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
  })
  it('keeps automatic checks quiet offline and offers a manual retry',async()=>{
    const {updates,load}=service()
    load.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'))
    expect((await updates.check(true)).phase).toBe('idle')
    expect((await updates.check()).phase).toBe('error')
    expect((await updates.check()).phase).toBe('available')
  })
  it('rejects a changed release, missing integrity data and failed downloads',async()=>{
    const {updates,info,updater}=service()
    await updates.check()
    info.version='0.2.11'
    expect((await updates.download()).phase).toBe('error')
    await updates.check()
    info.version='0.2.10'
    info.files[0].sha512=''
    expect((await updates.download()).phase).toBe('error')
    expect(updater.downloadUpdate).not.toHaveBeenCalled()
    await updates.check()
    info.files[0].sha512='A'.repeat(86)+'=='
    updater.downloadUpdate.mockRejectedValueOnce(new Error('digest mismatch'))
    expect((await updates.download()).phase).toBe('error')
    updates.install()
    expect(updater.quitAndInstall).not.toHaveBeenCalled()
  })
})
