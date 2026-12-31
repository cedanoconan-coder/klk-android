import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import * as requestSecurity from '../supabase/functions/_shared/request-security.mjs';

const source=readFileSync(new URL('../supabase/functions/klk-assistant/index.ts',import.meta.url),'utf8');
const script=stripTypeScriptTypes(source.replace(/^import .*;\s*$/gm,''),{mode:'strip'});
const productionUrl='https://nrnqzzhhvjramxkahkqs.supabase.co';
const stagingUrl='https://syntheticproject.supabase.co';
const baseEnv={SUPABASE_URL:productionUrl,OPENAI_API_KEY:'synthetic-key',AI_PROVIDER:'openai',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service',KLK_DISTRIBUTED_ASSISTANT_BUDGET:'true'};
function harness({overrides={},budget={data:true},rejectJwt=false}={}){
  const env={...baseEnv,...overrides}; const calls=[]; let handler;
  vm.runInNewContext(script,{...requestSecurity,URL,URLSearchParams,Request,Response,AbortSignal,
    console:{log:()=>{},warn:()=>{},error:()=>{}},
    Deno:{env:{get:key=>env[key]},serve:callback=>{handler=callback;}},
    createRemoteJWKSet:()=>null,
    jwtVerify:async (_token,_keys,options)=>{calls.push(['verify',options.audience]);if(rejectJwt)throw Error('synthetic reject');return {payload:{sub:'synthetic_A'}};},
    createClient:(url,key,options)=>{
      assert.equal(key,'synthetic-service');assert.equal(options.auth.persistSession,false);
      calls.push(['client',url]);
      return {rpc:async (name,args)=>{calls.push(['rpc',name,args.p_uid,args.p_operation]);if(budget instanceof Error)throw budget;return budget;}};
    },
    fetch:async url=>{
      assert.equal(url,'https://api.openai.com/v1/responses');
      calls.push(['provider']);
      return Response.json({output:[{content:[{type:'output_text',text:'Respuesta de prueba'}]}]});
    }
  });
  const send=body=>handler(new Request('https://test.invalid',{method:'POST',headers:{Authorization:'Bearer synthetic-id-token'},body:JSON.stringify(body)}));
  return {calls,send};
}
test('assistant reserves quota using authenticated UID before provider and ignores client-selected UID',async()=>{
  const {calls,send}=harness();
  const result=await send({action:'chat',message:'prueba',uid:'other'});
  assert.equal(result.status,200);
  assert.deepEqual(calls,[['verify','klk-familia'],['client',productionUrl],['rpc','klk_consume_request_budget','synthetic_A','assistant-chat'],['provider']]);
});
test('quota denial and outages fail closed before provider',async()=>{
  for(const [budget,status] of [[{data:false},429],[{data:null,error:{code:'test'}},503],[{data:'true'},503],[Error('offline'),503]]){
    const {calls,send}=harness({budget});
    assert.equal((await send({action:'chat',message:'hola'})).status,status);
    assert.equal(calls.some(c=>c[0]==='provider'),false);
  }
});
test('feature flag off preserves existing provider path and local quota without DB writes',async()=>{
  const {calls,send}=harness({overrides:{KLK_DISTRIBUTED_ASSISTANT_BUDGET:'false',SUPABASE_SERVICE_ROLE_KEY:''}});
  for(let i=0;i<8;i++)assert.equal((await send({action:'chat',message:'hola'})).status,200);
  assert.equal((await send({action:'chat',message:'hola'})).status,429);
  assert.equal(calls.filter(c=>c[0]==='provider').length,8);
  assert.equal(calls.some(c=>c[0]==='rpc'||c[0]==='client'),false);
});
test('invalid session, empty chat and health do not consume shared budget',async()=>{
  const a=harness({rejectJwt:true});
  assert.equal((await a.send({action:'chat',message:'hola'})).status,401);
  assert.deepEqual(a.calls,[['verify','klk-familia']]);
  const b=harness();
  assert.equal((await b.send({action:'chat',message:''})).status,400);
  assert.equal((await b.send({action:'health'})).status,200);
  assert.equal(b.calls.some(c=>['rpc','provider','client'].includes(c[0])),false);
});
test('missing server key fails closed only when distributed quota is enabled',async()=>{
  const {calls,send}=harness({overrides:{SUPABASE_SERVICE_ROLE_KEY:''}});
  assert.equal((await send({action:'chat',message:'hola'})).status,503);
  assert.equal(calls.some(c=>['rpc','provider','client'].includes(c[0])),false);
});
test('staging requires explicit separate Firebase identity and cannot use production with a staging identity',async()=>{
  for(const overrides of [
    {SUPABASE_URL:stagingUrl},{SUPABASE_URL:stagingUrl,FIREBASE_PROJECT_ID:'klk-familia'},
    {SUPABASE_URL:productionUrl,FIREBASE_PROJECT_ID:'synthetic-staging'},
    {SUPABASE_URL:'https://unauthorized.invalid',FIREBASE_PROJECT_ID:'synthetic-staging'}
  ]){
    const {calls,send}=harness({overrides});
    assert.equal((await send({action:'chat',message:'hola'})).status,503);
    assert.deepEqual(calls,[]);
  }
  const {calls,send}=harness({overrides:{SUPABASE_URL:stagingUrl,FIREBASE_PROJECT_ID:'synthetic-staging'}});
  assert.equal((await send({action:'chat',message:'hola'})).status,200);
  assert.deepEqual(calls.slice(0,2),[['verify','synthetic-staging'],['client',stagingUrl]]);
});
test('unknown operation or invalid UID never reaches RPC',async()=>{
  const rpc=()=>assert.fail('unexpected RPC');
  assert.equal(await requestSecurity.distributedRequestBudget({enabled:true,uid:'user',operation:'not-allowed',rpc}),'denied');
  assert.equal(await requestSecurity.distributedRequestBudget({enabled:true,uid:'bad/id',operation:'assistant-chat',rpc}),'denied');
});
