import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync("index.html","utf8"),sw=readFileSync("sw.js","utf8");
test("four KLK identity wallpapers have selector, preset and offline assets",()=>{
 for(let i=1;i<=4;i++){
  const path="assets/klk-doodle-"+i+".webp",b=readFileSync(path);
  assert.equal(b.subarray(0,4).toString(),"RIFF");assert.equal(b.subarray(8,12).toString(),"WEBP");
  assert.equal(html.split('data-room-wallpaper="klkdoodle'+i+'"').length,2);
  assert.ok(html.includes('klkdoodle'+i+':{image:"url('+path+')"')); 
 }
 assert.ok(sw.includes('Array.from({length:4},(_,i)=>\x60./assets/klk-doodle-\x24{i+1}.webp\x60)'));
 assert.ok(sw.includes('klk-doodle-[1-4]'));
 assert.ok(html.includes('data-room-wallpaper="default"'));assert.ok(html.includes('data-room-wallpaper="klk3"'));
});
