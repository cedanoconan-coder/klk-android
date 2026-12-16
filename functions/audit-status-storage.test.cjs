"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {classify} = require("./audit-status-storage.cjs");
const now=Date.UTC(2026,11,16), h=3600000;
const p="statuses/testuser/12345678-1234-1234-1234-123456789abc.jpg";
const q="statuses/testuser/22345678-1234-1234-1234-123456789abc.mp3";
const row=(age,path=p)=>({uid:"testuser",storagePath:path,expiresAt:{toMillis:()=>now-age*h}});
const cases=[
 ["expired past grace",[row(72)],[p]],
 ["within grace",[row(47)],[]],
 ["active reference overrides expired",[row(72),row(-1)],[]],
 ["missing expiry protects",[row(72),{uid:"testuser",storagePath:p}],[]],
 ["wrong owner protects",[row(72),{...row(72),uid:"other"}],[]],
 ["chat file excluded",[row(72,"dm/chat/testuser/12345678-1234-1234-1234-123456789abc.jpg")],[]],
 ["music separately included",[{...row(72),musicStoragePath:q}],[p,q]],
 ["duplicate counted once",[row(72),row(80)],[p]]
];
for(const [name,input,want] of cases) test(name,()=>assert.deepEqual(classify(input,now).sort(),[...want].sort()));
