import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
// Run against a disposable PostgreSQL WASM instance, never a remote DB.
const {PGlite}=await import(process.env.KLK_PGLITE_MODULE || "@electric-sql/pglite");
const migration=readFileSync(new URL("../../supabase/migrations/20261227_media_request_budget.sql",import.meta.url),"utf8");
test("distributed quota uses atomic counters, denies client roles and keeps accounts isolated",async()=>{
 const db=new PGlite();
 const consume=async(uid,op="media-upload")=>(await db.query("select public.klk_consume_request_budget($1,$2) as allowed",[uid,op])).rows[0].allowed;
 try {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(migration);
  await db.exec("set role service_role;");
  assert.equal(await consume("user_A"),true);
  const results=await Promise.all(Array.from({length:125},()=>consume("user_A")));
  assert.equal(results.filter(Boolean).length,119);
  assert.equal(await consume("user_A"),false);
  assert.equal(await consume("user_B"),true);
  const chatResults=await Promise.all(Array.from({length:12},()=>consume("user_A","assistant-chat")));
  assert.equal(chatResults.filter(Boolean).length,8);
  assert.equal(await consume("user_A","assistant-chat"),false);
  assert.equal(await consume("user_A"),false); // both counters independent
  assert.equal(await consume("user_B","assistant-chat"),true);
  assert.equal(await consume("user_B","media-upload"),true);
  assert.equal(await consume("user_B",null),false);
  assert.equal(await consume("user_B","unknown"),false);
  assert.equal(await consume("invalid/user"),false);
  await db.exec("update public.klk_request_budgets set window_start=statement_timestamp()-interval '61 seconds' where user_id='user_A' and operation='media-upload'");
  assert.equal(await consume("user_A"),true);
  assert.equal(await consume("user_A","assistant-chat"),false);
  await db.exec("update public.klk_request_budgets set window_start=statement_timestamp()-interval '2 days' where user_id='user_B'");
  const pruned=await db.query("select public.klk_prune_request_budgets() as deleted");
  assert.equal(pruned.rows[0].deleted,2);
  assert.equal((await db.query("select count(*)::int as n from public.klk_request_budgets")).rows[0].n,2);
  await db.exec("reset role; set role authenticated;");
  await assert.rejects(consume("user_A"),/permission denied/);
  await assert.rejects(consume("user_A","assistant-chat"),/permission denied/);
  await assert.rejects(db.query("select * from public.klk_request_budgets"),/permission denied/);
  await assert.rejects(db.query("delete from public.klk_request_budgets"),/permission denied/);
  await db.exec("reset role; set role anon;");
  await assert.rejects(consume("user_A"),/permission denied/);
  await assert.rejects(consume("user_A","assistant-chat"),/permission denied/);
  await assert.rejects(db.query("select public.klk_prune_request_budgets()"),/permission denied/);
 }finally{await db.close();}
});
