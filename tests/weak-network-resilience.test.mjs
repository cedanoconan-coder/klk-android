import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const sw=readFileSync(new URL('../sw.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('cached shell aborts slow fetch, uncached shell remains available',async()=>{
 const code=sw.slice(sw.indexOf('async function klkShellNetwork('),sw.indexOf('const APP_SHELL'));
 let scheduled=0,cleared=0,fire;
 const ctx={AbortController, setTimeout(fn,ms){assert.equal(ms,3000);scheduled++;fire=fn;return 1;},clearTimeout(){cleared++;},fetch(req,{signal}){return req==='slow'?new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')))):Promise.resolve('ok');}};
 const fn=vm.runInNewContext(code+';klkShellNetwork',ctx);
 const slow=fn('slow',true);fire();await assert.rejects(slow,/aborted/);
 assert.equal(await fn('fast',false),'ok');assert.equal(scheduled,1);assert.equal(cleared,1);
});
test('story network deadline releases a stalled request',async()=>{
 const start=html.indexOf(' async function klkStoryNetworkDeadline('),end=html.indexOf(' async function renderViewerAt(',start);
 let fire,cleared=0;
 const ctx={setTimeout(fn){fire=fn;return 1;},clearTimeout(){cleared++;}};
 const fn=vm.runInNewContext(html.slice(start,end)+';klkStoryNetworkDeadline',ctx);
 const stalled=fn(()=>new Promise(()=>{}),2500);fire();await assert.rejects(stalled,/Conexión lenta/);
 assert.equal(await fn(()=>Promise.resolve('ok'),2500),'ok');assert.equal(cleared,2);
});
test('status media retry is scoped to a live visible story',()=>{
 assert.ok(html.includes('button[data-klk-network-retry]:not([hidden])'));
 assert.ok(html.includes('!klkStatusLive(currentStatuses[klkViewerIndex])'));
 assert.ok(html.includes('!current()||!group.some(klkStatusLive)'));
 assert.ok(html.includes('q.get({source:"server"})'));
});
