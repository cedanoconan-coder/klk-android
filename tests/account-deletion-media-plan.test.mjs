import {test} from "node:test";
import assert from "node:assert/strict";

// A dry-run inventory classification only. No network, storage SDK or deletion.
// Unknown or shared paths are never approved for automatic deletion.
const segment=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s);
const file=s=>typeof s==="string"&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9]{1,12}$/.test(s);
function classify(uid,bucket,path){
 if(!segment(uid)||typeof path!=="string")return "review";
 const p=path.split("/");
 if(bucket==="firebase-profile"){
  if(p.length!==4||p[0]!=="users"||!segment(p[1])||p[2]!=="profile"||!file(p[3]))return "review";
  return p[1]===uid?"owned-profile":"other-owner";
 }
 if(bucket!=="Chat-media")return "review";
 if(p.length===3&&["avatars","covers","statuses"].includes(p[0])&&segment(p[1])&&file(p[2])){
  return p[1]===uid?"owned-personal-review-references":"other-owner";
 }
 if(p.length===4&&p[0]==="dm"&&segment(p[1])&&segment(p[2])&&file(p[3])){
  return p[2]===uid?"shared-review":"other-owner";
 }
 if(p.length===5&&p[0]==="once"&&segment(p[1])&&segment(p[2])&&segment(p[3])&&file(p[4])){
  return p[2]===uid?"shared-review":"other-owner";
 }
 if(p.length===2&&segment(p[0])&&file(p[1]))return p[0]===uid?"legacy-review":"other-owner";
 return "review";
}
test("classify only exact account-owned storage paths; do not authorize deletion",()=>{
 const u="synthetic-owner";
 const cases=[
 ["firebase-profile","users/"+u+"/profile/photo.jpg","owned-profile"],
 ["firebase-profile","users/"+u+"2/profile/photo.jpg","other-owner"],
 ["Chat-media","avatars/"+u+"/photo.jpg","owned-personal-review-references"],
 ["Chat-media","covers/"+u+"/photo.jpg","owned-personal-review-references"],
 ["Chat-media","statuses/"+u+"/clip.mp4","owned-personal-review-references"],
 ["Chat-media","avatars/"+u+"2/photo.jpg","other-owner"],
 ["Chat-media","dm/chat/"+u+"/file.bin","shared-review"],
 ["Chat-media","once/chat/"+u+"/message/file.bin","shared-review"],
 ["Chat-media","dm/"+u+"/other/file.bin","other-owner"],
 ["Chat-media","once/chat/other/"+u+"/file.bin","other-owner"],
 ["Chat-media",u+"/file.bin","legacy-review"],
 ["Chat-media","avatars/"+u+"/../other/photo.jpg","review"],
 ["Chat-media","avatars/"+u+"/%2e%2e.jpg","review"],
 ["Chat-media","avatars/"+u+"/nested/file.jpg","review"],
 ["Chat-media","avatars/"+u+"/","review"],
 ["unknown","avatars/"+u+"/photo.jpg","review"],
 ["drive","backups/"+u+"/backup.json","review"]
 ];
 for(const [b,p,want] of cases)assert.equal(classify(u,b,p),want,b+":"+p);
 assert.equal(classify("../other","Chat-media","avatars/other/photo.jpg"),"review");
});
