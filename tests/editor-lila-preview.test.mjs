import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
test('KLK editor coalesces preview updates and preserves full-resolution export',()=>{
 const start=html.indexOf('let drawFrame=0;'),end=html.indexOf('const filterSelect=modal.querySelector',start);
 assert.ok(start>=0&&end>start);
 const frames=[],paints=[],items=[{img:{naturalWidth:4000,naturalHeight:3000},video:false}];
 const api=new Function('items','active','canvas','paint','requestAnimationFrame','modal',html.slice(start,end)+';return {draw,queueDraw}')(items,0,{},(...args)=>paints.push(args),cb=>frames.push(cb),{classList:{contains:()=>true}});
 api.queueDraw();api.queueDraw();api.queueDraw();
 assert.equal(frames.length,1);assert.equal(paints.length,0);frames.shift()();
 assert.equal(paints.length,1);assert.equal(paints[0][3],1280/4000);
 assert.ok(html.includes('paint(it,outputCanvas,it.img,1)'));
 assert.ok(html.includes('it.hd ? .95 : .85'));
});
