import test from 'node:test'
import assert from 'node:assert/strict'
for(const dir of ['../packages/dsh/four-clocks','../packages/coopanion/src/four-clocks']){
 const {ingest,issue,startSync}=await import(dir+'/island-sync.mjs')
 const {receive,available}=await import(dir+'/external.mjs')
 const s={key:'fishbowl',label:'test',fishId:'7',actor:'test',enabled:true,auto:true}
 const row={action:'agency:none',reason:'你吃了 1 份饭菜',receipt_id:1,ts:1700000000,ok:true,code:'OK',state:'done',who:'test',fish_id:7}
 const at=new Date(row.ts*1000+3600000).toISOString()
 const init=()=>startSync(null,s,null,new Date(row.ts*1000-5000).toISOString())
 test(dir+' agency and manual dinner',()=>{
  const sync=init(),store={ownerId:'test',external:{sources:[s],tickets:[],sync},body:{events:[]}}
  for(let i=0;i<2;i++){
   ingest(sync,s,[row],at)
   issue(sync,s,r=>{store.external=receive(store,r,at,1).external})
  }
  assert.equal(available(store,1).length,1)
  store.body.events.push({id:'manual',mealId:'d',at,name:'饭菜（热饭热菜）'})
  assert.equal(available(store,1).length,0)
  assert.equal(store.external.tickets.length,1)
 })
 test(dir+' units and uncertain use',()=>{
  const sync=init(),a=[]
  const rows=['你用掉了 1 碗茶泡饭（茶寮发的）','你用掉了 1 个工具','你喝了 2 杯茶','你吃了 1 块饼','准备吃饭'].map((reason,i)=>({...row,reason,action:'isle:use',receipt_id:i+1}))
  ingest(sync,s,rows,at)
  sync.waiting.shift()
  sync.unparsed.push({id:1,at:new Date(row.ts*1000).toISOString(),reason:rows[0].reason})
  ingest(sync,s,rows,at);issue(sync,s,r=>a.push(r))
  assert.deepEqual(a.map(x=>x.name),['茶','饼','茶泡饭'])
  assert.match(a[2].evidence,/用掉了/)
  assert.equal(a[0].amount.value,2)
  ingest(sync,s,rows,at);assert.equal(sync.waiting.length,0)
 })
 test(dir+' no purchase, failed, wrong account or plan',()=>{
  const sync=init()
  for(const extra of [{action:'isle:buy'},{ok:false},{reason:'计划：你吃了 1 份饭菜'},{state:'pending'}])ingest(sync,s,[{...row,...extra}],at)
  assert.throws(()=>ingest(sync,s,[{...row,fish_id:8}],at))
  assert.equal(sync.waiting.length,0)
 })
}
