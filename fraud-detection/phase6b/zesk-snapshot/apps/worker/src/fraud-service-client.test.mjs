import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, chmodSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { checkSyntheticServiceReady, deliverSyntheticEvent, FraudDeliveryError, validateSyntheticEvent } from "./fraud-service-client.mjs";

const event = {
  schema_version: 2,
  event_id: "synthetic_event_00000001",
  event_type: "submission.verification_required",
  fixture_id: "clip_a_review",
  occurred_at: "2026-12-03T10:00:00Z",
  correlation_id: "synthetic_trace_000001",
};
const base = { enabled: true, mode: "synthetic-integration", url: "http://127.0.0.1:4444/integration/v2", token: "t".repeat(48), timeoutMs: 500 };
const receipt = (e, status = "accepted") => ({schema_version:2,event_id:e.event_id,receipt_id:`synthetic_receipt_${e.event_id}`,correlation_id:e.correlation_id,status,advisory_status:"Review required",synthetic:true});

test("fails closed when disabled, emergency-off, non-synthetic, or public URL", async () => {
  for (const options of [{enabled:false},{emergencyDisabled:true},{mode:"production"},{url:"https://example.com/integration/v2"}]) {
    await assert.rejects(deliverSyntheticEvent(event,{...base,...options,fetchImpl:()=>{throw Error("network must not run")}}), FraudDeliveryError);
  }
});

test("allows only the private Docker service alias for live HTTP", async () => {
  const internal = { ...base, url: "http://fraud-service:4400/integration/v2" };
  let requested;
  await deliverSyntheticEvent(event, { ...internal, fetchImpl: async (url) => {
    requested = String(url);
    return new Response(JSON.stringify(receipt(event)), { status: 200 });
  } });
  assert.equal(requested, "http://fraud-service:4400/integration/v2/events");
  await assert.rejects(deliverSyntheticEvent(event, { ...internal, url: "http://other-service:4400/integration/v2" }), /loopback HTTP and v2 path/);
});

test("validates strict synthetic envelope and forbids tenant claims", () => {
  assert.equal(validateSyntheticEvent(event),event);
  assert.throws(()=>validateSyntheticEvent({...event,tenant_id:"synthetic_tenant_b"}),/Invalid synthetic event/);
  assert.throws(()=>validateSyntheticEvent({...event,event_type:"payout.release"}),/Invalid synthetic event/);
  assert.throws(()=>validateSyntheticEvent({...event,fixture_id:"clip_b_missing",event_type:"provider.observation_corrected"}),/mismatch/);
});

test("sends scoped idempotent request and validates minimal receipt", async () => {
  let sent;
  const result = await deliverSyntheticEvent(event,{...base,fetchImpl:async (url,init)=>{
    sent={url:String(url),init}; return new Response(JSON.stringify(receipt(event)),{status:200,headers:{"content-type":"application/json"}});
  }});
  assert.equal(sent.url,"http://127.0.0.1:4444/integration/v2/events");
  assert.equal(sent.init.headers["idempotency-key"],event.event_id);
  assert.equal(sent.init.headers["x-correlation-id"],event.correlation_id);
  assert.equal(JSON.parse(sent.init.body).tenant_id,undefined);
  assert.equal(result.status,"accepted");
});

test("retries bounded transient failures, returns duplicate receipt", async () => {
  let count=0;
  const result=await deliverSyntheticEvent(event,{...base,fetchImpl:async()=>{
    count++; return count<3?new Response("",{status:503}):new Response(JSON.stringify(receipt(event,"duplicate")),{status:200});
  }});
  assert.equal(count,3); assert.equal(result.status,"duplicate");
});

test("does not retry authorization rejection or malformed receipt", async () => {
  let count=0;
  await assert.rejects(deliverSyntheticEvent(event,{...base,fetchImpl:async()=>{count++;return new Response("",{status:403})}}),/rejected/);
  assert.equal(count,1);
  await assert.rejects(deliverSyntheticEvent(event,{...base,fetchImpl:async()=>new Response("{}",{status:200})}),/invalid receipt/);
});

test("requires owner-only credential file", async () => {
  const dir=mkdtempSync(join(tmpdir(),"zesk6b-token-"));
  try {
    const path=join(dir,"token"); writeFileSync(path,"t".repeat(48)); chmodSync(path,0o644);
    assert.rejects(deliverSyntheticEvent(event,{...base,token:undefined,tokenFile:path}),/must be private/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test("checks authenticated readiness with a bounded request", async () => {
  let sent;
  const value=await checkSyntheticServiceReady({...base,fetchImpl:async(url,init)=>{
    sent={url:String(url),init};return new Response(JSON.stringify({ok:true}),{status:200});
  }});
  assert.equal(sent.url,"http://127.0.0.1:4444/integration/v2/ready");
  assert.equal(sent.init.headers.authorization,`Bearer ${base.token}`);
  assert.equal(value.ok,true);
});

test("bounded timeout and retry exhaustion return sanitized error", async () => {
  let count=0;
  await assert.rejects(deliverSyntheticEvent(event,{...base,fetchImpl:async(_url,init)=>{
    count++; assert.ok(init.signal); throw Error("private network details");
  }}),/request failed/);
  assert.equal(count,3);
});
