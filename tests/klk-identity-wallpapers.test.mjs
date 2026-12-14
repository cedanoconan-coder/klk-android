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

function webpDimensions(b) {
 for(let p=12;p+8<=b.length;){
  const tag=b.toString("ascii",p,p+4), length=b.readUInt32LE(p+4), d=p+8;
  assert.ok(d+length<=b.length,"Invalid WebP chunk length");
  if(tag==="VP8X"&&length>=10)return [b.readUIntLE(d+4,3)+1,b.readUIntLE(d+7,3)+1];
  if(tag==="VP8 "&&length>=10){assert.equal(b.subarray(d+3,d+6).toString("hex"),"9d012a");return [b.readUInt16LE(d+6)&0x3fff,b.readUInt16LE(d+8)&0x3fff];}
  if(tag==="VP8L"&&length>=5){assert.equal(b[d],0x2f);const bits=b.readUInt32LE(d+1);return [(bits&0x3fff)+1,((bits>>>14)&0x3fff)+1];}
  p=d+length+(length%2);
 }
 throw new Error("No WebP image dimensions");
}
test("identity wallpapers use full-resolution assets, not thumbnails",()=>{
 for(let i=1;i<=4;i++){
  const path="assets/klk-doodle-"+i+".webp", b=readFileSync(path);
  const [width,height]=webpDimensions(b);
  assert.ok(width>=941&&height>=1672,path+": "+width+"x"+height+"; expected at least 941x1672");
  assert.ok(b.length>=20000,path+": unexpectedly small asset; check quality");
 }
});
