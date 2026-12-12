// Sidecar for the check containers, which have no other route out: a proxy that reaches the listed hosts and nothing else.
// next/font/google downloads its fonts during next build, and some browser tests read a public service.
import http from 'node:http'
import net from 'node:net'
const allowed=new Set((process.env.ALLOWED_HOSTS||'').split(',').map(h=>h.trim().toLowerCase()).filter(h=>/^[a-z0-9.-]+$/.test(h)).map(h=>h+':443'))
const server=http.createServer((req,res)=>{res.writeHead(403);res.end()})
server.on('connect',(req,client)=>{
 client.on('error',()=>{})
 if(!allowed.has(String(req.url).toLowerCase())){client.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
 const host=req.url.slice(0,req.url.lastIndexOf(':'))
 const upstream=net.connect(443,host,()=>{client.write('HTTP/1.1 200 Connection Established\r\n\r\n');upstream.pipe(client);client.pipe(upstream)})
 upstream.on('error',()=>client.destroy())
 client.on('close',()=>upstream.destroy())
})
server.listen(8080,'0.0.0.0')
