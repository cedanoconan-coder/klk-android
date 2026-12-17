import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
const dir="docs/legal-preview/";
const pages=["privacidad","terminos","convivencia","eliminacion"];

test("borradores legales aislados: navegación válida y sin acciones de usuario",()=>{
 for(const name of pages){
  const html=read(dir+name+".html");
  assert.match(html,/<html lang="es">/);
  assert.match(html,/name="robots" content="noindex,nofollow"/);
  assert.match(html,/Borrador interno no vigente/);
  assert.ok(html.includes("klkfamilia01@gmail.com"));
  assert.ok(!html.includes("klkfamilia@gmail.com"));
  assert.doesNotMatch(html,/<(?:script|form|iframe|input|button)\b/i);
  const hrefs=[...html.matchAll(/href="([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(hrefs.sort(),pages.map(p=>"./"+p+".html").sort());
 }
 const app=read("index.html");
 assert.doesNotMatch(app,/href=["'][^"']*legal-preview\//);
 assert.equal(app.split("Correo oficial declarado por el titular: klkfamilia01@gmail.com").length-1,2);
 const preview=app.match(/<input id="klkLegalPreviewCheckbox"[^>]*>/)?.[0];
 assert.ok(preview);
 const age=app.match(/<input id="klkAgePreviewCheckbox"[^>]*>/)?.[0];
 assert.ok(age);
 assert.doesNotMatch(age,/\b(?:required|checked|name|onchange)\b/i);
 assert.doesNotMatch(preview,/\b(?:required|checked|name|onchange)\b/i);
});
test("estado legal cerrado por defecto; no fingir aprobación",()=>{
 const approval=JSON.parse(read(dir+"approval.json"));
 assert.equal(approval.status,"draft");
 assert.equal(approval.effectiveDate,null);
 assert.equal(approval.productionPublicationAuthorized,false);
 assert.equal(approval.ownerApproval,false);
 assert.equal(approval.legalReviewApproved,false);
 assert.equal(approval.accountDeletionVerified,false);
 assert.equal(approval.controller.emailVerified,false);
 assert.equal(approval.controller.privacyEmail,null);
 assert.equal(approval.controller.proposedPrivacyEmail,"klkfamilia01@gmail.com");
 assert.equal(approval.controller.emailCreated,true);
 assert.equal(approval.controller.emailConfirmedByOwner,true);
 assert.equal(typeof approval.controller.legalName,"string");
 assert.ok(approval.controller.legalName.trim().length>0);
 assert.equal(approval.controller.legalType,"natural_person");
 assert.equal(approval.controller.identityConfirmedByOwner,true);
 assert.equal(approval.controller.identityDocumentVerified,false);
 assert.equal(approval.audience.minimumAge,18);
 assert.equal(approval.audience.minimumAgeApprovedByOwner,true);
 assert.equal(approval.audience.ageGateVerified,false);
 assert.equal(approval.audience.ageGateActive,false);
});
