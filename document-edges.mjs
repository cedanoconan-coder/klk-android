import {findPaperLines} from "./document-paper-lines.mjs?v=2";
// Local document edge detection and perspective correction, no uploads or dependencies.
const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a.x*b.y-b.x*a.y;},0))/2;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const fullQuad=()=>[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
export function validQuad(q){
 return Array.isArray(q)&&q.length===4&&q.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1)&&area(q)>.015&&q.every((p,i)=>cross(p,q[(i+1)%4],q[(i+2)%4])>.002);
}
function hull(points){
 points.sort((a,b)=>a.x-b.x||a.y-b.y);const lo=[],hi=[];
 for(const p of points){while(lo.length>1&&cross(lo[lo.length-2],lo[lo.length-1],p)<=0)lo.pop();lo.push(p);}
 for(let i=points.length-1;i>=0;i--){const p=points[i];while(hi.length>1&&cross(hi[hi.length-2],hi[hi.length-1],p)<=0)hi.pop();hi.push(p);}
 lo.pop();hi.pop();return lo.concat(hi);
}
function quadFromHull(h){
 if(h.length<4)return null;
 const p=h.slice();
 while(p.length>4){let best=Infinity,index=0;for(let i=0;i<p.length;i++){const a=p[(i+p.length-1)%p.length],b=p[i],c=p[(i+1)%p.length];const cost=Math.abs(cross(a,b,c))/Math.max(1,dist(a,c));if(cost<best){best=cost;index=i;}}p.splice(index,1);}
 if(area(p)<area(h)*.84)return null;
 // Start at the upper-left corner and preserve clockwise order.
 let first=0;for(let i=1;i<4;i++)if(p[i].x+p[i].y<p[first].x+p[first].y)first=i;
 return Array.from({length:4},(_,i)=>p[(first+i)%4]);
}
function otsu(gray){
 const h=new Uint32Array(256);let sum=0;for(const v of gray){h[v]++;sum+=v;}
 let total=0,s=0,best=-1,t=127;
 for(let i=0;i<256;i++){total+=h[i];s+=h[i]*i;const rest=gray.length-total;if(!total||!rest)continue;const delta=s/total-(sum-s)/rest,score=total*rest*delta*delta;if(score>best){best=score;t=i;}}
 return t;
}
function boundaryEvidence(q,gray,w,h){
 const sample=(x,y)=>gray[clamp(Math.round(y),0,h-1)*w+clamp(Math.round(x),0,w-1)];
 const d=Math.max(2,Math.min(w,h)*.012),scores=[];
 for(let i=0;i<4;i++){
  const a=q[i],b=q[(i+1)%4],len=dist(a,b),nx=-(b.y-a.y)/len,ny=(b.x-a.x)/len;
  let n=0,contrast=0,hits=0;
  for(let j=1;j<=19;j++){const t=j/20,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;
   if(x-nx*d<0||x-nx*d>=w||y-ny*d<0||y-ny*d>=h)continue;
   const diff=sample(x+nx*d,y+ny*d)-sample(x-nx*d,y-ny*d);contrast+=diff;n++;if(Math.abs(diff)>=16)hits++;}
  if(n<8)return 0;
  scores.push(Math.abs(contrast/n)*(.5+.5*hits/n));
 }
 return Math.min(...scores)*.4+scores.reduce((a,b)=>a+b,0)/4*.6;
}
// Input is a downsampled RGBA frame (ideally 320-480 px on its longest side).
// Return normalized corners, or null when there is no convincing complete page.
export function detectDocumentQuad(rgba,w,h){
 if(w<24||h<24||rgba.length!==w*h*4)return null;
 const n=w*h,g=new Uint8Array(n);
 for(let i=0;i<n;i++)g[i]=Math.round(.299*rgba[4*i]+.587*rgba[4*i+1]+.114*rgba[4*i+2]);
 const t=otsu(g),thresholds=[...new Set([t,clamp(t+24,20,235),clamp(t-24,20,235),clamp(t+48,20,235)])];
 const seen=new Uint8Array(n),queue=new Int32Array(n);
 let best=null,bestScore=0;
 for(const threshold of thresholds)for(const bright of [true,false]){
  seen.fill(0);const inside=i=>bright?g[i]>threshold:g[i]<=threshold;
  for(let seed=0;seed<n;seed++){
   if(seen[seed]||!inside(seed))continue;
   let head=0,tail=1;queue[0]=seed;seen[seed]=1;
   let minX=w,maxX=0,minY=h,maxY=0;
   while(head<tail){
    const i=queue[head++],x=i%w,y=(i/w)|0;
    if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
    const visit=j=>{if(!seen[j]&&inside(j)){seen[j]=1;queue[tail++]=j;}};
    if(x)visit(i-1);if(x<w-1)visit(i+1);if(y)visit(i-w);if(y<h-1)visit(i+w);
   }
   if(tail<n*.07||maxX-minX<w*.20||maxY-minY<h*.20)continue;
   // Complete outline required: avoid cropping a page cut off by the photo.
   if(minX<=1||minY<=1||maxX>=w-2||maxY>=h-2)continue;
   const rowMin=new Int32Array(h).fill(w),rowMax=new Int32Array(h).fill(-1);
   for(let j=0;j<tail;j++){const i=queue[j],x=i%w,y=(i/w)|0;if(x<rowMin[y])rowMin[y]=x;if(x>rowMax[y])rowMax[y]=x;}
   const pts=[];for(let y=minY;y<=maxY;y++)if(rowMax[y]>=0){pts.push({x:rowMin[y],y});if(rowMin[y]!==rowMax[y])pts.push({x:rowMax[y],y});}
   const outline=hull(pts),q=quadFromHull(outline);if(!q)continue;
   const a=area(q),fraction=a/n,fill=tail/a;
   if(fraction<.10||fraction>.88||fill<.50||fill>1.15)continue;
   const normalized=q.map(p=>({x:p.x/(w-1),y:p.y/(h-1)}));if(!validQuad(normalized))continue;
   const lens=q.map((p,i)=>dist(p,q[(i+1)%4]));
   if(Math.min(...lens)<Math.min(w,h)*.16||Math.max(lens[0],lens[2])/Math.min(lens[0],lens[2])>2.2||Math.max(lens[1],lens[3])/Math.min(lens[1],lens[3])>2.2)continue;
   const evidence=boundaryEvidence(q,g,w,h);if(evidence<17)continue;
   const score=fraction*Math.min(1,fill)*Math.min(2,evidence/25);
   if(score>bestScore){bestScore=score;best=normalized;}
  }
 }
 const inner=findPaperLines(g,w,h);
 if(validQuad(inner)){
  // Prefer a clear printed page nested in a substantially larger outline.
  if(!best)return inner;
  const innerArea=area(inner),outerArea=area(best);
  const enclosed=inner.every(p=>best.every((a,i)=>cross(a,best[(i+1)%4],p)>=-.02));
  // A printed inner frame is not the paper edge. Preserve the larger credible outline.
  if(enclosed&&outerArea>innerArea)return best;
 }
 return best;
}
export function projectiveMap(q){
 // Map the destination unit square to the source quadrilateral.
 const [p0,p1,p2,p3]=q,dx1=p1.x-p2.x,dx2=p3.x-p2.x,dx3=p0.x-p1.x+p2.x-p3.x,dy1=p1.y-p2.y,dy2=p3.y-p2.y,dy3=p0.y-p1.y+p2.y-p3.y;
 const det=dx1*dy2-dx2*dy1;
 if(Math.abs(det)<1e-10)throw Error("Bordes de documento inválidos");
 const g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 const a=p1.x-p0.x+g*p1.x,b=p3.x-p0.x+h*p3.x,d=p1.y-p0.y+g*p1.y,e=p3.y-p0.y+h*p3.y;
 return (u,v)=>{const z=g*u+h*v+1;return{x:(a*u+b*v+p0.x)/z,y:(d*u+e*v+p0.y)/z};};
}
export function rectifyDocument(rgba,w,h,q,maxSide=2400){
 if(!validQuad(q)||w<2||h<2||rgba.length!==w*h*4)throw Error("No se pudo recuadrar el documento");
 const p=q.map(v=>({x:v.x*(w-1),y:v.y*(h-1)})),map=projectiveMap(q);
 const width=Math.max(dist(p[0],p[1]),dist(p[3],p[2])),height=Math.max(dist(p[0],p[3]),dist(p[1],p[2]));
 const scale=Math.min(1,maxSide/Math.max(width,height)),ow=Math.max(2,Math.round(width*scale)+1),oh=Math.max(2,Math.round(height*scale)+1),data=new Uint8ClampedArray(ow*oh*4);
 for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){
  const point=map(x/(ow-1),y/(oh-1)),sx=clamp(point.x*(w-1),0,w-1),sy=clamp(point.y*(h-1),0,h-1),ix=Math.floor(sx),iy=Math.floor(sy),fx=sx-ix,fy=sy-iy;
  const i00=(iy*w+ix)*4,i10=(iy*w+Math.min(ix+1,w-1))*4,i01=(Math.min(iy+1,h-1)*w+ix)*4,i11=(Math.min(iy+1,h-1)*w+Math.min(ix+1,w-1))*4,o=(y*ow+x)*4;
  for(let k=0;k<3;k++)data[o+k]=(rgba[i00+k]*(1-fx)+rgba[i10+k]*fx)*(1-fy)+(rgba[i01+k]*(1-fx)+rgba[i11+k]*fx)*fy;data[o+3]=255;
 }
 return {data,width:ow,height:oh};
}
