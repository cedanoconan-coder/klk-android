import {test} from "node:test";
import assert from "node:assert/strict";
import {removeReviewedPersonalMedia,listCanonicalPersonalMedia} from "../functions/account-deletion-reviewed-media.mjs";
const uid="synthetic",now=200000000,old=now-90000000;
function fixture(overrides={}){
 const calls=[],cfg={enabled:true,executionEnabled:true,...overrides.cfg},req={uid,status:"processing",stage:"owned-data-removed",...overrides.req};
 const review={uid,approved:true,uploadFenceVerified:true,sharedReferencesReviewed:true,fencedAt:{toMillis:()=>old},paths:["avatars/"+uid+"/x.png","covers/"+uid+"/x.png","avatars/"+uid+"/x.png"],...overrides.review};
 const db={doc:path=>({get:async()=>({data:()=>({"accountDeletionConfig/current":cfg,["accountDeletionRequests/"+uid]:req,["accountDeletionMediaReviews/"+uid]:review})[path]})})};
 const auth={getUser:async()=>({disabled:overrides.disabled??true})};
 let objects=new Set(overrides.objects??["avatars/"+uid+"/x.png","covers/"+uid+"/x.png"]);
 const storage={from:name=>{assert.equal(name,"Chat-media");return {
  list:async(prefix,{limit,offset})=>({data:[...objects].filter(x=>x.startsWith(prefix+"/")).sort().slice(offset,offset+limit).map(x=>({id:x,name:x.slice(prefix.length+1)})),error:null}),
  remove:async paths=>{calls.push(paths);if(!overrides.error&&!overrides.sticky)for(const path of paths)objects.delete(path);return {error:overrides.error??null};}
 };}};
 return {calls,args:{db,auth,storage,uid,now}};
}
test("only reviewed exact personal paths are removed, without finalizing account",async()=>{
 const f=fixture();assert.deepEqual(await removeReviewedPersonalMedia(f.args),{stage:"canonical-personal-media-verified-empty",count:2,identityDeleted:false});
 assert.deepEqual(f.calls,[["avatars/"+uid+"/x.png","covers/"+uid+"/x.png"]]);
});
test("fails closed before mutation for unapproved or shared data",async()=>{
 for(const o of [{cfg:{executionEnabled:false}},{req:{status:"pending"}},{review:{approved:false}},{review:{uploadFenceVerified:false}},{review:{sharedReferencesReviewed:false}},{review:{fencedAt:{toMillis:()=>now-1000}}},{disabled:false},{review:{paths:["avatars/other/x.png"]}},{review:{paths:["dm/chat/"+uid+"/x.bin"]}},{review:{paths:[uid+"/x.bin"]}},{review:{paths:["avatars/"+uid+"/../x.png"]}}]){
  const f=fixture(o);await assert.rejects(removeReviewedPersonalMedia(f.args));assert.deepEqual(f.calls,[]);
 }
 const f=fixture({error:{message:"synthetic error"}});await assert.rejects(removeReviewedPersonalMedia(f.args),/incomplete/);
});

test("new objects require review; retained objects prevent success",async()=>{
 const f=fixture({objects:["avatars/"+uid+"/unreviewed.png"]});
 await assert.rejects(removeReviewedPersonalMedia(f.args),/Inventory changed/);assert.deepEqual(f.calls,[]);
 const g=fixture({sticky:true});await assert.rejects(removeReviewedPersonalMedia(g.args),/still present/);
 const h=fixture({objects:[]});assert.equal((await removeReviewedPersonalMedia(h.args)).count,0);assert.deepEqual(h.calls,[]);
});
test("inventory paginates and rejects folders, repeated entries and upstream failures",async()=>{
 const files=Array.from({length:101},(_,i)=>({id:String(i),name:"f"+String(i).padStart(3,"0")+".png"}));
 const offsets=[];
 const bucket={list:async(prefix,{offset,limit})=>{offsets.push([prefix,offset]);return {data:prefix==="avatars/"+uid?files.slice(offset,offset+limit):[],error:null};}};
 assert.equal((await listCanonicalPersonalMedia(bucket,uid)).length,101);
 assert.ok(offsets.some(([p,o])=>p==="avatars/"+uid&&o===100));
 for(const data of [[{id:null,name:"nested"}],[files[0],files[0]],[{id:"x",name:"../x.png"}]]){
  await assert.rejects(listCanonicalPersonalMedia({list:async()=>({data,error:null})},uid));
 }
 await assert.rejects(listCanonicalPersonalMedia({list:async()=>({data:null,error:{}})},uid),/incomplete/);
});
