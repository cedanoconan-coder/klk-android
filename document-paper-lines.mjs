// Detect printed document outlines even when a pale surface and shadows
// defeat global thresholding. Local processing only.
const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const polygonArea=q=>Math.abs(q.reduce((s,p,i)=>s+p.x*q[(i+1)%4].y-q[(i+1)%4].x*p.y,0))/2;
export function findPaperLines(gray,w,h){
 const n=w*h,mag=new Float32Array(n),gx=new Float32Array(n),gy=new Float32Array(n);
 const at=(x,y)=>gray[cl(Math.round(y),0,h-1)*w+cl(Math.round(x),0,w-1)];
 for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
  const i=y*w+x;gx[i]=(gray[i+1]-gray[i-1])*2+gray[i-w+1]-gray[i-w-1]+gray[i+w+1]-gray[i+w-1];gy[i]=(gray[i+w]-gray[i-w])*2+gray[i+w-1]-gray[i-w-1]+gray[i+w+1]-gray[i-w+1];mag[i]=Math.hypot(gx[i],gy[i])/4;
 }
 const d=Math.ceil(Math.hypot(w,h))+2,bins=2*d+1;
 function lines(vertical){
  const angles=Array.from({length:29},(_,i)=>(vertical?0:90)+(i-14)*2),normals=angles.map(a=>[Math.cos(a*Math.PI/180),Math.sin(a*Math.PI/180)]),acc=new Float32Array(bins*angles.length);
  for(let y=3;y<h-3;y++)for(let x=3;x<w-3;x++){
   const i=y*w+x,m=mag[i];if(m<12)continue;
   if(vertical?Math.abs(gx[i])<Math.abs(gy[i])*1.25:Math.abs(gy[i])<Math.abs(gx[i])*1.25)continue;
   const nx=gx[i]/(m*4),ny=gy[i]/(m*4);
   for(let k=0;k<normals.length;k++){const [c,s]=normals[k];if(Math.abs(nx*c+ny*s)<.96)continue;const r=Math.round(x*c+y*s)+d;acc[k*bins+r]+=Math.min(36,m);}
  }
  const peaks=[];for(let k=0;k<angles.length;k++)for(let r=2;r<bins-2;r++){const score=acc[k*bins+r];if(score<Math.min(w,h)*2.0||score<acc[k*bins+r-1]||score<acc[k*bins+r+1])continue;const [c,s]=normals[k];const rho=r-d,center=vertical?(rho-s*h/2)/c:(rho-c*w/2)/s;if(center<3||center>(vertical?w:h)-4)continue;peaks.push({c,s,r:rho,center,score,angle:angles[k]});}
  peaks.sort((a,b)=>b.score-a.score);const out=[];for(const p of peaks){if(out.some(q=>Math.abs(q.center-p.center)<4&&Math.abs(q.angle-p.angle)<8))continue;out.push(p);if(out.length>=22)break;}return out;
 }
 const xs=lines(true),ys=lines(false),intersect=(a,b)=>{const d=a.c*b.s-b.c*a.s;return{x:(a.r*b.s-b.r*a.s)/d,y:(a.c*b.r-b.c*a.r)/d};};
 const pairs=(ls,size)=>{const a=[];for(const l of ls)for(const r of ls)if(r.center-l.center>size*.23&&r.center-l.center<size*.95&&Math.abs(r.angle-l.angle)<19)a.push([l,r]);return a;};
 function side(a,b){const len=length(a,b),nx=-(b.y-a.y)/len,ny=(b.x-a.x)/len;let hit=0,sum=0;
  for(let j=1;j<=24;j++){const t=j/25,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;let best=0;
   for(let k=-1;k<=1;k++){const xx=x+nx*k,yy=y+ny*k,d=at(xx+nx*2,yy+ny*2)-at(xx-nx*2,yy-ny*2);best=Math.max(best,Math.abs(d));}
   if(best>=13)hit++;sum+=Math.min(60,best);
  }return{coverage:hit/24,strength:sum/24};
 }
 const sample=(q,u,v)=>({x:(1-v)*((1-u)*q[0].x+u*q[1].x)+v*((1-u)*q[3].x+u*q[2].x),y:(1-v)*((1-u)*q[0].y+u*q[1].y)+v*((1-u)*q[3].y+u*q[2].y)});
 function texture(q){let inner=0,outer=0,tiles=0;for(let j=0;j<8;j++)for(let i=0;i<6;i++){const u=.14+.72*(i+.5)/6,v=.12+.76*(j+.5)/8;const p=sample(q,u,v);let count=0;for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++)if(mag[cl(Math.round(p.y)+dy,0,h-1)*w+cl(Math.round(p.x)+dx,0,w-1)]>17)count++;inner+=count/49;if(count>=4)tiles++;}
  for(let i=0;i<12;i++)for(const [u,v] of [[-.04,(i+.5)/12],[1.04,(i+.5)/12],[(i+.5)/12,-.04],[(i+.5)/12,1.04]]){const p=sample(q,u,v);outer+=Math.min(1,mag[cl(Math.round(p.y),0,h-1)*w+cl(Math.round(p.x),0,w-1)]/24);}
  return {inner:inner/48,outer:outer/48,tiles:tiles/48};
 }
 let best=null,score=0;const candidates=[];
 for(const [l,r] of pairs(xs,w))for(const [t,b] of pairs(ys,h)){
  const q=[intersect(l,t),intersect(r,t),intersect(r,b),intersect(l,b)];if(q.some(p=>!Number.isFinite(p.x)||p.x<w*.025||p.x>w*.975||p.y<h*.025||p.y>h*.975))continue;
  const a=polygonArea(q)/(w*h);if(a<.12||a>.83)continue;
  const len=q.map((p,i)=>length(p,q[(i+1)%4])),ratio=(len[0]+len[2])/(len[1]+len[3]);if(ratio<.42||ratio>2.35||Math.max(len[0],len[2])/Math.min(len[0],len[2])>1.55||Math.max(len[1],len[3])/Math.min(len[1],len[3])>1.55)continue;
  const sides=q.map((p,i)=>side(p,q[(i+1)%4])),coverage=sides.map(x=>x.coverage);if(Math.min(...coverage)<.28||coverage.reduce((a,b)=>a+b,0)<2.2)continue;
  const strength=sides.reduce((a,b)=>a+b.strength,0)/4,tex=texture(q);if(strength<17||tex.tiles<.10)continue;
  const center=sample(q,.5,.5),central=1-.45*Math.hypot((center.x-w/2)/w,(center.y-h/2)/h),balance=Math.min(...coverage)*.5+coverage.reduce((a,b)=>a+b,0)/8;
  const value=balance*(.55+Math.min(1,strength/45))*(.55+Math.min(.8,tex.tiles*1.8)+Math.max(0,tex.inner-tex.outer)*.7)*central*(.85+.15*Math.sqrt(a));
  candidates.push({q,value,a});if(value>score){score=value;best=q;}
 }
 if(!best||score<.57)return null;
 const contained=(outer,p)=>outer.every((a,i)=>{const b=outer[(i+1)%4];return(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>=-3*length(a,b);});
 const ba=polygonArea(best);const outer=candidates.filter(c=>c.value>=score*.72&&c.a*w*h>ba*1.025&&c.a*w*h<ba*1.32&&best.every(p=>contained(c.q,p))).sort((a,b)=>b.value-a.value)[0];
 if(outer)best=outer.q;
 // Small conservative margin protects text and paper edges outside printed frame.
 const center=sample(best,.5,.5);best=best.map(p=>({x:cl(center.x+(p.x-center.x)*1.10,1,w-2),y:cl(center.y+(p.y-center.y)*1.10,1,h-2)}));
 return best.map(p=>({x:p.x/(w-1),y:p.y/(h-1)}));
}
