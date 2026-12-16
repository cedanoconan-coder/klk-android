import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const a=html.indexOf("const klkOfficialMetricDefs="),b=html.indexOf("function klkOfficialMetricsRead()",a);
assert.ok(a>=0&&b>a);
const {klkOfficialMetricDefs,klkOfficialMetricNumber,klkOfficialMetricState}=new Function(html.slice(a,b)+";return {klkOfficialMetricDefs,klkOfficialMetricNumber,klkOfficialMetricState};")();
test("private quota panel is located only in the owner profile",()=>{
 const profile=html.slice(html.indexOf('id="homeProfilePanel"'),html.indexOf('class="homeSearch"'));
 assert.ok(profile.includes('id="klkDataPanel"'));
 assert.equal(html.split('id="klkDataPanel"').length-1,1);
 assert.match(html,/if\(panel\)\{panel.hidden=!allowed;if\(!allowed\)panel.open=false;\}/);
 assert.match(html,/function klkSaveOfficialMetrics\(\)\{\s*if\(auth\?\.currentUser\?\.uid!==KLK_DATA_OWNER\)return;/);
});
test("manual usage distinguishes missing from zero and validates numbers",()=>{
 assert.equal(klkOfficialMetricNumber(""),null);
 assert.equal(klkOfficialMetricNumber(null),null);
 assert.equal(klkOfficialMetricNumber("0"),0);
 assert.equal(klkOfficialMetricNumber("-1"),null);
 assert.equal(klkOfficialMetricNumber("Infinity"),null);
 assert.equal(klkOfficialMetricState(0,100).percent,0);
 assert.equal(klkOfficialMetricState(null,100).percent,null);
 assert.equal(klkOfficialMetricState(10,0).percent,null);
});
test("alerts at each threshold including over quota",()=>{
 for(const [n,label] of [[59,"Dentro del límite"],[60,"Atención"],[80,"Alto"],[90,"Muy alto"],[95,"Crítico"],[101,"Límite alcanzado o superado"]]){
 assert.equal(klkOfficialMetricState(n,100).label,label);
 }
});
test("reads, writes, deletes and both provider budgets are represented; dashboard is local-only",()=>{
 const keys=klkOfficialMetricDefs.map(x=>x[0]);
 for(const key of ["reads","writes","deletes","firebaseCost","supabaseCost","supabaseEgress"])assert.ok(keys.includes(key));
 const section=html.slice(a,html.indexOf("function klkDataKey()",b));
 assert.doesNotMatch(section,/\bfetch\s*\(|\.collection\s*\(|\.onSnapshot\s*\(/);
});
