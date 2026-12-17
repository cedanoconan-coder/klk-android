import {test} from "node:test";
import assert from "node:assert/strict";

import {classify,planMediaInventory} from "../functions/account-deletion-media-plan.mjs";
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

test("inventory is deduplicated, fail-closed, and review-only",()=>{
 const entry={bucket:"Chat-media",path:"avatars/owner/photo.jpg"};
 const result=planMediaInventory("owner",[entry,entry,{bucket:"Chat-media",path:"dm/chat/owner/file.bin"},{bucket:"Chat-media",path:"avatars/other/photo.jpg"}]);
 assert.equal(result.mode,"review-only");
 assert.equal(result.items.length,3);
 assert.equal(result.counts["shared-review"],1);
 assert.equal(result.counts["other-owner"],1);
 assert.throws(()=>planMediaInventory("../other",[entry]));
 assert.throws(()=>planMediaInventory("owner",[null]));
});
