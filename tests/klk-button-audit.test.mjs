import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const root=new URL("../",import.meta.url),html=readFileSync(new URL("index.html",root),"utf8");
const markup=html.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi,"").replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,"").replace(/<!--[\s\S]*?-->/g,"");
const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].map(m=>m[1]);
for(const name of readdirSync(root))if(/\.(js|mjs)$/.test(name))scripts.push(readFileSync(new URL(name,root),"utf8"));
const code=scripts.join("\n");
const buttons=[...markup.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/gi)].map(m=>({attrs:m[1],label:m[2].replace(/<[^>]*>/g,"").trim(),id:m[1].match(/\bid=["']([^"']+)["']/)?.[1]}));
test("static HTML buttons have a code reference, declarative action or intentional disabled state",()=>{
 const unresolved=[];
 for(const b of buttons){
  if(/\bdisabled(?:\s|$|=)/.test(b.attrs))continue;
  if(/\bonclick=|type=["']submit/.test(b.attrs))continue;
  if(b.id){if(!code.includes(b.id))unresolved.push(b.id);continue;}
  const data=[...b.attrs.matchAll(/\b(data-[\w-]+)=["']/g)].map(m=>m[1]);
  if(data.some(key=>code.includes(key)||code.includes(key.slice(5).replace(/-([a-z])/g,(_,l)=>l.toUpperCase()))))continue;
  if(/class="stickerSearchIcon"/.test(b.attrs)&&code.includes('querySelector(".stickerSearchIcon")?.addEventListener("click"'))continue;
  unresolved.push(b.label||b.attrs);
 }
 assert.deepEqual(unresolved,[]);
 console.log("Static inventory:",buttons.length,"buttons;",buttons.filter(b=>b.id).length,"with IDs. Code references are not proof of runtime execution.");
});
test("sticker magnifier focuses and runs the existing search filter",()=>{
 assert.match(html,/querySelector\("\.stickerSearchIcon"\)\?\.addEventListener\("click",\(\)=>\{if\(!stickerSearch\|\|stickerSearch.disabled\)return;stickerSearch.focus\(\);updateStickerPicker\(\);\}\)/);
});
