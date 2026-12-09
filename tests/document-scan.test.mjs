import test from "node:test";
import assert from "node:assert/strict";
import {createDocumentPdf} from "../document-scan.mjs";
const jpeg=Uint8Array.from([255,216,1,2,3,255,217]);
test("PDF preserves embedded image bytes, orientation and xref offsets",async()=>{
 const blob=createDocumentPdf(jpeg,1200,1600);
 assert.equal(blob.type,"application/pdf");
 const bytes=Buffer.from(await blob.arrayBuffer()),s=bytes.toString("latin1");
 assert.ok(s.startsWith("%PDF-1.4"));
 assert.ok(s.includes("/MediaBox [0 0 595 842]"));
 assert.ok(bytes.includes(Buffer.from(jpeg)));
 const offset=Number(s.match(/startxref\n(\d+)/)[1]);
 assert.equal(s.slice(offset,offset+4),"xref");
 const entries=s.slice(offset).split("\n");
 for(let i=1;i<=5;i++){const pos=Number(entries[2+i].slice(0,10));assert.ok(s.slice(pos).startsWith(i+" 0 obj"));}
 const wide=Buffer.from(await createDocumentPdf(jpeg,1600,1200).arrayBuffer()).toString("latin1");
 assert.ok(wide.includes("/MediaBox [0 0 842 595]"));
});
test("Invalid input is rejected",()=>{assert.throws(()=>createDocumentPdf(new Uint8Array(4),10,10));assert.throws(()=>createDocumentPdf(jpeg,0,10));});
