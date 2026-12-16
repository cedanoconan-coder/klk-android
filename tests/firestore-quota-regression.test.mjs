import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const html=fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
const calls=fs.readFileSync(new URL("../calls.js",import.meta.url),"utf8");
test("Firestore quota errors back off for five to thirty minutes; network errors stay responsive",()=>{
 const start=html.indexOf("function klkChatRetryDelay("),end=html.indexOf("function klkStopConversationEntry(",start);
 assert.ok(start>=0&&end>start);
 const context=vm.createContext({});
 vm.runInContext(html.slice(start,end),context);
 const delay=context.klkChatRetryDelay,quota={code:"firestore/resource-exhausted"};
 assert.equal(delay(0,quota),300000);
 assert.equal(delay(1,quota),600000);
 assert.equal(delay(10,quota),1800000);
 assert.equal(delay(0,{code:"unavailable"}),1000);
 assert.equal(delay(10,{code:"unavailable"}),30000);
 assert.equal(delay({},quota),300000);
 assert.match(html,/klkChatRetryDelay\(entry\.attempt\|\|0,error\)/);
 assert.match(html,/klkChatRetryDelay\(klkConversationListAttempt\+\+,error\)/);
 assert.match(html,/if\(quota&&Date\.now\(\)<retryAt\)return/);
});
test("incoming calls query excludes old completed calls; history starts only on demand",()=>{
 assert.match(calls,/where\("calleeUid","==",uid\)\.where\("status","==","ringing"\)\.onSnapshot/);
 assert.match(calls,/if\(!uid\|\|uid!==currentUid\|\|callHistoryOwner===uid\)return/);
 assert.match(calls,/watchCallHistory\(currentUid\);renderCallContacts/);
 assert.match(calls,/if\(\$\("callsPanel"\)\?\.style\.display==="block"\)watchCallHistory\(user\.uid\)/);
 assert.match(calls,/if\(nextUid!==currentUid\)stopCallHistory\(\)/);
});
