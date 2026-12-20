import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {MessageChannel} from "node:worker_threads";
import {formatBytes,normalizeEstimate,normalizeDevice,normalizeThumbnails,collectStorageReport,describeRecordedBackup,clearObsoleteWebShells,mountStorageCenter} from "../klk-storage-center.mjs";

test("storage estimates distinguish zero, unknown and cache subset",()=>{
 assert.equal(formatBytes(0),"0 B");assert.equal(formatBytes(null),"No disponible");
 assert.match(formatBytes(1048576),/^1 MiB$/);
 assert.deepEqual(normalizeEstimate({usage:0,quota:100,usageDetails:{caches:0}}),{usage:0,quota:100,cache:0});
 assert.deepEqual(normalizeEstimate({usage:10,quota:100,usageDetails:{caches:20}}),{usage:10,quota:100,cache:null});
 assert.deepEqual(normalizeEstimate(null),{usage:null,quota:null,cache:null});
 assert.equal(normalizeDevice({totalBytes:10,availableBytes:11}),null);
 assert.deepEqual(normalizeDevice({totalBytes:1024,availableBytes:0}),{total:1024,available:0});
 assert.deepEqual(normalizeThumbnails({count:2,sizeBytes:100,removed:1,removedBytes:60}),{count:2,size:100,removed:1,removedBytes:60});
});
test("measurement has no remote traffic and distinguishes Android stats from origin",async()=>{
 const calls=[];
 const env={setTimeout,clearTimeout,navigator:{storage:{estimate:async()=>({usage:50,quota:100,usageDetails:{caches:5}})}},
  Capacitor:{Plugins:{KlkScreenProtection:{localStorageInfo:async()=>({totalBytes:1000,availableBytes:200})},KlkIncomingCall:{storageAvatarCache:async data=>{calls.push(data);return {count:3,sizeBytes:99,removed:0,removedBytes:0};}}}}};
 const report=await collectStorageReport(env,"owner");
 assert.deepEqual(report.origin,{usage:50,quota:100,cache:5});
 assert.deepEqual(report.device,{total:1000,available:200});
 assert.equal(report.thumbnails.size,99);assert.equal(report.webCleanup,false);
 assert.deepEqual(calls,[{uid:"owner",clear:false}]);
 const unavailable=await collectStorageReport({setTimeout,clearTimeout,navigator:{storage:{estimate:()=>new Promise(()=>{})}}},"owner",10);
 assert.equal(unavailable.origin.usage,null);
});
test("backup status accurately labels partial, incremental and provider-confirmed size",()=>{
 assert.match(describeRecordedBackup(null),/Sin copia registrada/);
 const partial=describeRecordedBackup({last:1700000000000,scope:"direct-chats",partial:true,backupMode:"incremental",sizeBytes:1048576,destination:"folder"});
 assert.match(partial,/Chats directos \(tramo incremental\).*Parcial.*1 MiB.*Carpeta autorizada/);
 const keys=describeRecordedBackup({last:1700000000000,scope:"keys-only",destination:"drive"});
 assert.match(keys,/Solo claves.*No disponible.*Google Drive/);
});
test("storage cleanup talks only to active service worker and treats no deletion as zero",async()=>{
 const env={setTimeout,clearTimeout,MessageChannel,navigator:{serviceWorker:{getRegistration:async()=>({active:{postMessage(data,ports){assert.equal(data.type,"klk_storage_cleanup_v1");ports[0].postMessage({type:"klk_storage_cleanup_v1",removed:0});ports[0].close();}}})}}};
 assert.equal(await clearObsoleteWebShells(env),0);
 assert.equal(await clearObsoleteWebShells({...env,navigator:{serviceWorker:{getRegistration:async()=>null}}}),null);
});
test("service worker deletes only obsolete KLK shell caches",async()=>{
 const code=readFileSync("sw.js","utf8");
 const active=code.match(/const CACHE_NAME = "([^"]+)"/)[1],scope="https://cedanoconan-coder.github.io/klk-android/";
 const names=[active,"klk-shell-old","klk-shell-older","klk-notification-prefs-v1","e2ee-media","other-app"],deleted=[];
 const messages=[];
 const self={registration:{scope},addEventListener:(name,fn)=>{if(name==="message")messages.push(fn);}};
 const context=vm.createContext({self,URL,URLSearchParams,caches:{keys:async()=>names,delete:async name=>{deleted.push(name);return true;}},importScripts:()=>{},firebase:{initializeApp(){},messaging:()=>({onBackgroundMessage(){}})}});
 vm.runInContext(code,context);
 const run=async(url)=>{
  let pending,result;
  const event={data:{type:"klk_storage_cleanup_v1"},ports:[{postMessage:v=>{result=v;}}],source:{url},waitUntil:p=>{pending=p;}};
  for(const fn of messages)fn(event);
  await pending;return result.removed;
 };
 assert.equal(await run("https://elsewhere.test"),null);
 assert.deepEqual(deleted,[]);
 assert.equal(await run(scope),2);
 assert.deepEqual(deleted,["klk-shell-old","klk-shell-older"]);
});
test("storage controls confirm before deleting and never touch another account",async()=>{
 const ids=["klkStorageSettings","klkStorageRefresh","klkStorageClearThumbs","klkStorageClearWeb","klkStorageStatus","klkStorageDevice","klkStorageOrigin","klkStorageCache","klkStorageThumb","klkStorageBackup"];
 const elements=Object.fromEntries(ids.map(id=>[id,{hidden:false,open:false,textContent:"",events:{},addEventListener(name,fn){this.events[name]=fn;}}]));
 let accept=false,uid="owner",deleteCalls=0;const auth={get currentUser(){return uid?{uid}:null;},onAuthStateChanged(){}};
 const env={setTimeout,clearTimeout,document:{getElementById:id=>elements[id]},auth,navigator:{storage:{estimate:async()=>({usage:10,quota:100})}},
  confirm:()=>accept,Capacitor:{Plugins:{KlkIncomingCall:{storageAvatarCache:async args=>{assert.equal(args.uid,"owner");if(args.clear)deleteCalls++;return {count:2,sizeBytes:100,removed:args.clear?2:0,removedBytes:args.clear?100:0};}}}},addEventListener(){}};
 mountStorageCenter(env);
 elements.klkStorageRefresh.events.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(elements.klkStorageClearThumbs.hidden,false);
 elements.klkStorageClearThumbs.events.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(deleteCalls,0);
 accept=true;elements.klkStorageClearThumbs.events.click();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(deleteCalls,1);assert.match(elements.klkStorageStatus.textContent,/Miniaturas eliminadas: 2/);
 uid=null;elements.klkStorageClearThumbs.events.click();
 await new Promise(resolve=>setImmediate(resolve));assert.equal(deleteCalls,1);
});
test("native verified size and backup status metadata are wired, settings shortcuts retain their targets after removing the preferences backup",()=>{
 const native=readFileSync("android-plugin/com/klk/familia/ScreenProtectionPlugin.java","utf8");
 const schedule=readFileSync("klk-backup-schedule.js","utf8");
 const html=readFileSync("index.html","utf8");
 assert.match(native,/response.put\("sizeBytes", total\)/);
 assert.match(schedule,/result\?\.saved!==true\|\|result.verified!==true/);
 assert.match(schedule,/destination:"folder",sizeBytes:/);
 assert.match(schedule,/destination:"drive",sizeBytes:/);
 assert.match(schedule,/window.klkBackupScheduleSummary=uid=>/);
 const groupTags=[...html.matchAll(/<details\b[^>]*\bclass="[^"]*\bsettingsGroup\b[^"]*"[^>]*>/g)].map(match=>match[0]);
 assert.equal(groupTags.length,9);
 assert.doesNotMatch(html,/<strong>Copia de ajustes<\/strong>/);
 assert.match(groupTags[5],/\bid="klkRecoverySettings"/);
 assert.match(groupTags[6],/\bid="klkUpdateSettings"/);
 assert.match(groupTags[7],/\bid="klkChatAppearanceSettings"/);
 assert.match(groupTags[8],/\bid="klkStorageSettings"/);
 assert.match(html,/data-settings-id="klkRecoverySettings"/);
});
