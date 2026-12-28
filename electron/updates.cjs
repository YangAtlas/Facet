const semver = require('semver')
const {execFile} = require('node:child_process')
const {promisify} = require('node:util')
const path = require('node:path')

const api = 'https://api.github.com/repos/YangAtlas/Facet/releases/latest'

// Older releases have installers but no updater manifests. Check the public
// release first so they don't cause a spurious update failure on every launch.
async function latest(net) {
  const response = await net.fetch(api, {
    headers:{Accept:'application/vnd.github+json'}, credentials:'omit',
    cache:'no-store', signal:AbortSignal.timeout(15000),
  })
  if (!response.ok) throw new Error('GitHub HTTP '+response.status)
  return response.json()
}

async function manualReason(app) {
  if (!app.isPackaged) return '源码运行时请从 GitHub 下载桌面安装包。'
  if (process.platform==='win32') {
    return process.env.PORTABLE_EXECUTABLE_FILE ? '便携版请下载新版本后替换原程序。' : ''
  }
  if (process.platform==='darwin') {
    // Ad-hoc signatures cannot authorize a replacement by Squirrel.Mac.
    try {
      const bundle=path.resolve(process.execPath,'../../..')
      const {stderr}=await promisify(execFile)('/usr/bin/codesign',['-dv','--verbose=2',bundle],{timeout:5000})
      if (/^TeamIdentifier=[A-Z0-9]{10}$/m.test(stderr)) return ''
    } catch { /* Fall back to the official download. */ }
    return '当前 Mac 版本缺少开发者签名，请下载 DMG 手动安装。'
  }
  return '请前往 GitHub 查看此平台的安装方式。'
}

function createUpdates({version, platform, load, reason, updater, send, installing}) {
  let state={version,phase:'idle'}
  function set(phase,details={}) {
    state={version,phase,...details}
    send(state)
    return state
  }
  function failed(message) {
    if (state.phase==='installing') installing(false)
    return set('error',{message})
  }
  if (updater) {
    updater.autoDownload=false
    updater.autoInstallOnAppQuit=false
    updater.allowPrerelease=false
    updater.allowDowngrade=false
    updater.on('error',()=>{
      if (state.phase==='installing') failed('无法安装更新，当前版本已保留。请从 GitHub 下载。')
    })
    updater.on('download-progress',({percent})=>{
      if (state.phase!=='downloading' || !Number.isFinite(percent)) return
      const progress=Math.round(Math.min(100,Math.max(0,percent)))
      if (progress!==state.progress) set('downloading',{next:state.next,progress})
    })
  }
  async function check(automatic=false) {
    if (!['idle','current','available','error'].includes(state.phase)) return state
    const previous=state
    if (!automatic) set('checking')
    try {
      const release=await load()
      const tag=release.tag_name
      if (typeof tag!=='string' || !/^v\d+\.\d+\.\d+$/.test(tag) || !semver.valid(tag) ||
          release.prerelease || release.draft) throw new Error('Expected a stable release')
      const next=tag.slice(1)
      if (automatic && state!==previous) return state
      if (!semver.gt(next,version)) return set('current')
      const manifest=platform==='darwin'?'latest-mac.yml':'latest.yml'
      const manual=await reason() || (!updater || !release.assets?.some(a=>a.name===manifest)
        ? '此版本未提供自动更新包，请从 GitHub 下载。' : '')
      if (automatic && state!==previous) return state
      return set('available',{next,manual})
    } catch {
      if (automatic) return state
      return failed('暂时无法检查更新，请确认网络连接后重试。')
    }
  }
  async function download() {
    if (state.phase!=='available' || state.manual || !updater) return state
    const {next}=state
    set('downloading',{next,progress:0})
    try {
      const result=await updater.checkForUpdates()
      const info=result?.updateInfo
      // Do not install a different release if the feed changed after the prompt.
      if (!result?.isUpdateAvailable || info?.version!==next ||
          !info.files?.length || !info.files.every(f=>/^[A-Za-z0-9+/]{86}==$/.test(f.sha512) && /^Facet-[\w.-]+\.(exe|zip|dmg)$/.test(f.url))) {
        return failed('更新清单已变化或不完整，请重新检查版本。')
      }
      await updater.downloadUpdate()
      return set('ready',{next})
    } catch {
      return failed('更新包下载或校验失败。请重试，或从 GitHub 下载。')
    }
  }
  function install() {
    if (state.phase!=='ready') return state
    set('installing',{next:state.next})
    installing(true)
    try { updater.quitAndInstall(true,true) }
    catch { return failed('启动安装失败，请从 GitHub 下载新版。') }
    return state
  }
  return {check,download,install,get:()=>state}
}

function desktopUpdates({app,net,send,installing}) {
  const supported=app.isPackaged && ['win32','darwin'].includes(process.platform) && !process.env.PORTABLE_EXECUTABLE_FILE
  const service=createUpdates({
    version:app.getVersion(), platform:process.platform, load:()=>latest(net),
    reason:()=>manualReason(app), updater:supported?require('electron-updater').autoUpdater:null,
    send,installing,
  })
  if (app.isPackaged) {
    setTimeout(()=>void service.check(true),10000).unref()
    setInterval(()=>void service.check(true),6*60*60*1000).unref()
  }
  return service
}

module.exports={createUpdates,desktopUpdates}
