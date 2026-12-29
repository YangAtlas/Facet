import {Marked} from 'marked'

export const markdown = new Marked({
  extensions: [{
    name:'annotation',level:'inline',
    start(text) { return text.search(/:(?:icon|badge)\[|==/) },
    tokenizer(text) {
      const token = /^:(icon|badge)\[([^\]\n]+)\]/.exec(text)
      if (token) return {type:token[1],raw:token[0],text:token[2]}
      const mark = /^==([^=\n]+)==/.exec(text)
      if (mark) return {type:'highlight',raw:mark[0],text:mark[1]}
    },
  },{
    name: 'inlineMath',
    level: 'inline',
    start: text => text.indexOf('$'),
    tokenizer(text) {
      const match = /^\$((?:\\.|[^$\\\n])+?)\$/.exec(text)
      if (match) return { type: 'inlineMath', raw: match[0], text: match[1] }
    },
  }],
})
