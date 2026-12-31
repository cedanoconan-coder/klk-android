import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import * as direct from '../supabase/functions/klk-push/direct-push.mjs';
import * as group from '../supabase/functions/klk-push/group-push.mjs';
import * as security from '../supabase/functions/_shared/request-security.mjs';

const source=readFileSync(new URL('../supabase/functions/klk-push/index.ts',import.meta.url),'utf8');
const script=stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,''),{mode:'transform'});
const sender='sender_A', recipient='recipient_B', conversationId='synthetic_conversation', messageId='message1';
const production='https://nrnqzzhhvjramxkahkqs.supabase.co',staging='https://syntheticproject.supabase.co';
const sf=stringValue=>({stringValue});
const ts=ms=>({timestampValue:new Date(ms).toISOString()});
const room=(members=[sender,recipient])=>({fields:{members:{arrayValue:{values:members.map(sf)}}}});
const message=(now=Date.now(),uid=sender,fields={})=>({fields:{uid:sf(uid),type:sf('encrypted'),text:sf('UNEXPECTED-PLAINTEXT'),createdAt:ts(now),...fields}});
const token=c=>({fields:{token:sf(c.repeat(70)),platform:sf(c==='a'?'android':'web'),userAgent:sf(c==='a'?'KLK-native-message-v1':'web')}});
const reqBody={conversationId,messageId};
const markerId=await direct.directPushMarkerId(conversationId,messageId);
test('direct recipient needs two distinct valid members, actual author and committed recent unexpired message',()=>{
  const now=Date.now();
  assert.equal(direct.directPushRecipient(room(),message(now),sender,now),recipient);
  for(const invalidRoom of [room([sender,sender]),room([sender,'bad/uid']),room(['other',recipient]),room([sender,recipient,'third']),null]){
    assert.equal(direct.directPushRecipient(invalidRoom,message(now),sender,now),null);
  }
  for(const invalid of [message(now,'other'),message(now-direct.DIRECT_PUSH_MAX_AGE_MS-1),message(now+11000),message(now,sender,{expiresAt:ts(now-1)}),message(now,sender,{createdAt:{stringValue:'bad'}}),null]){
    assert.equal(direct.directPushRecipient(room(),invalid,sender,now),null);
  }
});
test('reservation ID is stable, content-free and collision resistant across distinct identities',async()=>{
  assert.match(markerId,/^[a-f0-9]{64}$/);
  assert.equal(markerId,await direct.directPushMarkerId(conversationId,messageId));
  assert.notEqual(markerId,await direct.directPushMarkerId(conversationId,'message2'));
  assert.notEqual(markerId,await direct.directPushMarkerId('another_conversation',messageId));
  await assert.rejects(direct.directPushMarkerId('../unsafe',messageId));
});

class FakeSignJWT {
  setProtectedHeader(){return this;} setIssuer(){return this;} setAudience(){return this;}
  setIssuedAt(){return this;} setExpirationTime(){return this;} async sign(){return 'synthetic-assertion';}
}
function harness({env={},markers=new Set(),chatMessage=message(),conversation=room(),blocks=[],tokens=[token('a'),token('b')],markerFailure=false,fcmFailure=false,denyJwt=false,googleProject}={}){
  const options={SUPABASE_URL:production,KLK_DIRECT_PUSH_GUARD_ENABLED:'true',...env};
  options.FIREBASE_SERVICE_ACCOUNT_JSON=JSON.stringify({client_email:'synthetic@example.test',private_key:'synthetic-private-key',project_id:googleProject??(options.FIREBASE_PROJECT_ID||'klk-familia')});
  const calls=[];let handler;
  const fetch=async (url,req={})=>{
    const u=new URL(url);
    if(u.hostname==='oauth2.googleapis.com'){calls.push(['oauth']);return Response.json({access_token:'synthetic-google-token'});}
    if(u.hostname==='fcm.googleapis.com'){
      const payload=JSON.parse(req.body);
      calls.push(['fcm',u.pathname,payload.message]);
      return fcmFailure?Response.json({error:{status:'UNAVAILABLE'}},{status:503}):Response.json({name:'synthetic'});
    }
    assert.equal(u.hostname,'firestore.googleapis.com');
    const path=u.pathname.split('/documents/')[1];
    calls.push(['firestore',path,req.method??'GET']);
    if(path==='klkDirectPushDispatch'){
      const id=u.searchParams.get('documentId');
      const fields=JSON.parse(req.body).fields;
      calls.push(['marker',id,fields]);
      assert.match(id,/^[a-f0-9]{64}$/);
      assert.deepEqual(Object.keys(fields).sort(),['createdAt','expiresAt']);
      assert.equal(Date.parse(fields.expiresAt.timestampValue)-Date.parse(fields.createdAt.timestampValue),direct.DIRECT_PUSH_RESERVATION_TTL_MS);
      if(markerFailure)return Response.json({error:'synthetic'},{status:503});
      if(markers.has(id))return Response.json({error:'duplicate'},{status:409});
      markers.add(id);return Response.json({ok:true});
    }
    if(path==='conversations/'+conversationId)return Response.json(conversation);
    if(path.startsWith('conversations/'+conversationId+'/messages/'))return Response.json(chatMessage);
    if(path.startsWith('userBlocks/'))return blocks.includes(path)?Response.json({fields:{}}):Response.json({},{status:404});
    if(path==='users/'+recipient+'/pushTokens')return Response.json({documents:tokens});
    if(path==='calls/syntheticCall')return Response.json({fields:{callerUid:sf(sender),calleeUid:sf(recipient),status:sf('ringing'),mode:sf('audio'),createdAt:ts(Date.now())}});
    if(path==='publicProfiles/'+sender)return Response.json({fields:{displayName:sf('Synthetic')}});
    if(path==='klkCallPushDispatch')return Response.json({ok:true});
    throw new Error('Unexpected Firestore path '+path);
  };
  vm.runInNewContext(script,{...security,...direct,...group,URL,URLSearchParams,Request,Response,AbortSignal,crypto,TextEncoder,Uint8Array,
    Deno:{env:{get:key=>options[key]},serve:cb=>{handler=cb;}},
    createRemoteJWKSet:()=>null,jwtVerify:async(_t,_k,opt)=>{calls.push(['verify',opt.audience]);if(denyJwt)throw Error('synthetic invalid token');return {payload:{sub:sender}};},
    importPKCS8:async()=>({}),SignJWT:FakeSignJWT,fetch,console:{info:()=>{},warn:()=>{},error:()=>{}}});
  const send=body=>handler(new Request('https://test.invalid',{method:'POST',headers:{Authorization:'Bearer synthetic-token'},body:JSON.stringify(body)}));
  return {send,calls,markers};
}
test('two separate Edge instances sharing create-only markers send one fanout for a message',async()=>{
  const markers=new Set();const a=harness({markers}),b=harness({markers});
  const responses=await Promise.all([a.send(reqBody),b.send(reqBody)]);
  const bodies=await Promise.all(responses.map(r=>r.json()));
  assert.equal(bodies.filter(x=>x.duplicate===true).length,1);
  const combined=[...a.calls,...b.calls];
  assert.equal(combined.filter(c=>c[0]==='fcm').length,2);
  assert.equal(combined.filter(c=>c[0]==='marker').length,2);
  assert.equal(markers.size,1);
  for(const c of combined.filter(c=>c[0]==='fcm'))assert.doesNotMatch(JSON.stringify(c[2]),/UNEXPECTED-PLAINTEXT/);
  for(const instance of [a,b])assert.ok(instance.calls.findIndex(c=>c[0]==='marker')>=0);
  assert.equal((await (await a.send({...reqBody,messageId:'another'})).json()).sent,2);
});
test('reservation database error or blocked sender prevents any FCM fanout',async()=>{
  const a=harness({markerFailure:true});assert.equal((await a.send(reqBody)).status,503);assert.equal(a.calls.some(c=>c[0]==='fcm'),false);
  for(const path of ['userBlocks/'+sender+'/blocked/'+recipient,'userBlocks/'+recipient+'/blocked/'+sender]){
    const b=harness({blocks:[path]});assert.equal((await b.send(reqBody)).status,403);assert.equal(b.calls.some(c=>c[0]==='marker'||c[0]==='fcm'),false);
  }
});
test('old, expired, wrong-author or mismatched-room notices do not reserve or send',async()=>{
  for(const args of [
    {chatMessage:message(Date.now()-direct.DIRECT_PUSH_MAX_AGE_MS-1000)},
    {chatMessage:message(Date.now(),sender,{expiresAt:ts(Date.now()-1)})},
    {chatMessage:message(Date.now(),'other')},{conversation:room([sender,sender])},
  ]){
    const a=harness(args);const result=await a.send(reqBody);assert.ok([400,403].includes(result.status));
    assert.equal(a.calls.some(c=>c[0]==='marker'||c[0]==='fcm'),false);
  }
});
test('no devices means no reservation; ambiguous FCM errors retain reservation',async()=>{
  const a=harness({tokens:[]});assert.equal((await (await a.send(reqBody)).json()).sent,0);
  assert.equal(a.calls.some(c=>c[0]==='marker'),false);
  const b=harness({fcmFailure:true});assert.equal((await(await b.send(reqBody)).json()).sent,0);
  assert.equal((await(await b.send(reqBody)).json()).duplicate,true);
  assert.equal(b.calls.filter(c=>c[0]==='fcm').length,2);
});
test('off switch preserves existing direct path, and direct rate guard does not throttle calls',async()=>{
  const off=harness({env:{KLK_DIRECT_PUSH_GUARD_ENABLED:'false'}});
  assert.equal((await (await off.send(reqBody)).json()).sent,2);
  assert.equal(off.calls.some(c=>c[0]==='marker'||(c[0]==='firestore'&&c[1].startsWith('userBlocks/'))),false);
  const limited=harness();
  for(let i=0;i<120;i++)assert.equal((await limited.send(reqBody)).status,200);
  assert.equal((await limited.send(reqBody)).status,429);
  const call=await limited.send({callId:'syntheticCall'});
  assert.equal(call.status,200);
  assert.equal(limited.calls.some(c=>c[0]==='fcm'&&c[2].data.type==='incoming_call'),true);
});
test('hosted staging uses only an explicitly matched Firebase project and service account',async()=>{
  for(const env of [{SUPABASE_URL:staging},{SUPABASE_URL:staging,FIREBASE_PROJECT_ID:'klk-familia'},{FIREBASE_PROJECT_ID:'synthetic-stage'}]){
    const a=harness({env});
    assert.equal((await a.send(reqBody)).status,503);assert.deepEqual(a.calls,[]);
  }
  const b=harness({env:{SUPABASE_URL:staging,FIREBASE_PROJECT_ID:'synthetic-stage'},googleProject:'klk-familia'});
  assert.equal((await b.send(reqBody)).status,500);
  assert.equal(b.calls.some(c=>c[0]==='oauth'||c[0]==='fcm'),false);
  const c=harness({env:{SUPABASE_URL:staging,FIREBASE_PROJECT_ID:'synthetic-stage'}});
  assert.equal((await c.send(reqBody)).status,200);
  assert.equal(c.calls.filter(x=>x[0]==='fcm').every(x=>x[1].includes('/synthetic-stage/')),true);
});
test('Firestore reservation collection is denied to all client roles',()=>{
  const rules=readFileSync(new URL('../firestore.rules',import.meta.url),'utf8');
  assert.match(rules,/match \/klkDirectPushDispatch\/\{dispatchId\}\s*\{\s*allow read, write: if false;/);
});
