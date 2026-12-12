import { indexSource } from './structure.mjs'
import fs from 'node:fs'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
export function handle({ files, limit, dir, project=false }, msg) {
  const { id, method, params } = msg
  const structured = limit === 'structure'
  const answer = (result) => ({ jsonrpc: '2.0', id, result })
  const fail = (message) => ({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message },
  })
  const say = (text, isError = false) =>
    answer({ content: [{ type: 'text', text }], isError })
  if (id === undefined) return
  if (method === 'initialize')
    return answer({
      protocolVersion: params.protocolVersion,
      capabilities: { tools: {} },
      serverInfo: { name: 'monte', version: '1.0.0' },
    })
  if (method === 'ping') return answer({})
  if (method === 'tools/list')
    return answer({
      tools: [
        {
          name: 'read',
          description: project ? 'Read a source file. Pass start and end for one-based inclusive lines. For literal search pass search with optional file. Without file or search list available files. Use page to continue the same read.' : structured ? 'Read a file outline with numbered declarations. Pass ids to read one or more complete declarations, or full=true for the entire file.' :
            'Read one file page. Start at page 1 and use the next page number if needed.',
          inputSchema: {
            type: 'object',
            properties: {
              file: project?{type:'string'}:{ type: 'string', enum: Object.keys(files) },
              ...(project?{search:{type:'string'},start:{type:'integer',minimum:1},end:{type:'integer',minimum:1}}:{}),
              ...(structured ? {ids:{type:'array',items:{type:'integer',minimum:1},minItems:1},full:{type:'boolean'}} : {page:{ type: 'integer', minimum: 1 }}),
            },
            required: project?[]:['file'],
            additionalProperties: false,
          },
        },
        {
          name: 'submit',
          description: project?'Submit the changes as a JSON string in code.':'Submit the requested TypeScript source once.',
          inputSchema: {
            type: 'object',
            properties: { code: { type: 'string' } },
            required: ['code'],
            additionalProperties: false,
          },
        },
      ],
    })
  if (method !== 'tools/call') return fail('Unknown method')
  const { file, page = 1, code } = params.arguments || {}
  if (params.name === 'read') {
    if(project){
      const {start=1,end,search}=params.arguments||{}
      if(file!==undefined&&(!Object.hasOwn(files,file)||typeof file!=='string'))return say('Unknown file.',true)
      if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(start)||start<1||end!==undefined&&(!Number.isSafeInteger(end)||end<start))return say('Invalid range.',true)
      if(search!==undefined&&(!search||typeof search!=='string'))return say('Enter a literal search string.',true)
      if(search||!file){
        const rows=[]
        for(const name of file?[file]:Object.keys(files)){
          if(!search)rows.push(name)
          else{
            const lines=files[name].split('\n')
            for(let i=0;i<lines.length&&rows.length<120;i++)if(lines[i].includes(search))rows.push(name+':'+(i+1)+' '+lines[i].slice(0,200))
          }
          if(rows.length>=120&&search)break
        }
        const offset=(page-1)*6000,content=rows.join('\n')
        return say((content.length>offset+6000?'Next page '+(page+1)+'\n':'')+(content.slice(offset,offset+6000)||'No results.'))
      }
      const src=files[file].split('\n').slice(start-1,end).join('\n')
      const k=limit?limit*4:src.length,offset=(page-1)*k
      const body=src.slice(offset,offset+k),more=offset+k<src.length
      if(!body)return say('Empty range.',true)
      fs.appendFileSync(path.join(dir,'reads.jsonl'),JSON.stringify({page,chars:body.length,more,range:start!==1||end!==undefined})+'\n',{mode:0o600})
      return say((more?'Next page '+(page+1):'End of selection')+'\n'+body)
    }
    if (
      typeof file !== 'string' ||
      !Object.hasOwn(files, file) ||
      !Number.isSafeInteger(page) ||
      page < 1
    )
      return say('Choose a valid file and page.', true)
    if (structured) {
      const {ids,full}=params.arguments
      let body
      try {
        const idx=indexSource(files[file],file)
        body=full===true ? files[file] : ids ? idx.read(ids) : (idx.outline || files[file])
      } catch (e) {return say(e.message,true)}
      fs.appendFileSync(path.join(dir,'reads.jsonl'),JSON.stringify({
        file,page:1,chars:body.length,more:false,mode:full?'full':ids?'selected':'outline'
      })+'\n',{mode:0o600})
      return say(body)
    }
    const size = limit ? limit * 4 : files[file].length
    const start = (page - 1) * size
    const body = files[file].slice(start, start + size)
    if (!body) return say('Page outside the file.', true)
    const more = start + size < files[file].length
    fs.appendFileSync(
      path.join(dir, 'reads.jsonl'),
      JSON.stringify({ file, page, chars: body.length, more }) + '\n',
      { mode: 0o600 },
    )
    return say((more ? 'Next page ' + (page + 1) : 'End of file') + '\n' + body)
  }
  if (params.name === 'submit') {
    if (typeof code !== 'string' || !code.trim() || code.length > 64000)
      return say(
        'Expected a nonempty TypeScript module up to 64k characters.',
        true,
      )
    if (fs.existsSync(path.join(dir, 'answer.ts')))
      return say('Already submitted.', true)
    fs.writeFileSync(path.join(dir, 'answer.ts'), code, {
      mode: 0o600,
      flag: 'wx',
    })
    return say('Submission recorded. End the session now.')
  }
  return say('Unknown tool.', true)
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const dir = process.argv[2]
  const input = JSON.parse(
    fs.readFileSync(path.join(dir, 'inputs.json'), 'utf8'),
  )
  for await (const line of createInterface({ input: process.stdin })) {
    try {
      const reply = handle({ ...input, dir }, JSON.parse(line))
      if (reply) console.log(JSON.stringify(reply))
    } catch {
      console.log(
        JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32603, message: 'Tool execution failed' },
        }),
      )
    }
  }
}
