const http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const types={html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',png:'image/png',woff2:'font/woff2',jpg:'image/jpeg',webp:'image/webp',json:'application/json'};
http.createServer((req,res)=>{
  try {
    const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1))||'index.html';
    const file=path.resolve(__dirname,name);
    const type=types[path.extname(file).slice(1)];
    if(!type||!file.startsWith(__dirname+path.sep)||name.split(/[\\/]/).some(s=>s.startsWith('.'))) throw Error();
    const data=fs.readFileSync(file);
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});res.end(data);
  }catch{res.writeHead(404);res.end();}
}).listen(8791,'127.0.0.1',()=>console.log('http://127.0.0.1:8791/index.html#open=et'));
