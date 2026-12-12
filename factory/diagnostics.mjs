import {stripVTControlCharacters} from 'node:util'

// Only a short excerpt from a failed check goes to the loopback UI.
export function diagnostic(command,r){
 const output=stripVTControlCharacters([r.stdout,r.stderr].filter(Boolean).join('\n'))
  .replace(/\b(?:sk-ant-|gh[pousr]_|github_pat_)[\w-]+/gi,'[removed]')
  .replace(/(bearer\s+|(?:password|token|secret|api[_-]?key)\s*[:=]\s*)\S+/gi,'$1[removed]')
  .trim()
 const reason=r.error?.code||r.signal||('exit '+r.status)
 const log=output.length>3200?output.slice(0,1200)+'\n…\n'+output.slice(-1900):output
 return command+' · '+reason+'\n'+(log||'No output captured.')
}
