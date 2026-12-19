import test from 'node:test'
import assert from 'node:assert/strict'
import {FourClocks} from '../packages/dsh/four-clocks/four-clocks.mjs'
import {reminderClockRow} from '../packages/dsh/four-clocks/reminder-clock.mjs'
import {buildTodaySummary} from '../packages/dsh/four-clocks/today-summary.mjs'
import {defaultLivingSettings} from '../packages/dsh/four-clocks/living-settings.mjs'
import {eatingReminderText} from '../packages/dsh/four-clocks/eating-reminder.mjs'
import {planRepeatingBodyReminders,receiptsForConfirmedDelivery} from '../packages/dsh/four-clocks/repeat-reminder.mjs'
const ownerId='domain_fixture',timeGate={assertTrusted(){return true}},settings=defaultLivingSettings(ownerId)
const core=()=>new FourClocks({ownerId,timeGate})
const eat=(b,id,at,category='lunch',amount={value:1,unit:'bite'})=>b.record({id,at,category,name:id,amount})
function whole(b,id,at,completedAt=at){b.startMeal({id,at,category:'breakfast',name:id});b.record({id:id+'bite',at,category:'breakfast',name:'一口',amount:{value:1,unit:'bite'},mealId:id});b.finishMeal({id,at:completedAt,wholeMeal:true})}
const plan=(b,at,extra={})=>planRepeatingBodyReminders({settings,clockStatus:b.status(at),at,timeGate,events:b.snapshot().events,completedMeals:b.snapshot().meals,...extra})
test('partial main intake changes reminder anchor but never the whole-meal clock',()=>{
 const b=core();whole(b,'whole','2026-12-13T00:00:00Z');eat(b,'partial','2026-12-13T09:00:00Z')
 const s=b.status('2026-12-13T10:00:00Z')
 assert.equal(s.clocks.find(c=>c.kind==='meal').lastAt,'2026-12-13T00:00:00Z')
 assert.equal(s.mealReminderClock.lastAt,'2026-12-13T09:00:00Z');assert.equal(s.mealReminderClock.elapsedMs,3600000)
 assert.equal(s.mealReminderClock.completionStatus,'partial-or-unconfirmed')
})
test('snacks do not reset actual main intake; beverage and water remain independent',()=>{
 const b=core();eat(b,'main','2026-12-13T00:00:00Z');eat(b,'snack','2026-12-13T03:00:00Z','snack');eat(b,'bev','2026-12-13T04:00:00Z','beverage');eat(b,'water','2026-12-13T05:00:00Z','water')
 const s=b.status('2026-12-13T06:00:00Z');assert.equal(reminderClockRow(s,'meal').lastEventId,'main');assert.equal(reminderClockRow(s,'water').lastEventId,'water')
})
test('delayed explicit completion affects main clock without inventing a later actual bite',()=>{
 const b=core();whole(b,'m','2026-12-13T00:00:00Z','2026-12-13T00:30:00Z');const s=b.status('2026-12-13T01:00:00Z')
 assert.equal(s.clocks[0].lastAt,'2026-12-13T00:30:00Z');assert.equal(s.mealReminderClock.lastAt,'2026-12-13T00:00:00Z');assert.equal(s.mealReminderClock.completionStatus,'whole-meal')
})
test('recent partial main intake prevents eight-hour warning despite a much older whole meal',()=>{
 const b=core();whole(b,'old','2026-12-13T00:00:00Z');eat(b,'new','2026-12-13T09:00:00Z')
 assert.equal(eatingReminderText({settings,clockStatus:b.status('2026-12-13T10:01:00Z')}),null)
 const due=eatingReminderText({settings,clockStatus:b.status('2026-12-13T10:01:00Z'),mealKind:'dinner'})
 assert.equal(due.mode,'meal');assert.equal(due.text,'要不要吃晚饭？')
})
test('over eight hours since actual partial intake warns honestly without calling it a whole meal',()=>{
 const b=core();eat(b,'partial','2026-12-13T00:00:00Z');const n=eatingReminderText({settings,clockStatus:b.status('2026-12-13T08:01:00Z')})
 assert.equal(n.mode,'overdue');assert.match(n.text,/8小时1分钟没再吃饭/);assert.match(n.text,/未确认吃完一顿/);assert.doesNotMatch(n.text,/上次吃完一顿已/)
})
test('a new actual partial intake invalidates old reminder receipt anchor and old repetition',()=>{
 const b=core();eat(b,'first','2026-12-13T00:00:00Z');const batch=plan(b,'2026-12-13T08:01:00Z')
 assert.equal(batch.notices[0].clockAnchor.eventId,'first')
 const receipts=receiptsForConfirmedDelivery({batch,clockStatus:b.status('2026-12-13T08:01:00Z'),deliveredAt:'2026-12-13T08:01:00Z'})
 eat(b,'later','2026-12-13T08:02:00Z');assert.equal(plan(b,'2026-12-13T08:20:00Z',{receipts}),null)
 assert.deepEqual(receiptsForConfirmedDelivery({batch,clockStatus:b.status('2026-12-13T08:20:00Z'),deliveredAt:'2026-12-13T08:20:00Z'}),[])
})
test('skipping one dinner still leaves independent actual-intake overdue enabled',()=>{
 const b=core();eat(b,'lunch','2026-12-13T03:00:00Z')
 const decision={id:ownerId+':2026-12-13:dinner',ownerId,day:'2026-12-13',mealKind:'dinner',decision:'skip',recordedAt:'2026-12-13T10:00:00Z'}
 assert.equal(plan(b,'2026-12-13T10:00:00Z',{mealDecisions:[decision]}),null)
 assert.equal(plan(b,'2026-12-13T11:01:00Z',{mealDecisions:[decision]}).notices[0].mode,'overdue')
})
test('processing meal only suppresses meal notices and never water',()=>{
 const b=core();eat(b,'water','2026-12-13T00:00:00Z','water');b.startMeal({id:'m',at:'2026-12-13T09:59:00Z',category:'dinner',name:'饭'});b.record({id:'bite',at:'2026-12-13T10:00:00Z',category:'dinner',name:'饭',amount:{value:1,unit:'bite'},mealId:'m'})
 const p=plan(b,'2026-12-13T10:00:00Z');assert.deepEqual(p.notices.map(n=>n.mode),['water-overdue'])
})
test('summary includes all today events beyond recent twenty and never writes or changes input',()=>{
 const b=core();for(let i=0;i<25;i++)eat(b,'event'+i,`2026-12-13T01:${String(i).padStart(2,'0')}:00Z`,i%2?'snack':'lunch')
 const before=b.snapshot(),s=buildTodaySummary({events:before.events,settings,at:'2026-12-13T03:00:00Z',timeGate})
 assert.equal(b.status('2026-12-13T03:00:00Z').recent.length,20);assert.equal(s.totalRecords,25);assert.equal(s.groups.find(g=>g.kind==='meal').recordCount,13);assert.deepEqual(b.snapshot(),before)
})
test('summary uses configured timezone, including opposite sides of Beijing midnight',()=>{
 const b=core();eat(b,'yesterday','2026-12-12T15:59:59Z');eat(b,'today','2026-12-12T16:00:00Z')
 const at='2026-12-13T01:00:00Z',cn=buildTodaySummary({events:b.snapshot().events,settings,at,timeGate})
 assert.equal(cn.day,'2026-12-13');assert.equal(cn.totalRecords,1);assert.equal(cn.groups[0].items[0].id,'today')
 const utc=buildTodaySummary({events:b.snapshot().events,settings:{...settings,zone:'UTC'},at,timeGate});assert.equal(utc.totalRecords,0)
})
test('summary units are totaled separately; record count never claims complete meals',()=>{
 const b=core();eat(b,'one','2026-12-13T01:00:00Z','lunch',{value:2,unit:'bite'});eat(b,'two','2026-12-13T01:01:00Z','extra_meal',{value:50,unit:'g'})
 const g=buildTodaySummary({events:b.snapshot().events,settings,at:'2026-12-13T02:00:00Z',timeGate}).groups[0]
 assert.equal(g.recordCount,2);assert.deepEqual(g.amounts,[{unit:'bite',value:2},{unit:'g',value:50}]);assert.equal(b.status('2026-12-13T02:00:00Z').clocks[0].lastAt,null)
})
test('unknown time hides both reminder elapsed and today selection without changing stored facts',()=>{
 let trusted=true;const b=new FourClocks({ownerId,timeGate:{assertTrusted(){if(!trusted)throw Error('unknown')}}});eat(b,'e','2026-12-13T01:00:00Z');trusted=false
 const s=b.status('2026-12-13T02:00:00Z');assert.equal(s.mealReminderClock.status,'time-unconfirmed');assert.equal(s.mealReminderClock.elapsedMs,null)
 const summary=buildTodaySummary({events:b.snapshot().events,settings,at:'2026-12-13T02:00:00Z',timeGate:{assertTrusted(){throw Error('unknown')}}})
 assert.equal(summary.day,null);assert.equal(summary.totalRecords,null);assert.deepEqual(summary.groups,[])
})
test('more than twenty same-name bites aggregate in one food row while raw items and exact names remain',()=>{
 const b=core();for(let i=0;i<25;i++)b.record({id:'rice'+i,at:`2026-12-13T01:${String(i).padStart(2,'0')}:00Z`,category:'lunch',name:'米饭',amount:{value:1,unit:'bite'}})
 b.record({id:'rice-grams',at:'2026-12-13T01:25:00Z',category:'dinner',name:'米饭',amount:{value:25,unit:'g'}})
 b.record({id:'rice-other',at:'2026-12-13T01:26:00Z',category:'lunch',name:'白米饭',amount:{value:1,unit:'portion'}})
 b.record({id:'rice-snack',at:'2026-12-13T01:27:00Z',category:'snack',name:'米饭',amount:{value:1,unit:'bite'}})
 const before=b.snapshot(),result=buildTodaySummary({events:before.events,settings,at:'2026-12-13T02:00:00Z',timeGate}),group=result.groups[0]
 assert.equal(result.totalRecords,28);assert.equal(group.items.length,27);assert.equal(group.foods.length,2)
 assert.deepEqual(group.foods[0],{name:'米饭',recordCount:26,firstAt:'2026-12-13T01:00:00Z',lastAt:'2026-12-13T01:25:00Z',amounts:[{unit:'bite',value:25},{unit:'g',value:25}]})
 assert.equal(result.groups[1].foods[0].recordCount,1);assert.equal(group.foods[1].name,'白米饭');assert.deepEqual(b.snapshot(),before)
})
