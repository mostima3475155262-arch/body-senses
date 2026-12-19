import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {BodyWorld} from '../packages/coopanion/src/world.ts'
import {createDshBodyAdapter} from '../packages/dsh/adapter.mjs'
import {createBodyClockService} from '../packages/dsh/four-clocks/service.mjs'
import {createLocalClockProvider} from '../packages/dsh/clock/local-clock.mjs'
import {createBindingStore} from '../packages/dsh/binding-store.mjs'
import {startSync,ingest,issue} from '../packages/dsh/four-clocks/island-sync.mjs'
const pkg=host=>path.resolve(import.meta.dirname,'../packages',host)
function fixture(t){
 const home=fs.mkdtempSync(path.join(os.tmpdir(),'body-public-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const setup=(host,id,...flags)=>spawnSync(process.execPath,[path.join(pkg(host),'setup.mjs'),id,...flags],
   {encoding:'utf8',env:{...process.env,HOME:home,USERPROFILE:home}})
 return {home,setup,init:(host,id='sample')=>{const r=setup(host,id,'--accept-local-clock');assert.equal(r.status,0,r.stderr);return path.join(home,'.body-senses',host,id)}}
}
test('fresh install requires consent, rejects traversal and never resets a profile',t=>{
 const f=fixture(t)
 for(const host of ['dsh','coopanion']){
  assert.notEqual(f.setup(host,'sample').status,0)
  assert.notEqual(f.setup(host,'../x','--accept-local-clock').status,0)
  const root=f.init(host)
  assert.ok(fs.existsSync(path.join(root,'clock/authorization.json')))
  assert.notEqual(f.setup(host,'sample','--accept-local-clock').status,0)
 }
 assert.ok(!fs.existsSync(path.join(f.home,'.dsh')))
})
test('Coopanion: new profile, owner lock and host authorization',async t=>{
 const f=fixture(t);f.init('coopanion')
 const w=new BodyWorld({home:f.home,ownerId:'sample'})
 const host={toolCallAuthVersion:1,authorizeToolCall:()=>({principal:{hostId:'mock',rootId:'a',rootEpoch:1,callId:'c'},assertCurrent(){}})}
 await w.start(host);t.after(()=>w.stop())
 const panel=(m,...args)=>w.webUi().invoke('bowl',m,args)
 const initial=await panel('status')
 assert.equal(initial.clockStatus.timeStatus,'trusted')
 assert.equal(initial.external.sources[0].enabled,false)
 assert.equal(initial.owner.specs.length,16)
 await panel('owner',{policy:{...initial.owner.policy,locked:['body_drink']}})
 const args={name:'水',amount:{value:1,unit:'sip'},category:'water'}
 const drink=w.tools().find(x=>x.name==='body_drink')
 assert.equal((await drink.handler(args,{})).failed,true)
 await panel('owner',{id:'synthetic-123456',name:'body_drink',args})
 assert.equal((await panel('status')).clockStatus.recent.length,1)
 host.authorizeToolCall=()=>null
 assert.equal((await w.tools()[0].handler({},{})).failed,true)
})
test('DSH: separate binding, no inherited permissions or existing body',async t=>{
 const f=fixture(t),root=f.init('dsh'),ownerId='sample'
 const clock=createLocalClockProvider({ownerId,controlDir:path.join(root,'clock'),packageDir:pkg('dsh')})
 const agent={id:'a',session:{id:'one'}},services={agents:{list:()=>[agent]},tools:{}}
 const a=createDshBodyAdapter({get:k=>services[k]},{ownerId,allowedAgentIds:['a']},{userHome:f.home,serviceFactory:createBodyClockService,timeGate:clock,now:clock.now})
 assert.equal(a.allowed(agent,true),false)
 createBindingStore({file:path.join(root,'binding.json')}).bind('one')
 assert.equal(a.allowed(agent,true),true)
 assert.equal(a.allowed({...agent},true),false)
 assert.equal(a.panel().clockStatus.timeStatus,'trusted')
 assert.equal(a.panel().external.sources[0].enabled,false)
})
test('only actual use generates a ticket, once, identity mandatory',()=>{
 const s={key:'fishbowl',actor:'示例',fishId:'42',auto:true,enabled:true}
 const state=startSync(null,s,null,'2020-01-01T00:00:00Z')
 const row={fish_id:42,who:'示例',receipt_id:12,ts:1600000000,action:'isle:use',reason:'你吃了 1 个麦饼',ok:true,code:'OK',state:'done'}
 const now='2021-01-01T00:00:00Z'
 assert.throws(()=>ingest(state,s,[{...row,fish_id:41}],now))
 const out=[]
 for(let i=0;i<2;i++){ingest(state,s,[row,{...row,receipt_id:11,action:'isle:buy'}],now);issue(state,s,r=>out.push(r))}
 assert.equal(out.length,1);assert.equal(out[0].name,'麦饼')
})
