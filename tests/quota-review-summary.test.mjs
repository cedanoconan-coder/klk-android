import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const start=html.indexOf("const klkOfficialMetricDefs=");
const end=html.indexOf("function klkOfficialMetricsRead()",start);
assert.ok(start>=0&&end>start);
const summarize=new Function(html.slice(start,end)+";return klkQuotaReviewSummary;")();
const now=Date.parse("2026-12-16T12:00:00Z");
test("missing or invalid limits do not imply healthy usage",()=>{
 const result=summarize({at:new Date(now).toISOString(),values:{reads:{used:0,limit:100},writes:{used:1,limit:0},deletes:{used:"",limit:100}}},now);
 assert.equal(result.count,1);assert.equal(result.total,15);assert.equal(result.alerts.length,0);assert.equal(result.stale,false);
});
test("alerts ordered by quota pressure and unknown metric ignored",()=>{
 const result=summarize({at:new Date(now-86400000).toISOString(),values:{reads:{used:80,limit:100},writes:{used:110,limit:100},deletes:{used:59,limit:100},firebaseCost:{used:60,limit:100},unknown:{used:999,limit:100}}},now);
 assert.equal(result.count,4);assert.deepEqual(result.alerts.map(x=>x.key),["writes","reads","firebaseCost"]);assert.equal(result.stale,true);
});
test("absent, future or malformed reviews are stale",()=>{
 for(const saved of [{},{at:"invalid"},{at:new Date(now+1).toISOString()}])assert.equal(summarize(saved,now).stale,true);
});
