import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const engine=readFileSync(new URL("../e2ee-crypto-engine.js",import.meta.url),"utf8");
test("non-image encrypted attachments are represented before the network fetch and require explicit request",()=>{
 const a=html.indexOf("const attachmentMeta=decoded.payload"),b=html.indexOf("const transfer=await klkGetCipherBlob",a);
 assert.ok(a>=0&&b>a);
 assert.match(html.slice(a,b),/!klkExplicitMediaRequests\.has\(requestKey\)/);
 assert.match(html.slice(a,b),/klkDeferredAttachment:true/);
 assert.match(html,/klkExplicitMediaRequests\.add\(key\)/);
});
test("small video thumbnail is encrypted inside the key envelope",()=>{
 const a=engine.indexOf("const thumbnail=await klkEncryptedVideoThumbnail"),b=engine.indexOf("return {",a);
 assert.match(engine.slice(a,b),/\.\.\.\(thumbnail\?\{thumbnail\}:\{\}\)/);
 assert.match(engine,/thumbnail\.length<=9000/);
 assert.match(html,/data:image\\\/jpeg;base64/);
});
