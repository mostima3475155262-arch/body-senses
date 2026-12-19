import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {ClockContinuity} from '../packages/dsh/clock/clock-continuity.mjs'
import {LOCAL_CLOCK_POLICY,computeProgramDigest,initializeLocalClock,createLocalClockProvider} from '../packages/dsh/clock/local-clock.mjs'

const root=path.dirname(fileURLToPath(import.meta.url))
function fixture(t){
  const dir=fs.mkdtempSync(path.join(root,'test-clock-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const packageDir=path.join(dir,'package'),controlDir=path.join(dir,'control'),ownerId='testowner'
  fs.mkdirSync(packageDir);fs.writeFileSync(path.join(packageDir,'index.js'),'export const testOnly=true\n');fs.writeFileSync(path.join(packageDir,'package.json'),'{}')
  let wall=Date.parse('2026-12-12T02:00:00.000Z'),mono=1000
  const programDigest=computeProgramDigest(packageDir),approval={approved:true,actor:'user',id:'synthetic-explicit-approval',policy:LOCAL_CLOCK_POLICY,newHistoryOnly:true,backfillLegacy:false,maxForwardCorrectionMs:5000,absoluteTimeVerified:false,offlineIntervalVerified:false}
  const initialize=(extra={})=>initializeLocalClock({controlDir,ownerId,programDigest,approval,wallNow:()=>wall,...extra})
  const provider=(extra={})=>createLocalClockProvider({ownerId,controlDir,packageDir,wallNow:()=>wall,continuityFactory:()=>new ClockContinuity({wallNow:()=>wall,monoNow:()=>mono,evidence:null}),...extra})
  const row=()=>JSON.parse(fs.readFileSync(path.join(controlDir,'clock-state.json'),'utf8'))
  function evidence(bookmark,delta){
    const baseline=wall
    return {mark:()=>bookmark,readAfter:()=>({source:'windows-system-event-log',oldest:1,newest:bookmark+2,events:[
      {recordId:bookmark+1,provider:'Microsoft-Windows-Kernel-General',eventId:1,at:new Date(wall).toISOString(),pid:123,
        data:{OldTime:new Date(baseline+1000).toISOString(),NewTime:new Date(baseline+1000+delta).toISOString(),Reason:'1',ProcessName:'C:\\Windows\\System32\\svchost.exe'}},
      {recordId:bookmark+2,provider:'Microsoft-Windows-Time-Service',eventId:35,at:new Date(wall).toISOString(),pid:123,data:{}},
    ]})}
  }
  const providerWithProof=(bookmark,delta)=>{
    const proof=evidence(bookmark,delta)
    return provider({continuityFactory:()=>new ClockContinuity({wallNow:()=>wall,monoNow:()=>mono,evidence:proof})})
  }
  return {dir,packageDir,controlDir,ownerId,programDigest,approval,initialize,provider,providerWithProof,row,
    advance(w,m=w){wall+=w;mono+=m},wall:()=>wall}
}
test('missing approval fails closed, without auto-bootstrap or directory creation',t=>{
  const f=fixture(t),p=f.provider();assert.throws(()=>p.assertTrusted(),/time_unconfirmed/)
  assert.equal(fs.existsSync(f.controlDir),false)
})
test('operator rejects missing/loose authorization before creating control',t=>{
  const f=fixture(t);assert.throws(()=>f.initialize({approval:{approved:true}}),/explicit_local_clock_approval_required/)
  assert.equal(fs.existsSync(f.controlDir),false)
})
test('operator initialization creates control only; no new intake or legacy body files',t=>{
  const f=fixture(t),result=f.initialize()
  assert.equal(result.absoluteTimeVerified,false);assert.equal(result.offlineIntervalVerified,false)
  assert.deepEqual(fs.readdirSync(f.controlDir).sort(),['authorization.json','clock-state.json'])
  assert.equal(fs.existsSync(path.join(f.dir,'body-clocks')),false)
  assert.throws(()=>f.initialize(),/clock_control_already_exists/)
})
test('owner mismatch and modified program hash are denied',t=>{
  const f=fixture(t);f.initialize()
  assert.throws(()=>f.provider({ownerId:'otherowner'}).assertTrusted(),/clock_authorization_binding_mismatch/)
  fs.writeFileSync(path.join(f.packageDir,'index.js'),'changed')
  assert.throws(()=>f.provider().assertTrusted(),/clock_program_changed/)
})
test('normal continuous time updates chained seq/hash/watermark and does not certify absolute time',t=>{
  const f=fixture(t);f.initialize();const initial=f.row(),p=f.provider()
  assert.equal(p.assertTrusted(),true);f.advance(1000);assert.equal(p.assertTrusted(),true)
  const latest=f.row();assert.equal(latest.seq,initial.seq+2);assert.notEqual(latest.hash,initial.hash)
  assert.equal(latest.lastWallMs,f.wall());assert.equal(p.describe().state,'trusted')
  assert.equal(p.describe().absoluteTimeVerified,false);assert.equal(p.describe().offlineIntervalVerified,false)
})
test('normal restart/long offline uses explicit local assumption with a fresh monotonic baseline',t=>{
  const f=fixture(t);f.initialize();f.provider().assertTrusted();const prior=f.row()
  f.advance(48*3600000,0);const after=f.provider();assert.equal(after.assertTrusted(),true)
  assert.equal(f.row().lastWallMs,f.wall());assert.notEqual(f.row().lastRunId,prior.lastRunId)
  assert.equal(after.describe().offlineIntervalVerified,false)
})
test('wall rollback across restart locks state persistently',t=>{
  const f=fixture(t);f.initialize();f.provider().assertTrusted();f.advance(-1,0)
  assert.throws(()=>f.provider().assertTrusted(),/clock_before_persisted_watermark/)
  assert.equal(f.row().state,'locked');f.advance(1000,1000)
  assert.throws(()=>f.provider().assertTrusted(),/persisted_clock_lock/)
})
test('runtime forward jump lacking event evidence is locked, never silently accepted',t=>{
  const f=fixture(t);f.initialize();const p=f.provider();p.assertTrusted();f.advance(5000,1000)
  assert.throws(()=>p.assertTrusted(),/clock_continuity_lost/);assert.equal(f.row().state,'locked')
})
test('runtime backward movement is locked and ordinary later progression does not unlock',t=>{
  const f=fixture(t);f.initialize();const p=f.provider();p.assertTrusted();f.advance(-1,1000)
  assert.throws(()=>p.assertTrusted(),/clock_continuity_lost/);f.advance(10000)
  assert.throws(()=>p.assertTrusted(),/time_unconfirmed/);assert.equal(f.row().state,'locked')
})
test('only corroborated Windows time-service forward correction is counted against budget',t=>{
  const f=fixture(t);f.initialize();const p=f.providerWithProof(10,3000);p.assertTrusted()
  f.advance(4000,1000);assert.equal(p.assertTrusted(),true)
  assert.equal(f.row().spentCorrectionMs,3000);assert.deepEqual(f.row().proofIds,[11])
  f.advance(1000,1000);p.assertTrusted();assert.equal(f.row().spentCorrectionMs,3000)
})
test('cumulative 5-second correction budget persists across process restart',t=>{
  const f=fixture(t);f.initialize();const first=f.providerWithProof(10,2500);first.assertTrusted();f.advance(3500,1000);first.assertTrusted()
  assert.equal(f.row().spentCorrectionMs,2500)
  const second=f.providerWithProof(100,2500);second.assertTrusted();f.advance(3500,1000);second.assertTrusted()
  assert.equal(f.row().spentCorrectionMs,5000)
})
test('a fresh process cannot reset or exceed the accumulated correction budget',t=>{
  const f=fixture(t);f.initialize();const first=f.providerWithProof(10,3000);first.assertTrusted();f.advance(4000,1000);first.assertTrusted()
  const second=f.providerWithProof(100,3000);second.assertTrusted();f.advance(4000,1000)
  assert.throws(()=>second.assertTrusted(),/clock_correction_budget_exceeded/);assert.equal(f.row().state,'locked')
})
test('interrupted check remains unknown across restart and is never auto-cleared',t=>{
  const f=fixture(t);f.initialize();const before=fs.readFileSync(path.join(f.controlDir,'clock-state.json'))
  fs.writeFileSync(path.join(f.controlDir,'clock-check.json'),'in-flight')
  assert.throws(()=>f.provider().assertTrusted(),/clock_check_outcome_unknown/)
  assert.throws(()=>f.provider().assertTrusted(),/clock_check_outcome_unknown/)
  assert.equal(fs.existsSync(path.join(f.controlDir,'clock-check.json')),true)
  assert.deepEqual(fs.readFileSync(path.join(f.controlDir,'clock-state.json')),before)
})
test('interrupted initialization cannot be completed by the runtime',t=>{
  const f=fixture(t);f.initialize();fs.writeFileSync(path.join(f.controlDir,'clock-initialize.json'),'partial')
  assert.throws(()=>f.provider().assertTrusted(),/clock_initialization_outcome_unknown/)
  assert.equal(fs.existsSync(path.join(f.controlDir,'clock-initialize.json')),true)
})
test('tampered/truncated state is rejected rather than migrated or repaired',t=>{
  const f=fixture(t);f.initialize();const file=path.join(f.controlDir,'clock-state.json')
  fs.writeFileSync(file,'{"format":1}');assert.throws(()=>f.provider().assertTrusted(),/clock_record_truncated/)
  assert.equal(fs.readFileSync(file,'utf8'),'{"format":1}')
})
test('another provider process changing the control is detected by the original process',t=>{
  const f=fixture(t);f.initialize();const first=f.provider();first.assertTrusted();f.provider().assertTrusted()
  assert.throws(()=>first.assertTrusted(),/clock_control_changed_outside_process/)
})
