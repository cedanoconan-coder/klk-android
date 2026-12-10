
import test from "node:test";
import assert from "node:assert/strict";
import {nextDue,due} from "../klk-backup-schedule.mjs";
test("daily weekly monthly and manual",()=>{
 const last=new Date(2026,0,31,12).getTime();
 assert.equal(nextDue(last,"day"),new Date(2026,1,1,12).getTime());
 assert.equal(nextDue(last,"week"),new Date(2026,1,7,12).getTime());
 assert.equal(nextDue(last,"month"),new Date(2026,1,28,12).getTime());
 assert.equal(nextDue(last,"off"),Infinity);
 assert(!due(last,"day",last));assert(due(last,"day",nextDue(last,"day")));assert(due(0,"week",last));assert(!due(0,"off",last));
});
