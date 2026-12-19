import test from 'node:test'
import assert from 'node:assert/strict'
import {createWakeSessionResolver} from '../packages/dsh/wake-session.mjs'

function host({warm=false,recorded='standard',actual=recorded,defaultId='standard'}={}){
  const calls=[],registry=new Map(),sessionId='session-original',agent={id:sessionId,session:{id:sessionId},ctx:{preset:actual}}
  if(warm)registry.set(sessionId,agent)
  const services={agents:{get:id=>registry.get(id),resume(){throw Error('low_level_resume_forbidden')}},
    sessionController:{agents:{async resolveAgent(id){calls.push(id);registry.set(id,agent);return{agent}}}},
    agentPresets:{composedPreset:ctx=>ctx.preset,presetForSession:()=>recorded,defaultId},isPrimaryAgent:a=>a===agent}
  const resolve=createWakeSessionResolver(services)
  return{services,resolve,registry,sessionId,agent,calls}
}
test('cold original session resolves through desktop controller, never bare agents.resume',async()=>{
  const h=host();assert.equal(await h.resolve(h.sessionId),h.agent);assert.deepEqual(h.calls,[h.sessionId])
})
test('warm composed root is verified and reused without another controller restore',async()=>{
  const h=host({warm:true});assert.equal(await h.resolve(h.sessionId),h.agent);assert.deepEqual(h.calls,[])
})
test('recorded nonstandard preset is preserved, rather than replaced with standard',async()=>{
  const h=host({recorded:'minimal',actual:'minimal'});assert.equal(await h.resolve(h.sessionId),h.agent)
})
test('legacy session without recorded preset uses host default, including nonstandard default',async()=>{
  const h=host({recorded:null,actual:'cordis',defaultId:'cordis'});assert.equal(await h.resolve(h.sessionId),h.agent)
})
test('missing or incorrect composition is rejected, even if ids match a registered root',async()=>{
  for(const actual of [null,undefined,'minimal']){
    const h=host({warm:true,recorded:'standard',actual});h.agent.ctx.preset=actual
    await assert.rejects(h.resolve(h.sessionId),/body-wake-preset-unconfirmed/)
  }
})
test('missing host capabilities fail closed at construction',()=>{
  const h=host()
  for(const bad of [{sessionController:null},{agentPresets:null},{isPrimaryAgent:null}])
    assert.throws(()=>createWakeSessionResolver({...h.services,...bad}),/body-wake-session-capability-unavailable/)
})
test('concurrent cold restoration is deduplicated per original session',async()=>{
  const h=host();let release
  h.services.sessionController.agents.resolveAgent=async id=>{
    h.calls.push(id);await new Promise(resolve=>{release=resolve});h.registry.set(id,h.agent);return{agent:h.agent}
  }
  const first=h.resolve(h.sessionId),second=h.resolve(h.sessionId)
  await Promise.resolve();assert.equal(h.calls.length,1);release()
  assert.deepEqual(await Promise.all([first,second]),[h.agent,h.agent]);assert.equal(h.calls.length,1)
})
test('controller errors and substitute session identities cannot publish a valid body target',async()=>{
  const h=host();h.services.sessionController.agents.resolveAgent=async()=>({error:'missing session'})
  await assert.rejects(h.resolve(h.sessionId),/body-wake-session-restore-failed/)
  h.services.sessionController.agents.resolveAgent=async()=>({agent:{...h.agent,id:'substitute'}})
  await assert.rejects(h.resolve(h.sessionId),/body-wake-original-root-unconfirmed/)
})
test('unregistered matching-id agent and child agent cannot pass root verification',async()=>{
  const h=host();h.services.sessionController.agents.resolveAgent=async()=>({agent:h.agent})
  await assert.rejects(h.resolve(h.sessionId),/body-wake-original-root-unconfirmed/)
  h.registry.set(h.sessionId,h.agent);h.services.isPrimaryAgent=()=>false
  const resolver=createWakeSessionResolver(h.services)
  await assert.rejects(resolver(h.sessionId),/body-wake-original-root-unconfirmed/)
})
