// Minimal image-only, one-page PDF. No network or external PDF dependency.
export function createDocumentPdf(jpeg,width,height){
 if(!(jpeg instanceof Uint8Array)||jpeg.length<4||jpeg[0]!==255||jpeg[1]!==216)throw Error("JPEG inválido");
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error("Dimensiones inválidas");
 const encoder=new TextEncoder(),parts=[],offsets=[0];let length=0;
 const add=value=>{const bytes=typeof value==="string"?encoder.encode(value):value;parts.push(bytes);length+=bytes.length;};
 const obj=(id,body)=>{offsets[id]=length;add(id+" 0 obj\n");add(body);add("\nendobj\n");};
 const landscape=width>height,pw=landscape?842:595,ph=landscape?595:842,margin=18;
 const scale=Math.min((pw-margin*2)/width,(ph-margin*2)/height),w=width*scale,h=height*scale;
 const number=n=>n.toFixed(3),commands="q\n"+number(w)+" 0 0 "+number(h)+" "+number((pw-w)/2)+" "+number((ph-h)/2)+" cm\n/Scan Do\nQ\n";
 add("%PDF-1.4\n");add(new Uint8Array([37,226,227,207,211,10]));
 obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
 obj(2,"<< /Type /Pages /Count 1 /Kids [3 0 R] >>");
 obj(3,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Scan 4 0 R >> >> /Contents 5 0 R >>");
 offsets[4]=length;add("4 0 obj\n<< /Type /XObject /Subtype /Image /Width "+width+" /Height "+height+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+jpeg.length+" >>\nstream\n");add(jpeg);add("\nendstream\nendobj\n");
 obj(5,"<< /Length "+encoder.encode(commands).length+" >>\nstream\n"+commands+"endstream");
 const xref=length;add("xref\n0 6\n0000000000 65535 f \n");
 for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
 add("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
 return new Blob(parts,{type:"application/pdf"});
}
