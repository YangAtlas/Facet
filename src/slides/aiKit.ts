import JSZip from 'jszip'
import guide from '../../skills/facet/SKILL.md?raw'
import metadata from '../../skills/facet/agents/openai.yaml?raw'
import cli from '../../skills/facet/scripts/facet.cjs?raw'
import {deliver} from './deliver'

export async function exportAIKit() {
  const zip=new JSZip()
  zip.file('facet/SKILL.md',guide)
  zip.file('facet/agents/openai.yaml',metadata)
  zip.file('facet/scripts/facet.cjs',cli)
  return deliver('Facet-AI','zip',await zip.generateAsync({type:'uint8array',compression:'DEFLATE'}))
}
