import {test} from "node:test";
import assert from "node:assert/strict";
import {validateQaConfig} from "../scripts/qa-config-preflight.mjs";
const fixture=()=>({capacitor:{appId:"com.klk.familia.qa",appName:"KLK Familia Prueba"},firebase:{projectId:"synthetic-qa",authDomain:"synthetic-qa.firebaseapp.com",storageBucket:"synthetic-qa.firebasestorage.app",apiKey:"synthetic",appId:"synthetic",messagingSenderId:"synthetic"},googleServices:{project_info:{project_id:"synthetic-qa"},client:[{client_info:{android_client_info:{package_name:"com.klk.familia.qa"}}}]},supabaseUrl:"https://abcdefghijklmnopqrst.supabase.co",officialUpdatesEnabled:false,backendVerified:true});
test("synthetic separated configuration is accepted for review, never authorizes release",()=>{
 assert.deepEqual(validateQaConfig(fixture()),{configurationReady:true,issues:[],releaseAuthorized:false});
});
test("production IDs, reused Google config, missing staging validation and official updates block readiness",()=>{
 for(const patch of [{capacitor:{appId:"com.klk.familia"}},{firebase:{...fixture().firebase,projectId:"klk-familia"}},{googleServices:{project_info:{project_id:"klk-familia"}}},{supabaseUrl:"https://nrnqzzhhvjramxkahkqs.supabase.co"},{officialUpdatesEnabled:true},{backendVerified:false}, {supabaseUrl:"https://abcdefghijklmnopqrst.supabase.co.evil.test"}]){
  assert.equal(validateQaConfig({...fixture(),...patch}).configurationReady,false);
 }
 assert.equal(validateQaConfig().configurationReady,false);
});
