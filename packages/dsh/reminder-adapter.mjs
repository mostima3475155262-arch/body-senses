// DSH lifecycle adapted from accepted candidate.4 body-wake.mjs.
// Threshold calculations belong exclusively to four-clocks/service.mjs.
import {readFileSync,writeFileSync,mkdirSync,renameSync,openSync,closeSync,fsyncSync} from 'node:fs'
import {dirname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {readBinding,UNTRUSTED} from './binding-store.mjs'

const phases=['prepared','dispatching','queued','delivery-unknown','filter-required']
export function createDshReminderAdapter({ownerId,stateFile,bindingFile,service,agents,sessions,resolveSessionAgent,createUserMessage,freezeMessage,onError=()=>{},now=()=>new Date().toISOString()}) {
  if(typeof resolveSessionAgent!=='function')throw Error('body-wake-session-resolver-required')
  let state={format:1,ownerId,pending:null},tail=Promise.resolve(),disposed=false
  try{state=JSON.parse(readFileSync(stateFile,'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
  if(state.format!==1||state.ownerId!==ownerId||state.pending&&(!phases.includes(state.pending.phase)||
    typeof state.pending.eventKey!=='string'||typeof state.pending.sessionId!=='string'||!Number.isSafeInteger(state.pending.bindingRevision)||
    typeof state.pending.message?.id!=='string'||state.pending.message?.source?.kind!=='schedule'))throw Error('invalid_dsh_reminder_state')
  if(typeof createUserMessage!=='function'||typeof freezeMessage!=='function')throw Error('host_message_factory_required')
  const enqueue=work=>{const p=tail.then(work);tail=p.catch(error=>onError(error));return p}
  const save=pending=>{
    mkdirSync(dirname(stateFile),{recursive:true})
    const temp=stateFile+'.'+randomUUID()+'.tmp',output=JSON.stringify({format:1,ownerId,pending})+'\n'
    const fd=openSync(temp,'wx',0o600)
    try{writeFileSync(fd,output);fsyncSync(fd)}finally{closeSync(fd)}
    renameSync(temp,stateFile)
    state={format:1,ownerId,pending}
  }
  const original=(agent,id)=>Boolean(agent&&agent.id===id&&agent.session?.id===id&&(typeof agents.list === "function" ? agents.list() : agents.roots()).includes(agent)&&!agent.parent&&!agent.parentId&&!agent.parentAgentId)
  async function resolve(id){
    if(disposed)return null
    const agent=await resolveSessionAgent(id)
    if(disposed)return null
    return original(agent,id)?agent:null
  }
  function bindingMatches(p){
    const b=readBinding(bindingFile)
    return b!==UNTRUSTED&&b.sessionId===p.sessionId&&b.bindingRevision===p.bindingRevision
  }
  function surfaces(agent){
    const a=agent?.inbox?.nextTurn,b=agent?.inbox?.nextStep
    if(!Array.isArray(a)||!Array.isArray(b)||typeof agent?.session?.deriveMessages!=='function')throw Error('host_delivery_state_unavailable')
    const history=agent.session.deriveMessages()
    if(!Array.isArray(history))throw Error('host_history_unavailable')
    return {queue:[...a,...b],history}
  }
  const has=(list,id)=>list.some(m=>m?.id===id)
  async function finish(p,consumed){
    if(consumed)await service.confirmDelivery(p.eventKey,now())
    else await service.discardDelivery(p.eventKey)
    if(state.pending?.message.id===p.message.id)save(null)
  }
  const valid=p=>bindingMatches(p)&&service.getPendingReminder()?.eventKey===p.eventKey&&service.canDeliver(p.eventKey)===true
  async function dispatch(p,agent){
    // No await between the final binding/time/intake checks and steer().
    if(disposed||!original(agent,p.sessionId)||!valid(p))return false
    save({...p,phase:'dispatching'})
    agent.steer(freezeMessage(p.message))
    await sessions.flush(agent.session)
    // All consumed/discarded callbacks share this serializer, preventing the old
    // consumed-before-save(queued) overwrite race.
    if(state.pending?.message.id===p.message.id)save({...p,phase:'queued'})
    return true
  }
  async function reconcile(){
    const p=state.pending
    if(!p)return false
    const agent=await resolve(p.sessionId)
    if(!agent)return true // Never create a replacement session.
    const s=surfaces(agent),inHistory=has(s.history,p.message.id),inQueue=has(s.queue,p.message.id)
    if(inHistory){
      if(inQueue&&agent.inbox.remove(p.message.id)!==true){save({...p,phase:'filter-required'});return true}
      await finish(p,true);return false
    }
    if(inQueue){
      if(valid(p)&&p.phase!=='filter-required'){if(p.phase!=='queued')save({...p,phase:'queued'});return true}
      if(agent.inbox.remove(p.message.id)===true){await finish(p,false);return false}
      save({...p,phase:'filter-required'});return true
    }
    if(p.phase==='prepared'){
      if(!valid(p)){await finish(p,false);return false}
      if(!service.getPendingReminder()?.hostMessageId)await service.bindDelivery(p.eventKey,p.message.id)
      await dispatch(p,agent);return true
    }
    // Accepted candidate.4 recovery: only an original root observably idle,
    // with both durable surfaces successfully inspected, proves a rejected batch.
    if(agent.status==='idle'){await finish(p,false);return false}
    if(p.phase!=='delivery-unknown'&&p.phase!=='filter-required')save({...p,phase:'delivery-unknown'})
    return true
  }
  async function check(){
    if(disposed)return
    if(await reconcile())return
    const binding=readBinding(bindingFile)
    if(binding===UNTRUSTED||!binding.sessionId)return
    const agent=await resolve(binding.sessionId)
    if(!agent)return
    const pending=await service.planReminders()
    if(disposed)return
    if(!pending)return
    if(pending.hostMessageId)throw Error('host_outbox_missing_reconcile_required')
    if(!service.canDeliver(pending.eventKey))return
    const message=createUserMessage({content:[{type:'text',text:pending.text}],source:{kind:'schedule'}})
    if(typeof message?.id!=='string'||message.source?.kind!=='schedule')throw Error('invalid_host_message')
    const p={eventKey:pending.eventKey,sessionId:binding.sessionId,bindingRevision:binding.bindingRevision,message,phase:'prepared'}
    save(p) // Persist the real DSH message before any enqueue attempt.
    await service.bindDelivery(p.eventKey,message.id)
    await dispatch(p,agent)
  }
  return {
    dispose(){disposed=true},
    check:()=>enqueue(check),
    inspect:()=>structuredClone(state),
    consumed:(sessionId,messageId)=>enqueue(async()=>{
      if(disposed)return false
      const p=state.pending
      if(!p||p.sessionId!==sessionId||p.message.id!==messageId)return false
      // Called only by the host's durable user/message event; queue acceptance is not consumption.
      await finish(p,true);return true
    }),
    discarded:(sessionId,messageId)=>enqueue(async()=>{
      if(disposed)return false
      const p=state.pending
      if(!p||p.sessionId!==sessionId||p.message.id!==messageId)return false
      const agent=await resolve(sessionId)
      if(!agent)return false
      const s=surfaces(agent)
      await finish(p,has(s.history,messageId));return true
    }),
    preStep:(payload,nextStep)=>enqueue(async()=>{
      if(disposed)return nextStep()
      const p=state.pending
      if(!p||!original(payload?.agent,p.sessionId)||!Array.isArray(payload.messages)||!has(payload.messages,p.message.id))return nextStep()
      const seen=has(surfaces(payload.agent).history,p.message.id)
      if(!seen&&p.phase!=='filter-required'&&valid(p))return nextStep()
      // Filter only this adapter's exact MessageId; preserve all normal/other-plugin messages.
      const remaining=payload.messages.filter(m=>m?.id!==p.message.id)
      await finish(p,seen)
      return remaining.length?{kind:'enter',messages:remaining}:{kind:'reject'}
    }),
  }
}
