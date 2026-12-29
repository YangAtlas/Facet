import {readFile} from 'node:fs/promises'
import {build} from 'vite'

// A single offline Node executable, also distributed via Settings. Bundle the same
// parser, template sources, formula renderer and local image checks as the editor.
const licenses=await Promise.all(['LICENSE','node_modules/marked/LICENSE.md',
  'node_modules/katex/LICENSE','node_modules/jszip/LICENSE.markdown'].map(f=>readFile(f,'utf8')))
const {version}=JSON.parse(await readFile('package.json','utf8'))
await build({
  configFile:false,publicDir:false,logLevel:'error',
  define:{__FACET_VERSION__:JSON.stringify(version)},
  build:{
    target:'node20',outDir:'skills/facet/scripts',emptyOutDir:false,
    lib:{entry:'src/cli/main.ts',formats:['cjs'],fileName:()=> 'facet.cjs'},
    commonjsOptions:{include:[/node_modules/,/slide-assets\.cjs$/]},
    rollupOptions:{external:/^node:/,output:{
      banner:'#!/usr/bin/env node\n/*! Facet '+version+'\n'+licenses.join('\n').replaceAll('*/','* /')+'\n*/',
    }},
  },
})
