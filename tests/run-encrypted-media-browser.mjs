import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve,extname,sep} from "node:path";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
const suite=process.argv[2]||"encrypted-media-browser";
if(!["encrypted-media-browser","status-view-avatars","room-recovery-browser","backup-simple-browser","backup-buttons-browser","room-media-controls-browser"].includes(suite))throw Error("Suite desconocida");
const profile=await mkdtemp(join(tmpdir(),"klk-outbox-browser-"));
const root=resolve(".");
const browser=process.env.KLK_CHROME||"google-chrome";
let receiver=null;
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/__result"&&req.method==="POST"){
   let body="";for await(const chunk of req){body+=chunk;if(body.length>16000)throw Error("Resultado demasiado grande");}
   const data=JSON.parse(body);res.end("ok");receiver?.(data);return;
  }
  const file=resolve(root,"."+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+sep)||![".html",".mjs",".js"].includes(extname(file))){res.writeHead(404).end();return;}
  res.setHeader("Content-Type",extname(file)===".html"?"text/html; charset=utf-8":"text/javascript; charset=utf-8");res.end(await readFile(file));
 }catch{res.writeHead(404).end();}
});
server.listen(0,"127.0.0.1");await once(server,"listening");
const port=server.address().port;
async function closeBrowser(child,closed){
 try{
  const devtools=await readFile(join(profile,"DevToolsActivePort"),"utf8");
  const [debugPort,path]=devtools.trim().split("\n");
  const ws=new WebSocket("ws://127.0.0.1:"+debugPort+path);
  await Promise.race([new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;}),delay(3000).then(()=>{throw Error("DevTools timeout");})]);
  ws.send(JSON.stringify({id:1,method:"Browser.close"}));
  await Promise.race([closed,delay(5000).then(()=>{throw Error("Browser close timeout");})]);
  ws.close();
 }catch{child.kill("SIGTERM");await Promise.race([closed,delay(5000)]);if(child.exitCode===null&&child.signalCode===null)child.kill("SIGKILL");await closed;}
}
async function run(phase){
 await rm(join(profile,"DevToolsActivePort"),{force:true});
 let resolveResult;const result=new Promise(r=>resolveResult=r);
 receiver=r=>{if(r.phase===phase)resolveResult(r);};
 const child=spawn(browser,["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-popup-blocking","--remote-debugging-port=0","--no-first-run","--no-default-browser-check","--user-data-dir="+profile,"http://127.0.0.1:"+port+"/tests/"+suite+".html?phase="+phase],{stdio:"ignore"});
 const closed=new Promise(r=>{child.once("exit",r);child.once("error",r);});
 let timer;
 try{
  const outcome=await Promise.race([result,closed.then(()=>{throw Error("El navegador se cerró antes de devolver el resultado.");}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Tiempo agotado en fase "+phase)),45000);})]);
  if(!outcome.ok)throw Error(outcome.message);
  console.log(phase+": "+outcome.message);
 }finally{clearTimeout(timer);receiver=null;await closeBrowser(child,closed);}
}
try{await run("write");await run("read");console.log("Prueba de persistencia Chromium completada.");}
finally{server.close();await rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200});}
