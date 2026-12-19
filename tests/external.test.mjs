import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {createDshBodyAdapter} from '../packages/dsh/adapter.mjs'
import {createBodyClockService} from '../packages/dsh/four-clocks/service.mjs'
import {islandReceipt} from '../packages/dsh/four-clocks/bridge.mjs'
const here=path.dirname(fileURLToPath(import.meta.url))
const noon='2026-12-19T04:00:00.000Z',one='2026-12-19T05:00:00.000Z',three='2026-12-19T07:00:00.000Z'
const world={do:'act',spot:'s_1',what:'吃甜点'}
const island='岛上回你的：「在『模拟猫咖』吃甜点：现烤的，还热着。鲸币收到 7 枚。」\n办成了。（这是岛上刚回你的原话。）\n回执 {"ok":true,"code":"OK","who":"小鱼"}'
const paid={ownerId:'fixture',actor:'self',ok:true,phase:'consumed',id:'event1',name:'面',kind:'eat',shop:'模拟食堂',at:noon,facts:{ingredients:'面粉',temperature:'温热'},amount:{unit:'portion',value:1}}
const confirm=ticket=>({action:'confirm',ticket,category:'lunch',unit:'portion',value:1,wholeMeal:true})
function fixture(t){
 const home=fs.mkdtempSync(path.join(here,'test-source-'))
 t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
 const file=path.join(home,'.body-senses/dsh/fixture/data/four-clocks.json')
 const binding=path.join(home,'.body-senses/dsh/fixture/binding.json')
 fs.mkdirSync(path.dirname(binding),{recursive:true})
 const bind=(sessionId,bindingRevision)=>fs.writeFileSync(binding,JSON.stringify({sessionId,bindingRevision,version:1}))
 bind('root',1)
 const root={id:'root',session:{id:'root'}},child={id:'child',session:{id:'other'},parent:root}
 let i=0,at=noon,ok=true
 function start(pin){
  let provider
  const tools={},routes={},events={},services={tools:{register:d=>tools[d.name]=d},agents:{list:()=>[root,child]},
   systemPrompt:{context:entry=>services.prompt=entry.text},connection:{fetch:{register:r=>routes[r.path]=r}}}
  const ctx={get:k=>services[k],on:(name,fn)=>events[name]=fn,effect:fn=>{const dispose=fn();if(typeof dispose==="function")t.after(dispose)}}
  const adapter=createDshBodyAdapter(ctx,{ownerId:'fixture',allowedAgentIds:['root'],
   fishbowlActor:pin,externalSessions:[{ownerId:'fixture',source:'cafe',id:'other'}],
   externalConnectors:[{key:'cafe',tool:'mock_cafe'}]},
   {userHome:home,now:()=>at,timeGate:{assertTrusted:()=>ok},serviceFactory:createBodyClockService,
    receiptProviders:[{key:'fishbowl',subscribe(api){provider=api;return ()=>{}}}]})
  adapter.mountTools();adapter.mountRoutes();adapter.mountContext();adapter.mountExternal()
  const enable=async(sources=['fishbowl','cafe'],rev=0,origin='http://test',actor='小鱼',recall=false)=>{
   const res=await routes['/api/dsh-body-clocks/sources'].fetch(new Request('http://test/api/dsh-body-clocks/sources',{
    method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({expectedRevision:rev,sources:sources.map(key=>({key,label:key,enabled:true,...(key==='fishbowl'&&actor?{actor,recall}:{})}))})}))
   return res.json()
  }
  const call=(sid,name,id,args={})=>events['session/event']({id:sid},{type:'tool/call',data:{name,id,args}})
  const finish=(sid,id,text)=>events['session/event']({id:sid},{type:'tool/result',data:{message:{callId:id,content:[{type:'text',text}]}}})
  const send=async(data=paid,sid='other',id='c'+ ++i)=>{
   await call(sid,'mock_cafe',id)
   return finish(sid,id,JSON.stringify(data))
  }
  const direct=async(id='order',sid='root')=>{
   await call(sid,'fishbowl_isle_act',id,{world})
   return finish(sid,id,island)
  }
  const tool=async(args,name='body_external',agent=root,callId='t'+ ++i)=>JSON.parse((await tools[name].execute(args,{agent,callId})).text)
  return {routes,events,provider,adapter,enable,call,finish,send,direct,tool,view:()=>adapter.panel(),list:()=>adapter.panel().external.tickets,prompt:(scope=root)=>services.prompt({scope})}
 }
 return {...start(),home,start,bind,child,root,file,at:v=>at=v,trust:v=>ok=v}
}
test('enable requires an actor unless the host pins one',async t=>{
 const f=fixture(t)
 assert.equal((await f.enable(['fishbowl'],0,undefined,'')).error,'island_actor_required')
 const pinned=f.start('小鱼')
 assert.equal((await pinned.enable(['fishbowl'],0,undefined,'其他')).error,'island_actor_pinned')
 assert.equal((await pinned.enable(['fishbowl'],0,undefined,'')).ok,true)
 await pinned.direct()
 assert.equal(pinned.list().length,1)
 const changed=f.start('其他')
 assert.equal(changed.list().length,0)
 assert.equal((await changed.tool({action:'taste',ticket:pinned.list()[0].ticket})).ok,false)
})
test('old identity tickets and in-flight results do not follow a changed source',async t=>{
 const f=fixture(t);await f.enable()
 await f.direct();const old=f.list()[0].ticket
 await f.call('root','fishbowl_isle_act','switch',{world})
 await f.enable(['fishbowl'],1,undefined,'另一条鱼')
 await f.finish('root','switch',island.replace('小鱼','另一条鱼'))
 assert.equal(f.list().length,0)
 assert.equal((await f.tool({action:'taste',ticket:old})).ok,false)
 await f.direct('new')
 assert.equal(f.list().length,0)
})
test('default off, no hidden initialization or cross-origin enrollment',async t=>{
 const f=fixture(t)
 await f.direct();await f.send();assert.equal(f.list().length,0)
 assert.equal((await f.enable(['fishbowl'],0,'http://other')).error,'origin_rejected')
 assert.equal(fs.existsSync(f.file),false)
 assert.equal((await f.enable()).ok,true)
 assert.equal((await f.enable()).error,'settings_revision_conflict')
})
test('island receipt pairs call/result and creates only one silent invitation',async t=>{
 const f=fixture(t);await f.enable()
 await f.direct();await f.direct()
 assert.equal(f.list().length,1)
 assert.equal(f.view().clockStatus.recent.length,0)
 assert.equal(f.prompt(f.child),'')
 assert.match(f.prompt(),/1张新吃喝小票/)
 assert.doesNotMatch(f.prompt(),/新吃喝小票/)
 const ticket=f.list()[0].ticket
 const result=await f.tool({action:'taste',ticket})
 assert.equal(result.food.facts.temperature,'还热着')
 assert.equal(f.view().clockStatus.recent.length,0)
 assert.equal((await f.tool({action:'confirm',ticket,category:'snack',value:1,unit:'portion',reflection:'想象边缘有点脆'})).ok,true)
 const clock=f.view().clockStatus
 assert.equal(clock.clocks.find(c=>c.kind==='snack').lastAt,noon)
 assert.equal(clock.mealReminderClock.lastAt,null)
 assert.equal(clock.recent[0].sensory.taste,undefined)
 assert.equal(f.start().list().length,0)
})
for(const [key,w,text] of [
 ['plan',{...world,do:'plan'},island],['buy',{...world,do:'buy'},island],
 ['sellout',world,island.replace('true','false')],['queue',world,island.replace('OK','queued')],
 ['gift',{...world,to:'other'},island],['tea ready',{...world,what:'喝清茶'},island.replace('吃甜点','喝清茶').replace('现烤的，还热着','清茶好了')],
 ['different dish',world,island.replace('甜点','蛋糕')],['no tail',world,island.split('\n')[0]],
 ['rejection',world,island.replace('办成了','没办成')],['only plan',world,island.replace('现烤的','计划吃的')]
])test('reject '+key,()=>assert.equal(islandReceipt(w,text,'a',noon,'小鱼'),undefined))
test('child only contributes approved source, cannot use body tools or mix session ids',async t=>{
 const f=fixture(t);await f.enable()
 await f.direct('o','other');await f.send(paid,'stranger')
 await f.call('other','mock_cafe','x');await f.finish('root','x',JSON.stringify(paid))
 assert.equal(f.list().length,0)
 await f.send();assert.equal(f.list().length,1)
 assert.equal((await f.tool(confirm(f.list()[0].ticket),'body_external',f.child)).error,'not_authorized')
 assert.equal(f.view().clockStatus.recent.length,0)
})
test('owner, subject, success, finality and source checked',async t=>{
 const f=fixture(t);await f.enable()
 for(const p of [{ownerId:'another'},{actor:'friend'},{ok:false},{phase:'queued'},{phase:'bought'},{kind:'use'},{id:''}])await f.send({...paid,...p})
 assert.equal(f.list().length,0)
 await f.send()
 await f.enable(['fishbowl'],1);assert.equal(f.list().length,0)
})
test('late confirmation preserves newer water, whole meal, trusted ordering and next normal write',async t=>{
 const f=fixture(t);await f.enable()
 f.at(one)
 await f.tool({name:'温水',category:'water',amount:{value:100,unit:'ml'}},'body_drink')
 f.at(three);await f.send();await f.send()
 const ticket=f.list()[0].ticket
 assert.equal((await f.tool(confirm(ticket),'body_external',f.root,'accept')).ok,true)
 assert.equal((await f.tool(confirm(ticket),'body_external',f.root,'accept')).duplicate,true)
 assert.equal((await f.tool(confirm(ticket))).ok,false)
 assert.equal((await f.tool({category:'snack',name:'饼干',amount:{value:2,unit:'bite'}},'body_eat')).ok,true)
 const cs=f.start().view().clockStatus
 assert.deepEqual(cs.recent.map(e=>e.at),[three,one,noon])
 assert.equal(cs.clocks.find(c=>c.kind==='meal').lastAt,noon)
 assert.equal(cs.mealReminderClock.lastAt,noon)
 assert.equal(cs.clocks.find(c=>c.kind==='water').lastAt,one)
 assert.equal(cs.clocks.find(c=>c.kind==='meal').elapsedMs,10800000)
})
test('manual intake suppresses later matching receipt and prevents duplicate claim',async t=>{
 const f=fixture(t);await f.enable();await f.send()
 const ticket=f.list()[0].ticket
 await f.tool({category:'lunch',name:'面',amount:paid.amount},'body_eat')
 assert.equal(f.list().length,0);assert.equal((await f.tool(confirm(ticket))).ok,false)
 assert.equal(f.view().clockStatus.recent.length,1)
})
test('unbound or changed binding hides old tickets, invalidates in-flight calls',async t=>{
 const f=fixture(t);await f.enable();await f.send();const ticket=f.list()[0].ticket
 await f.call('root','fishbowl_isle_act','x',{world})
 f.bind(null,2);assert.equal(f.prompt(),'')
 f.bind('root',3);await f.finish('root','x',island)
 assert.equal(f.list().length,0);assert.equal((await f.tool(confirm(ticket))).ok,false)
})
test('later and dismiss never advance time or re-prompt after restart',async t=>{
 const f=fixture(t);await f.enable();await f.send()
 const ticket=f.list()[0].ticket
 await f.tool({action:'later',ticket})
 const after=f.start()
 assert.doesNotMatch(after.prompt(),/新吃喝小票/)
 await after.tool({action:'dismiss',ticket});await after.send()
 assert.equal(after.list().length,0);assert.equal(after.view().clockStatus.recent.length,0)
})
test('no amount invention, no time bypass, no false water or whole meals',async t=>{
 const f=fixture(t);await f.enable()
 await f.send({...paid,at:three});assert.equal(f.list().length,0)
 await f.send({...paid,name:'清茶',kind:'drink'})
 const ticket=f.list()[0].ticket
 for(const patch of [{category:'water',wholeMeal:false},{category:'beverage'},{category:'beverage',wholeMeal:false,value:2},{category:'lunch'}])
  assert.equal((await f.tool({...confirm(ticket),...patch})).ok,false)
 f.trust(false)
 const tea={...confirm(ticket),category:'beverage',wholeMeal:false}
 assert.equal((await f.tool(tea)).ok,false);assert.equal(f.view().clockStatus.recent.length,0)
 f.trust(true);assert.equal((await f.tool(tea)).ok,true)
 assert.equal(f.view().clockStatus.clocks.find(c=>c.kind==='water').lastAt,null)
})

test('island provider accepts finalized evidence only and no unverified reference leaks into real facts',async t=>{
 const f=fixture(t);await f.enable()
 const rev=f.provider.revision(),data={...paid,name:'茶泡饭',facts:{}}
 await f.provider.accept(rev,{...data,phase:'accepted'})
 await f.provider.accept(rev,{...data,phase:'prepared'})
 await f.provider.accept(rev+1,data)
 assert.equal(f.list().length,0)
 await f.provider.accept(rev,data)
 const replay=await f.provider.accept(rev,data)
 assert.equal(replay.duplicate,true)
 const ticket=f.list()[0].ticket
 const taste=await f.tool({action:'taste',ticket})
 assert.match(taste.reference,/常识参考/)
 assert.deepEqual(taste.food.facts,{})
 const result=await f.tool(confirm(ticket))
 assert.deepEqual(Object.keys(result.event.sensory),['source'])
})
test('later full meal stays latest when yesterday is confirmed',async t=>{
 const f=fixture(t);await f.enable();f.at(three)
 await f.tool({category:'lunch',name:'午饭',amount:paid.amount,mealCompleted:true},'body_eat')
 await f.send({...paid,at:'2026-12-18T04:00:00.000Z'})
 assert.equal((await f.tool(confirm(f.list()[0].ticket))).ok,true)
 const v=f.view()
 assert.equal(v.clockStatus.clocks.find(c=>c.kind==='meal').lastAt,three)
 assert.equal(v.clockStatus.mealReminderClock.lastAt,three)
 assert.equal(v.clockStatus.recent.length,2)
 assert.equal(JSON.stringify(v.todaySummary).includes('"面"'),false)
})
test('a different actor cannot claim the observed receipt',()=>{
 const other=island.replace('"who":"小鱼"','"who":"someone"')
 assert.equal(islandReceipt(world,other,'x',noon,'me'),undefined)
})
test('partial main food only advances the intake clock',async t=>{
 const f=fixture(t);await f.enable();await f.send()
 const result=await f.tool({...confirm(f.list()[0].ticket),wholeMeal:false})
 assert.equal(result.ok,true)
 assert.equal(f.view().clockStatus.clocks.find(r=>r.kind==='meal').lastAt,null)
 assert.equal(f.view().clockStatus.mealReminderClock.lastAt,noon)
})
test('panel renders source switches, saves via authenticated route and shows a pending ticket',async t=>{
 const {mountBodyPanel}=await import('../packages/dsh/four-clocks/body-panel.mjs')
 const f=fixture(t)
 class Element{
  children=[];listeners={};textContent=''
  constructor(tag){this.tag=tag}
  append(...els){this.children.push(...els)}
  replaceChildren(...els){this.children=els}
  setAttribute(){}
  addEventListener(name,fn){this.listeners[name]=fn}
  all(){return [this,...this.children.flatMap(e=>e.all())]}
  remove(){}
 }
 const root=new Element('section')
 root.ownerDocument={createElement:tag=>new Element(tag)}
 const ui=mountBodyPanel(root,{read:f.view,saveSources:async (rows,rev)=>{
  assert.equal(rows[0].enabled,true);assert.equal(rev,0);assert.equal(rows[0].actor,'小鱼')
  assert.equal(rows[0].recall,true)
  return f.enable([rows[0].key],rev,undefined,'小鱼',rows[0].recall)
 }})
 await ui.refresh()
 const toggle=root.all().find(x=>x.type==='checkbox')
 assert.equal(toggle.checked,false)
 toggle.checked=true
 const recallToggle=root.all().filter(x=>x.type==='checkbox')[1]
 assert.equal(recallToggle.checked,false);recallToggle.checked=true
 root.all().find(x=>x.maxLength===64).value='小鱼'
 await root.all().find(x=>x.textContent==='保存关联场所').listeners.click()
 await f.direct()
 await ui.refresh()
 assert.ok(root.all().some(x=>x.textContent.includes('模拟猫咖')))
 const town=path.join(f.home,'.dsh/fishbowl-town')
 fs.mkdirSync(town,{recursive:true})
 fs.writeFileSync(path.join(town,'state.json'),JSON.stringify({herName:'小鱼',lastOwnerSid:'root',sessions:{agency:{sid:'isle'}},townSids:['isle']}))
 await f.events['session/event']({id:'isle'},note())
 await ui.refresh()
 assert.ok(root.all().some(x=>x.textContent.includes('测试书铺 · 吃一碗热饭')))
 assert.ok(root.all().some(x=>x.textContent.includes('进食时间未知')))
 ui.destroy()
})

import {parseAgency,extractStops} from '../packages/dsh/four-clocks/island-memories.mjs'
const recallName='body_island_recall'
const segment='「先逛一逛」测试书铺（吃一碗热饭），同桌：小伙伴；茶馆没办成：卖光了；花了 7 鲸币'
function note(id='one',summary=segment){
 const scene=JSON.stringify({'这会儿':'中午','附近的地方':[],上一段:summary,私信:'此处不应保留'})
 return {type:'user/message',data:{role:'user',source:{kind:'fishbowl-town'},id,content:[
  {type:'text',text:'【鱼缸小镇 · 该你自己拿主意了】你在小镇叫「小鱼」\n【你现在的处境】\n【情况】\n'+scene+'\n【其他】'}]}}
}
async function recallFixture(t,opt=true){
 const f=fixture(t)
 const town=path.join(f.home,'.dsh/fishbowl-town')
 fs.mkdirSync(town,{recursive:true})
 const identity=(extra={})=>fs.writeFileSync(path.join(town,'state.json'),JSON.stringify({
  sessions:{agency:{sid:'agency'}},herName:'小鱼',townSids:['agency'],lastOwnerSid:'root',...extra}))
 identity()
 const deliver=(ev=note(),sid='agency')=>f.events['session/event']({id:sid},ev)
 const review=(action,clue,extra={},agent=f.root,callId)=>f.tool({action,clue,...extra},recallName,agent,callId)
 const list=()=>f.view().external.memories
 assert.equal((await f.enable(['fishbowl'],0,undefined,'小鱼',opt)).ok,true)
 return {...f,identity,deliver,review,memories:list}
}
test('opt-in is independent of direct tickets',async t=>{
 const f=await recallFixture(t,false)
 await f.deliver();await f.direct()
 assert.equal(f.memories().length,0);assert.equal(f.list().length,1)
})
test('mixed travel stops produce only safe clues and one invitation',async t=>{
 const f=await recallFixture(t);await f.deliver()
 assert.equal(f.memories().length,1)
 assert.equal(f.memories()[0].actionLabel,'吃一碗热饭')
 assert.equal(f.list().length,0)
 assert.match(f.prompt(),/1条行程/);assert.doesNotMatch(f.prompt(),/条行程/)
 assert.doesNotMatch(fs.readFileSync(f.file,'utf8'),/小伙伴|先逛|私信|茶馆|鲸币|此处不应保留/)
 assert.equal((await f.tool({action:'list'},recallName)).clues[0].occurredAt,null)
})
test('remembered experience never changes clocks, summary, settings or meal progress',async t=>{
 const f=await recallFixture(t)
 await f.tool({category:'water',amount:{value:2,unit:'sip'},name:'温水'},'body_drink')
 const before=f.view()
 await f.deliver()
 const id=f.memories()[0].clue
 assert.equal((await f.review('remember',id,{reflection:'我记得那一口'},f.root,'remember-1')).affectsClocks,false)
 assert.equal((await f.review('remember',id,{reflection:'我记得那一口'},f.root,'remember-1')).duplicate,true)
 const after=f.start().view()
 for(const k of ['clockStatus','todaySummary','settings','reminderPending'])assert.deepEqual(after[k],before[k])
 assert.equal(after.external.memories[0].state,'remembered')
 assert.equal(after.external.memories[0].reflection,'我记得那一口')
 assert.equal((await f.review('deny',id)).ok,false)
})
test('receipt and clue identifiers are not interchangeable',async t=>{
 const f=await recallFixture(t);await f.deliver();await f.direct()
 const id=f.memories()[0].clue
 assert.equal((await f.tool(confirm(id))).ok,false)
 assert.equal((await f.review('remember',f.list()[0].ticket)).ok,false)
 assert.equal((await f.review('remember',id,{at:noon})).ok,false)
 assert.equal((await f.review('remember',id,{wholeMeal:true})).ok,false)
 assert.equal(f.view().clockStatus.recent.length,0)
})
test('uncertain is quiet after restart; denied is hidden and not replayed',async t=>{
 const f=await recallFixture(t);await f.deliver()
 const id=f.memories()[0].clue
 assert.equal((await f.review('unsure',id)).state,'uncertain')
 assert.doesNotMatch(f.start().prompt(),/条行程/)
 await f.review('deny',id);await f.deliver()
 assert.equal(f.memories().length,0)
})
test('repeat 9.5 hours later suppressed; new episode on next day kept',async t=>{
 const f=await recallFixture(t)
 await f.deliver();f.at('2026-12-19T13:30:00.000Z')
 await f.deliver(note('two'));assert.equal(f.memories().length,1)
 f.at('2026-12-20T05:00:00.000Z')
 await f.deliver(note('three'));assert.equal(f.memories().length,2)
})
test('different itineraries with identical meals are not the same receipt',async t=>{
 const f=await recallFixture(t)
 await f.deliver()
 await f.deliver(note('two','「晚些去」测试书铺（吃一碗热饭）；家'))
 assert.equal(f.memories().length,2)
 assert.equal(f.view().clockStatus.recent.length,0)
})
test('taken over agency session cannot send',async t=>{
 const f=await recallFixture(t)
 f.identity({ownerTaken:['agency']});await f.deliver()
 assert.equal(f.memories().length,0)
})
test('ordinary user, spoofed identity and unrelated session do not enqueue',async t=>{
 const f=await recallFixture(t)
 const x=note();x.data.source.kind='chat';await f.deliver(x)
 await f.deliver(note(),'other');await f.deliver(note(),'root')
 for(const patch of [{herName:'其他鱼'},{townSids:[]},{notTown:['agency']},{lastOwnerSid:'former'},{sessions:{}}]){
  f.identity(patch);await f.deliver()
 }
 assert.equal(f.memories().length,0)
})
test('review rejects child, wrong binding, untrusted time and revoked identity',async t=>{
 const f=await recallFixture(t)
 f.trust(false);await f.deliver();assert.equal(f.memories().length,0)
 f.trust(true);await f.deliver()
 const id=f.memories()[0].clue
 assert.equal((await f.review('remember',id,{},f.child)).ok,false)
 f.trust(false);assert.equal((await f.review('remember',id)).ok,false)
 f.trust(true);f.bind('root',2);assert.equal(f.memories().length,0)
 assert.equal((await f.review('remember',id)).ok,false)
})
test('same shop and food on a direct ticket suppresses memory prompt',async t=>{
 const f=await recallFixture(t)
 await f.direct();await f.deliver(note('other','「出门」模拟猫咖（吃甜点）'))
 assert.equal(f.list().length,1);assert.equal(f.memories().length,0)
})
for(const [kind,text] of Object.entries({
 'intent':'「想吃面」回家','menu':'「去逛逛」茶馆（清茶）','order':'「散步」茶馆（点一杯喝的）',
 'waiting':'「散步」饭店（吃面），还没到','failed':'「散步」饭店（吃面）没办成：卖光了',
 'friend':'「去看看」茶馆（给朋友喝茶）','unstructured':'刚刚吃了一碗面','gift':'「去看看」茶馆（喝茶），送给朋友',
 'other':'「散步」茶馆，同桌：小店（喝茶）','bad':'「出门」<img>（吃面）'
}))test('skip '+kind,()=>assert.deepEqual(extractStops(text),[]))
test('actor and source required, multiple stops stay independent',()=>{
 const x=note('1','「去玩」店甲（吃面）；店乙（喝茶）')
 assert.equal(parseAgency(x,'小鱼').stops.length,2)
 assert.equal(parseAgency(x,'别人'),undefined)
 x.data.source=null;assert.equal(parseAgency(x,'小鱼'),undefined)
})
const post=(f,data,path='owner',origin='http://test')=>f.routes['/api/dsh-body-clocks/'+path].fetch(new Request('http://test/api/dsh-body-clocks/'+path,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(data)})).then(r=>r.json())
const change=(f,a)=>post(f,{policy:{...f.view().owner.policy,...a}})
const own=(f,name,args,id='owner-test-call-1')=>post(f,{name,args,id})
const water={category:'water',amount:{unit:'ml',value:100},name:'白水'}
test('owner can still record and replay when all fish writes are locked',async t=>{
 const f=fixture(t),{writable,specs}=f.view().owner
 assert.equal(specs.length,16)
 assert.equal((await change(f,{locked:writable})).ok,true)
 for(const n of writable)assert.equal((await f.tool({owner:true},n)).error,'owner_locked',n)
 assert.equal((await own(f,'body_drink',water)).ok,true)
 assert.equal((await own(f,'body_drink',water)).result.duplicate,true)
 assert.equal((await f.start().tool(water,'body_drink')).error,'owner_locked')
 assert.ok((await f.tool({},'body_status')).clocks)
 assert.equal((await change(f,{locked:[]})).ok,true)
 assert.equal((await f.tool(water,'body_drink')).error,undefined)
})
test('owner policy resists stale, cross-origin and alternate environment writes',async t=>{
 const f=fixture(t)
 assert.equal((await post(f,{policy:{}},'owner','http://elsewhere')).error,'origin_rejected')
 await assert.rejects(f.adapter.service.configureOwner({},{}),/not_authorized/)
 await change(f,{locked:['body_environment_update']})
 assert.equal((await change(f,{revision:0})).error,'settings_revision_conflict')
 assert.equal((await f.tool({expectedRevision:0,patch:{environment:'X'}},'body_settings_update')).error,'owner_locked')
 assert.equal((await own(f,'body_environment_update',{expectedRevision:0,environment:'X'})).ok,true)
 assert.equal((await change(f,{delay:{meal:-1,water:12}})).ok,false)
})
test('owner claims tickets while fish may only list',async t=>{
 const f=fixture(t);await f.enable();await f.send()
 const ticket=f.list()[0].ticket
 await change(f,{locked:['body_external']})
 assert.equal((await f.tool({action:'list'})).tickets.length,1)
 assert.equal((await f.tool(confirm(ticket))).error,'owner_locked')
 assert.equal((await own(f,'body_external',confirm(ticket))).result.ok,true)
 assert.equal(f.list().length,0)
})
test('owner copy and default delay reach real scheduled notice and snooze',async t=>{
 const f=fixture(t)
 await change(f,{texts:{lunch:'中午啦'},delay:{meal:33,water:15}})
 const pending=await f.adapter.service.planReminders()
 assert.equal(pending.text,'中午啦')
 const r=await f.tool({kind:'meal'},'body_reminder_snooze')
 assert.equal(Date.parse(r.snooze.until)-Date.parse(noon),33*60000)
})
test('pause before delivery, cancel, suppress queued messages and guard time',async t=>{
 const f=fixture(t),s=f.adapter.service
 await change(f,{kind:'meal',minutes:120})
 assert.equal(await s.planReminders(),null)
 await change(f,{kind:'meal',minutes:0})
 const m=await s.planReminders()
 assert.equal(s.canDeliver(m.eventKey),true)
 await change(f,{kind:'meal',minutes:120})
 assert.equal(s.canDeliver(m.eventKey),false)
 f.trust(false)
 assert.equal((await change(f,{kind:'water',minutes:120})).ok,false)
})
test('independent meal pause keeps water overdue and renders elapsed time',async t=>{
 const f=fixture(t)
 await own(f,'body_drink',water)
 f.at('2026-12-19T10:00:00.000Z')
 await change(f,{texts:{'water-overdue':'喝水 {时长}'}})
 await change(f,{kind:'meal',minutes:120})
 const m=await f.adapter.service.planReminders()
 assert.match(m.text,/^喝水 6小时/)
 assert.equal(m.batch.notices.length,1)
})
test('manual places persist without generating receipts',async t=>{
 const f=fixture(t)
 const sources=['游戏','网页','DSH 插件','自定义生活环境'].map((type,i)=>({key:'place'+i,label:'食堂'+i,type,location:'世界'+i,enabled:true}))
 assert.equal((await post(f,{sources,expectedRevision:0},'sources')).ok,true)
 assert.deepEqual(f.start().view().external.sources,sources)
 assert.match(f.prompt(),/世界3/)
 assert.equal(f.list().length,0)
})


test('owner page renders tools, edits defaults, locks writes, adds a game and allows owner intake',async t=>{
 const {mountBodyPanel}=await import('../packages/dsh/four-clocks/body-panel.mjs')
 const f=fixture(t)
 class Element{
  children=[];listeners={};textContent=''
  constructor(tag){this.tag=tag;this.style={};this.value=''}
  insertBefore(node,ref){this.children.splice(this.children.indexOf(ref),0,node)}
  append(...els){this.children.push(...els)}
  replaceChildren(...els){this.children=els}
  setAttribute(){}
  addEventListener(name,fn){this.listeners[name]=fn}
  all(){return [this,...this.children.flatMap(e=>e.all())]}
  remove(){}
 }
 const root=new Element('section')
 root.ownerDocument={createElement:tag=>new Element(tag)}

 const ui=mountBodyPanel(root,{read:f.view,owner:d=>post(f,d),saveSources:(sources,expectedRevision)=>post(f,{sources,expectedRevision},'sources')})
 await ui.refresh()
 const find=text=>root.all().find(x=>x.textContent===text)
 const click=text=>find(text).listeners.click()
 const field=text=>find(text).children[0]
 field('早餐').value='早呀'
 await click('全部禁止')
 await click('保存主人设置')
 assert.equal(f.view().owner.policy.locked.length,12)
 assert.equal(f.view().owner.policy.texts.breakfast,'早呀')
 await click('添加游戏')
 const names=root.all().filter(x=>x.textContent==='场所名称')
 names.at(-1).children[0].value='模拟小镇'
 await click('保存关联场所')
 assert.equal(f.view().external.sources.at(-1).type,'游戏')
 const picker=root.all().find(x=>x.tag==='select'&&x.children.length===16)
 picker.value='body_drink';picker.listeners.change()
 field('名称 *').value='白水';field('分类 *').value='water'
 field('数值 *').value='200';field('单位 *').value='ml'
 await click('执行所选操作')
 assert.ok(f.view().clockStatus.clocks.some(c=>c.lastName==='白水'))
 ui.destroy()
})

