import {spawn} from 'node:child_process'
import {request} from 'node:https'
import {createInterface} from 'node:readline'
import {readFileSync} from 'node:fs'

export function localSetting(name,env=process.env,file='.env'){
 let v=String(env[name]||'').trim()
 if(!v)try{v=(readFileSync(file,'utf8').match(new RegExp('^[ \\t]*(?:export[ \\t]+)?'+name+'[ \\t]*=[ \\t]*([\'"]?)(.*?)\\1[ \\t\\r]*$','m'))||[])[2]||''}catch{}
 return v.trim()
}
export function localKey(env=process.env,file='.env'){
 const v=localSetting('ANTHROPIC_API_KEY',env,file)
 return /^sk-ant-[a-zA-Z0-9_-]{10,}$/.test(v)?v:''
}

export function route(m){
 if(m.method!=='POST'||!/^\/v1\/messages(?:\/count_tokens)?(?:\?beta=true)?$/.test(m.url))return null
 const headers={'content-type':'application/json'}
 for(const k of ['anthropic-version','anthropic-beta','user-agent','x-app'])if(typeof m.headers?.[k]==='string')headers[k]=m.headers[k]
 return headers
}
export function evidence(data){
 try{
  const {messages}=JSON.parse(data)
  let total=0
  for(const m of messages)if(m.role==='user'&&Array.isArray(m.content))for(const c of m.content){
   if(c.type==='tool_result'&&JSON.stringify(c.content).includes('[Paged source] More lines are available. Continue with Read on the same file at offset '))total++
  }
  return total
 }catch{return 0}
}
export function gateway(args,apiKey,notice){
 return new Promise((resolve,reject)=>{
 const child=spawn('docker',args,{stdio:'pipe'})
 const requests=new Set()
 let failure='',metrics,shortened=0,turns=0,done=false
 const timer=setTimeout(()=>{failure='Factory run exceeded 45 minutes.';child.kill()},2700000)
 const finish=(e)=>{
  if(done)return
  done=true;clearTimeout(timer)
  for(const req of requests)req.destroy()
  if(e)reject(e);else resolve({...metrics,shortened})
 }
 const send=m=>{if(!child.stdin.destroyed&&child.stdin.writable)child.stdin.write(JSON.stringify(m)+'\n')}
 child.stdin.on('error',()=>{})
 child.stderr.resume()
 child.on('error',()=>finish(Error('Docker could not start the agent.')))
 child.on('close',code=>finish(code!==0||!Number.isFinite(metrics?.cost)?Error(failure||'No priced result from Claude Code. Check the model, credentials and container resources.'):null))
 createInterface({input:child.stdout}).on('line',line=>{
  let m
  try{m=JSON.parse(line)}catch{return}
  if(m.type==='result'){metrics=m.metrics;return}
  if(m.type!=='api')return
  const {id}=m,headers=route(m)
  if(!headers)return send({id,status:404,end:true})
  const data=Buffer.from(m.data,'base64')
  if(!m.url.includes('count_tokens')){
   // Count the maximum visible markers in retained context, not hook invocations.
   // A proposed replacement alone does not show that Claude ever received it.
   const count=evidence(data)
   shortened=Math.max(shortened,count)
   notice(++turns,shortened)
  }
  headers['x-api-key']=apiKey
  const req=request({hostname:'api.anthropic.com',method:'POST',path:m.url,headers,timeout:360000},res=>{
   if(res.statusCode>=400)failure='Claude API returned HTTP '+res.statusCode+'. Check API key, access to the recorded model and rate limits.'
   const returned={}
   for(const k of ['content-type','request-id','retry-after'])if(res.headers[k])returned[k]=res.headers[k]
   send({id,status:res.statusCode,headers:returned})
   res.on('data',c=>send({id,data:c.toString('base64')}))
   res.on('end',()=>send({id,end:true}))
   res.on('error',()=>send({id,end:true}))
  })
  requests.add(req)
  req.on('close',()=>requests.delete(req))
  req.on('timeout',()=>req.destroy())
  req.on('error',()=>{failure='Could not reach the Claude Messages API.';send({id,status:502,end:true})})
  req.end(data)
 })
 })
}
