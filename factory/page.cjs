/* Claude Code PostToolUse hook. No source contents are logged. */
const fs=require('node:fs')
function page(event,limit){
  const input=event.tool_input||{}, reply=event.tool_response
  if(!reply||typeof reply!=='object'||!Number.isInteger(limit)||limit<1)return
  const bash=event.tool_name==='Bash'
  let content,file,first
  if(bash){
    // Only unambiguous single-file cat, no flags, redirects or command chains.
    const match=/^\s*cat\s+(?:--\s+)?([\w./@][\w./@+-]*)\s*$/.exec(input.command||'')
    if(!match||reply.stderr||reply.isImage||reply.interrupted||reply.backgroundTaskId)return
    file=match[1];content=reply.stdout;first=1
  }else if(event.tool_name==='Read'&&reply.type==='text'&&reply.file){
    content=reply.file.content;file=input.file_path
    first=reply.file.startLine??input.offset??1
  }else return
  if(!Number.isInteger(first)||first<1||typeof content!=='string'||!file||!/[.](?:[mc]?[jt]sx?|py|go|rs|css|html|vue|sql|sh)$/i.test(file)||content.length<=limit||content.includes('\0'))return
  const cut=content.lastIndexOf('\n',limit)
  if(cut<=0)return
  const shortened=content.slice(0,cut),count=shortened.split('\n').length,next=first+count
  const notice='[Paged source] More lines are available. Continue with Read on the same file at offset '+next+' or request a specific range.'
  const body=shortened+'\n'+notice
  const updatedToolOutput=bash?{...reply,stdout:body}:{...reply,file:{...reply.file,content:body,numLines:count}}
  return {hookSpecificOutput:{hookEventName:'PostToolUse',updatedToolOutput}}
}
if(require.main===module){
 try{
  const event=JSON.parse(fs.readFileSync(0,'utf8')),limit=Number(process.argv[2])
  const changed=page(event,limit)
  if(changed)process.stdout.write(JSON.stringify(changed))
 }catch{} // Unrecognised inputs always pass through.
}
module.exports={page}
