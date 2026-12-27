import test from 'node:test';
import assert from 'node:assert/strict';
import { readJsonObject, firebaseJwtOptions, validFirebaseUid, createRateGuard, recentFirebaseAuth } from '../supabase/functions/_shared/request-security.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const request = body => new Request('https://example.test',{method:'POST',body});
test('JSON bounds apply to declared and actual length, malformed and scalar bodies',async()=>{
 assert.deepEqual(await readJsonObject(request('{"action":"test"}'),32),{action:'test'});
 for(const body of ['null','[]','1','{','"x"'])await assert.rejects(readJsonObject(request(body),32));
 await assert.rejects(readJsonObject(request('{"long":"1234567890"}'),8),RangeError);
 const falseLength=new Request('https://example.test',{method:'POST',headers:{'content-length':'2'},body:'{"long":"1234567890"}'});
 await assert.rejects(readJsonObject(falseLength,8),RangeError);
 const largeLength=new Request('https://example.test',{method:'POST',headers:{'content-length':'1000'},body:'{}'});
 await assert.rejects(readJsonObject(largeLength,8),RangeError);
});
test('JWT options require expected project, algorithm and claims; UID rejects path injection',()=>{
 const options=firebaseJwtOptions('klk-familia');
 assert.equal(options.issuer,'https://securetoken.google.com/klk-familia');
 assert.equal(options.audience,'klk-familia');assert.deepEqual(options.algorithms,['RS256']);
 assert.ok(options.requiredClaims.includes('exp'));assert.ok(options.requiredClaims.includes('auth_time'));
 for(const uid of ['',null,'a/b','..','a?b','x'.repeat(129)])assert.equal(validFirebaseUid(uid),false);
 assert.equal(validFirebaseUid('Abc_123-XYZ'),true);
});
test('rate guard limits requests and stays bounded without evicting active users',()=>{
 let now=0;const allow=createRateGuard({limit:2,windowMs:60,capacity:2,now:()=>now});
 assert.equal(allow('a'),true);assert.equal(allow('a'),true);assert.equal(allow('a'),false);
 assert.equal(allow('b'),true);assert.equal(allow('c'),false);assert.equal(allow('a'),false);
 now=60;assert.equal(allow('c'),true);assert.equal(allow('a'),true);
});
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const src=html.slice(html.indexOf('function klkSafeAttachmentUrl('),html.indexOf('async function klkHandleNativePdf('));
const SUPABASE_URL='https://nrnqzzhhvjramxkahkqs.supabase.co';
const signed=SUPABASE_URL+'/storage/v1/object/sign/Chat-media/file.bin?token=abc';
function client(overrides={}){
 const context={URL,Blob,AbortSignal,Set,SUPABASE_URL,klkEncryptedMediaObjectUrls:new Set(['blob:https://localhost/known']),...overrides};vm.createContext(context);vm.runInContext(src,context);return context;
}
test('attachments allow only app storage or locally registered decrypted blobs',()=>{
 const c=client();assert.equal(c.klkSafeAttachmentUrl(signed),signed);
 assert.equal(c.klkSafeAttachmentUrl('blob:https://localhost/known'),'blob:https://localhost/known');
 for(const url of ['javascript:alert(1)','data:text/html,X','file:///a','https://evil.test/a','blob:https://localhost/unknown',SUPABASE_URL+'/functions/v1/media','https://nrnqzzhhvjramxkahkqs.supabase.co@evil.test/storage/v1/object/sign/Chat-media/a'])assert.equal(c.klkSafeAttachmentUrl(url),'');
 assert.equal(c.klkExternalCreditUrl('javascript:alert(1)'),'');
 assert.equal(c.klkExternalCreditUrl('https://example.com/license'),'https://example.com/license');
});
test('untrusted files are not opened as active content, warnings detect risky names and MIME',async()=>{
 const c=client({fetch:async()=>new Response('<html>bad</html>',{headers:{'content-type':'text/html'}})});
 assert.equal(c.klkRiskyAttachment('app.APK','application/octet-stream'),true);
 assert.equal(c.klkRiskyAttachment('doc.pdf','text/html'),true);
 assert.equal(c.klkRiskyAttachment('invoice.pdf','application/pdf'),false);
 const blob=await c.klkReadAttachment(signed);assert.equal(blob.type,'application/octet-stream');
 assert.equal(await blob.text(),'<html>bad</html>');
 await assert.rejects(c.klkReadAttachment('javascript:alert(1)'),/Origen/);
 const big=client({fetch:async()=>new Response(new Uint8Array(20*1024*1024+1))});
 await assert.rejects(big.klkReadAttachment(signed),/20 MB/);
});

test('destructive requests require recent authentication rather than a refreshed old token',()=>{
 for(const t of [null,undefined,"950",0,699,1061])assert.equal(recentFirebaseAuth(t,1000),false);
 assert.equal(recentFirebaseAuth(700,1000),true);assert.equal(recentFirebaseAuth(1000,1000),true);
});

test('raster MIME policy rejects active web images and preserves common photo formats',async()=>{
 const {isRasterImageMime,isActiveWebMime}=await import('../supabase/functions/_shared/request-security.mjs');
 for(const mime of ['image/jpeg','image/png','image/webp','image/gif','image/heic','image/avif']) assert.equal(isRasterImageMime(mime),true);
 for(const mime of ['image/svg+xml','image/unknown','text/html','application/octet-stream',null]) assert.equal(isRasterImageMime(mime),false);
 for(const mime of ['image/svg+xml','text/html; charset=utf-8','application/xhtml+xml','application/javascript','text/xml']) assert.equal(isActiveWebMime(mime),true);
 assert.equal(isActiveWebMime('application/octet-stream'),false);
});
test('distributed budget uses server UID, distinguishes denial and outage, and cannot bypass failures',async()=>{
 const {distributedUploadBudget}=await import('../supabase/functions/_shared/request-security.mjs');
 let calls=0;
 const rpc=async(name,args)=>{calls++;assert.equal(name,'klk_consume_request_budget');assert.deepEqual(args,{p_uid:'uid_A',p_operation:'media-upload'});return {data:true,error:null};};
 assert.equal(await distributedUploadBudget({enabled:false,uid:'uid_A',rpc}), 'allowed');assert.equal(calls,0);
 assert.equal(await distributedUploadBudget({enabled:true,uid:'uid_A',rpc}), 'allowed');assert.equal(calls,1);
 assert.equal(await distributedUploadBudget({enabled:true,uid:'../bad',rpc}), 'denied');assert.equal(calls,1);
 assert.equal(await distributedUploadBudget({enabled:true,uid:'uid_A',rpc:async()=>({data:false})}), 'denied');
 assert.equal(await distributedUploadBudget({enabled:true,uid:'uid_A',rpc:async()=>({data:null,error:{message:'unavailable'}})}), 'unavailable');
 assert.equal(await distributedUploadBudget({enabled:true,uid:'uid_A',rpc:async()=>{throw Error('network')}}), 'unavailable');
});
