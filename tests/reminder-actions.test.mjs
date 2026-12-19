import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createBodyClockService} from '../packages/dsh/four-clocks/service.mjs'
const root=path.dirname(fileURLToPath(import.meta.url))
async function fixture(t){
 const dir=fs.mkdtempSync(path.join(root,'action-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 let at='2026-12-13T06:00:00Z',trust=true,id=0
 const cap={},options={ownerId:'action_fixture',dataDir:dir,authorize:ctx=>ctx===cap||ctx?.cap===cap,now:()=>at,timeGate:{assertTrusted(){if(!trust)throw Error('time_unconfirmed')}}}
 const s=createBodyClockService(options),run=(name,args)=>s.run(name,args,{cap,invocationId:'fixture-'+ ++id})
 await run('body_eat',{category:'lunch',name:'零星饭',amount:{value:1,unit:'bite'}});await run('body_drink',{category:'water',name:'水',amount:{value:1,unit:'sip'}})
 at='2026-12-13T10:00:00Z';await s.planReminders()
 const request=(action,extra={})=>({actionId:'panel-'+ ++id,token:s.readPanel().reminderActions.token,action,...extra})
 return{s,cap,options,run,request,at:v=>at=v,trust:v=>trust=v,raw:()=>fs.readFileSync(path.join(dir,'four-clocks.json')),store:()=>JSON.parse(fs.readFileSync(path.join(dir,'four-clocks.json')))}
}
test('read-only action projection does not write or plan new reminders; no source has no actions',async t=>{
 const f=await fixture(t),before=f.raw(),v=f.s.readPanel();assert.equal(v.reminderActions.options.length,3);assert.deepEqual(f.raw(),before)
 const no=path.join(root,'empty-'+Date.now());t.after(()=>fs.rmSync(no,{recursive:true,force:true}));const s=createBodyClockService({...f.options,dataDir:no});assert.deepEqual(s.readPanel().reminderActions.options,[]);assert.equal(fs.existsSync(no),false)
})
test('panel snooze defaults twenty minutes without body/settings/receipt changes or local pending deletion',async t=>{
 const f=await fixture(t),before=f.store(),result=await f.s.panelAction(f.request('meal:snooze'),f.cap),after=f.store()
 assert.equal(result.snooze.until,'2026-12-13T10:20:00.000Z');assert.deepEqual(after.body,before.body);assert.deepEqual(after.settings,before.settings);assert.deepEqual(after.receipts,before.receipts);assert.deepEqual(after.pending,before.pending);assert.equal(f.s.canDeliver(before.pending.eventKey),false)
})
test('same action id replays the original receipt after expiry and restart without extending deadline',async t=>{
 const f=await fixture(t),request=f.request('water:snooze',{minutes:35});const r=await f.s.panelAction(request,f.cap),before=f.raw()
 f.at('2026-12-13T11:00:00Z');const restarted=createBodyClockService(f.options),again=await restarted.panelAction(request,f.cap)
 assert.equal(again.duplicate,true);assert.equal(again.snooze.until,r.snooze.until);assert.deepEqual(f.raw(),before)
 await assert.rejects(restarted.panelAction({...request,minutes:40},f.cap),/id_conflict/)
})
test('skip only server-derived current dinner; overdue/water and body facts remain independent',async t=>{
 const f=await fixture(t),before=f.store().body,r=await f.s.panelAction(f.request('meal:skip'),f.cap)
 assert.equal(r.decision.day,'2026-12-13');assert.equal(r.decision.mealKind,'dinner');assert.deepEqual(f.store().body,before)
 await f.s.discardDelivery(f.store().pending.eventKey);const p=await f.s.planReminders();assert.deepEqual(p.batch.notices.map(n=>n.mode),['water-overdue'])
})
test('arbitrary tool, identity or meal payload cannot pass the panel route',async t=>{
 const f=await fixture(t);for(const extra of [{kind:'water'},{tool:'body_eat'},{ownerId:'other'},{day:'2026-12-12'},{mealKind:'breakfast'}])await assert.rejects(f.s.panelAction(f.request('meal:skip',extra),f.cap),/unsupported_field/)
 await assert.rejects(f.s.panelAction(f.request('body_eat'),f.cap),/not_available/)
 await assert.rejects(f.s.panelAction(f.request('meal:snooze'),{}),/not_authorized/)
})
test('tampered token, elapsed validity window, changed anchor and changed settings reject without writes',async t=>{
 for(const mode of ['tampered','expired','anchor','settings']){
  const f=await fixture(t),req=f.request('meal:snooze')
  if(mode==='tampered')req.token+='x';if(mode==='expired')f.at('2026-12-13T10:01:31Z')
  if(mode==='anchor')await f.run('body_eat',{category:'extra_meal',name:'又吃一口',amount:{value:1,unit:'bite'}})
  if(mode==='settings')await f.s.updateSettings({repeatAfterMinutes:22},0,f.cap)
  const before=f.raw();await assert.rejects(f.s.panelAction(req,f.cap),/token|stale/);assert.deepEqual(f.raw(),before)
 }
})
test('old token fails after service restart; historical matching receipts can produce fresh actions',async t=>{
 const f=await fixture(t),p=f.store().pending;await f.s.confirmDelivery(p.eventKey);const req=f.request('water:snooze')
 const restarted=createBodyClockService(f.options);await assert.rejects(restarted.panelAction(req,f.cap),/token/)
 const v=restarted.readPanel();assert.ok(v.reminderActions.options.some(o=>o.id==='water:snooze'));await restarted.panelAction({...req,actionId:'after-restart',token:v.reminderActions.token},f.cap)
})
test('processing is read-only truth; no fake eating action, water remains available, untrusted actions close',async t=>{
 const f=await fixture(t);await f.run('body_meal_start',{mealId:'m',category:'dinner',name:'饭'});await f.run('body_meal_bite',{mealId:'m',name:'饭',amount:{value:1,unit:'bite'},biteIndex:1})
 const v=f.s.readPanel();assert.equal(v.reminderActions.processing.state,'eating');assert.deepEqual(v.reminderActions.options.map(o=>o.id),['water:snooze'])
 const req=f.request('water:snooze');f.trust(false);assert.deepEqual(f.s.readPanel().reminderActions.options,[]);await assert.rejects(f.s.panelAction(req,f.cap),/time_unconfirmed/)
})
test('explicit skip never offers a past-day meal button from a historical reminder',async t=>{
 const f=await fixture(t),p=f.store().pending;await f.s.confirmDelivery(p.eventKey);f.at('2026-12-14T01:00:00Z')
 assert.equal(f.s.readPanel().reminderActions.options.some(o=>o.type==='skip'),false)
})
test('invalid delay and duplicate parallel clicks leave a single durable operation',async t=>{
 const f=await fixture(t);await assert.rejects(f.s.panelAction(f.request('water:snooze',{minutes:-1}),f.cap),/invalid_snooze/)
 const request=f.request('water:snooze'),before=f.store().body;const a=await Promise.all([f.s.panelAction(request,f.cap),f.s.panelAction(request,f.cap)])
 assert.equal(a.filter(r=>r.duplicate).length,1);assert.equal(f.store().panelActions.length,1);assert.deepEqual(f.store().body,before)
})
