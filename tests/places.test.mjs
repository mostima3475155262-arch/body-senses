import {createBodyClockService} from '../packages/dsh/four-clocks/service.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
test('main chat places: enabled only, private details excluded, no receipt or clock side effect',async t=>{
 const dataDir=fs.mkdtempSync(path.join(import.meta.dirname,'places-'))
 t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}))
 const panel={}
 const service=createBodyClockService({dataDir,ownerId:'test_owner',now:()=>new Date().toISOString(),timeGate:{assertTrusted:()=>true},authorize:()=>false,externalHost:{panel,revision:()=>3}})
 const before=service.environmentPrompt()
 assert.doesNotMatch(before,/在当前对话里去这些地方时/)
 const sources=[{key:'fishbowl',enabled:true,actor:'私人代号',label:'小岛专属'},{key:'cafe',label:'面包屋',type:'网页',location:'cafe.example',enabled:true},{key:'game',label:'云餐厅',type:'游戏',enabled:false}]
 await service.inbox.configure({sources,expectedRevision:0},panel)
 const file=path.join(dataDir,'four-clocks.json'),saved=fs.readFileSync(file)
 const p=service.environmentPrompt()
 assert.match(p,/面包屋.*cafe.example/)
 assert.doesNotMatch(p,/小岛专属|私人代号|云餐厅/)
 assert.match(p,/本轮.*body_eat.*body_drink/)
 assert.match(p,/付款.*背包.*不算/)
 assert.match(p,/不需要主人代填/)
 assert.match(p,/不用开票或等票/)
 assert.match(p,/不要另记/)
 assert.deepEqual(service.inbox.view().tickets,[])
 assert.deepEqual(fs.readFileSync(file),saved)
 sources[1].enabled=false;sources[2].enabled=true
 await service.inbox.configure({sources,expectedRevision:1},panel)
 assert.match(service.environmentPrompt(),/云餐厅/)
 assert.doesNotMatch(service.environmentPrompt(),/面包屋/)
})
