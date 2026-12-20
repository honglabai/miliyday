import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'

const root = resolve('out')
const types = {'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.txt':'text/plain;charset=utf-8','.json':'application/json','.png':'image/png',
  '.jpg':'image/jpeg','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'}
createServer(async (req,res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  const file = resolve(root, '.' + (path === '/' ? '/index.html' : extname(path) ? path : path+'.html'))
  try {
    if (!file.startsWith(root + sep)) throw Error()
    const data = await readFile(file)
    res.writeHead(200,{'Content-Type':types[extname(file)] ?? 'application/octet-stream'})
    res.end(data)
  } catch { res.writeHead(404); res.end() }
}).listen(4186,'127.0.0.1')
