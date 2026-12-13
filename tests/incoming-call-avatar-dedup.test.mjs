import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const server=readFileSync(new URL("../supabase/functions/klk-push/index.ts",import.meta.url),"utf8");
const service=readFileSync(new URL("../android-plugin/com/klk/familia/KlkIncomingCallService.java",import.meta.url),"utf8");
const plugin=readFileSync(new URL("../android-plugin/com/klk/familia/KlkIncomingCallPlugin.java",import.meta.url),"utf8");
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const routing=server.slice(server.indexOf("      const devices = new Map"),server.indexOf("      const profile=cancel?"));
const route=new Function("tokenResult","cancel","stringField",routing.replace("new Map<string, {token:string; native:boolean; androidWeb:boolean}>()","new Map()")+"\nreturn tokens;");
const token=(c)=>c.repeat(64);
const doc=(c,platform,userAgent="")=>({token:token(c),platform,userAgent});
const field=(d,k)=>d?.[k]||"";
test("native first, one entry per token, web classified by Android UA",()=>{
 const tokens=route({documents:[doc("b","web","Android"),doc("c","web","Windows"),doc("a","android"),doc("a","web","Android"),doc("d","web","iPhone")]},false,field);
 assert.deepEqual(tokens.map(x=>[x.token[0],x.native,x.androidWeb]),[["a",true,false],["b",false,true],["c",false,false],["d",false,false]]);
});
test("cancellation preserves native targets",()=>{
 assert.deepEqual(route({documents:[doc("b","web","Android"),doc("a","android")]},true,field).map(x=>x.token),[token("a")]);
});
test("native success gates Android web fallback, never desktop or iOS",()=>{
 assert.match(server,/if\(!cancel&&device\.androidWeb&&nativeAccepted\)continue/);
 assert.match(server,/if\(response\.ok\)\{sent\+\+;if\(device\.native\)nativeAccepted=true;\}/);
});
test("avatar path restricted to caller, cached only with matching account",()=>{
 assert.match(server,/path\.startsWith\("avatars\/"\+callerUid\+"\/"\)/);
 assert.match(service,/getNoBackupFilesDir\(\)/);
 assert.match(service,/setLargeIcon\(avatar\(this,uid,d\.get\("callerPhotoPath"\),name\)\)/);
 assert.match(service,/AVATAR_TTL/);
 assert.match(service,/owner\.equals\(c\.getSharedPreferences/);
 assert.match(plugin,/clearAvatars\(c\)/);
 assert.match(html,/void klkCacheNativeCallAvatar\(uid,path,blob\)/);
});
