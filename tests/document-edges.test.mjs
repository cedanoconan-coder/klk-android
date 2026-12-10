import test from "node:test";
import assert from "node:assert/strict";
import {detectDocumentQuad,validQuad,projectiveMap,rectifyDocument,fullQuad} from "../document-edges.mjs";
function frame(w,h,quad,fg=235,bg=40){
 const bytes=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const inside=quad.every((a,i)=>{const b=quad[(i+1)%4];return(b.x-a.x)*(y-a.y)-(b.y-a.y)*(x-a.x)>=0;});
  let v=inside?fg:bg;
  if(inside&&x>w*.3&&x<w*.65&&y>h*.3&&y<h*.7&&y%13<2)v=fg>bg?50:210;
  const i=(y*w+x)*4;bytes[i]=bytes[i+1]=bytes[i+2]=v;bytes[i+3]=255;
 }return bytes;
}
test("recognizes a tilted page and excludes the surrounding surface",()=>{
 const w=300,h=400,pts=[{x:60,y:48},{x:256,y:76},{x:234,y:351},{x:38,y:325}],q=detectDocumentQuad(frame(w,h,pts),w,h);
 assert.ok(validQuad(q));q.forEach((p,i)=>{assert.ok(Math.abs(p.x-pts[i].x/(w-1))<.025);assert.ok(Math.abs(p.y-pts[i].y/(h-1))<.025);});
});
test("no distinct page means no automatic crop",()=>{
 const w=100,h=100,a=new Uint8ClampedArray(w*h*4).fill(128);assert.equal(detectDocumentQuad(a,w,h),null);
});
test("clipped page is not automatically cropped",()=>{
 const w=200,h=200,q=[{x:0,y:20},{x:170,y:20},{x:170,y:180},{x:0,y:180}];assert.equal(detectDocumentQuad(frame(w,h,q),w,h),null);
});
test("perspective maps all four corners exactly",()=>{
 const q=[{x:.1,y:.1},{x:.9,y:.2},{x:.8,y:.9},{x:.2,y:.8}],map=projectiveMap(q);
 [[0,0],[1,0],[1,1],[0,1]].forEach(([u,v],i)=>{const p=map(u,v);assert.ok(Math.abs(p.x-q[i].x)<1e-9);assert.ok(Math.abs(p.y-q[i].y)<1e-9);});
});
test("rectification preserves full-frame dimensions and removes surrounding pixels",()=>{
 const w=100,h=120,pts=[{x:20,y:15},{x:80,y:20},{x:75,y:105},{x:25,y:100}],q=pts.map(p=>({x:p.x/(w-1),y:p.y/(h-1)})),src=frame(w,h,pts),out=rectifyDocument(src,w,h,q);
 assert.ok(out.width<w&&out.height<h);assert.equal(out.data[0],235);
 const all=rectifyDocument(src,w,h,fullQuad());assert.equal(all.width,w);assert.equal(all.height,h);
});

test("printed document on pale fabric is framed inside the image",()=>{
 const w=270,h=360,rgba=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let v=175+Math.round(18*Math.sin((x+y*.45)/17));
  if(x>=57&&x<=220&&y>=42&&y<=277){
   v=194+Math.round(8*Math.sin(y/25));
   if((x>=62&&x<=65||x>=212&&x<=215)&&y>=48&&y<=270||(y>=48&&y<=51||y>=268&&y<=270)&&x>=62&&x<=215)v=45;
   if(y>64&&y<255&&y%12<3&&x>73&&x<204&&x%19<15)v=75;
  }
  const i=(y*w+x)*4;rgba[i]=rgba[i+1]=rgba[i+2]=v;rgba[i+3]=255;
 }
 const q=detectDocumentQuad(rgba,w,h);assert.ok(validQuad(q));
 assert.ok(q[0].x>.12&&q[0].x<.29&&q[0].y<.20);
 assert.ok(q[2].x>.72&&q[2].x<.90&&q[2].y>.67&&q[2].y<.87);
});
