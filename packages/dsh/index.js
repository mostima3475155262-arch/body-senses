import { createBodyClockService } from './four-clocks/service.mjs'
import { createDshBodyAdapter } from './adapter.mjs'
import { createDshReminderAdapter } from './reminder-adapter.mjs'
import { createUserMessage,freezeMessage } from '@deepseek-ai/dsh-llm'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLocalClockProvider } from './clock/local-clock.mjs'
import {apply as mountBinding} from './binding.mjs'
import {assertProfile} from './setup.mjs'
import { createWakeSessionResolver } from './wake-session.mjs'

export const name='dsh-body-live'
export const inject=['tools','systemPrompt']
export function apply(ctx,config={}) {
  const root=assertProfile(config.ownerId)
  ctx.inject(['connection','agents','sessions'],runtime=>{
    // The installer, under separate explicit user authorization, creates clock
    // control. A missing/mismatched/uncertain control never bootstraps itself.
    mountBinding(runtime,config)
    let wake=null
    const onError=error=>runtime.logger?.warn?.(`body-clocks: ${String(error.message??error)}`)
    const clock=createLocalClockProvider({ownerId:config.ownerId,
      controlDir:join(root,'clock'),packageDir:fileURLToPath(new URL('.',import.meta.url))})
    const adapter=createDshBodyAdapter(runtime,config,{serviceFactory:createBodyClockService,timeGate:clock,now:()=>clock.now(),reminderStatus:()=>wake?'integrated':'unavailable'})
    adapter.mountTools();adapter.mountRoutes();adapter.mountContext();adapter.mountExternal()
    if(config.backgroundNotices?.enabled===true){
      // Reminder-only dependencies must not hold back basic body tools or panel.
      runtime.inject(['sessionController','agentPresets'],wakeRuntime=>{
        try{
          const agents=wakeRuntime.get('agents')
          const resolveSessionAgent=createWakeSessionResolver({agents,
            sessionController:wakeRuntime.get('sessionController'),agentPresets:wakeRuntime.get('agentPresets'),
            isPrimaryAgent:agent=>(typeof agents.list === 'function' ? agents.list() : agents.roots()).includes(agent)})
          const instance=createDshReminderAdapter({ownerId:config.ownerId,
            stateFile:join(root,'data','dsh-delivery.json'),
            bindingFile:join(root,'binding.json'),
            service:adapter.service,agents,sessions:wakeRuntime.get('sessions'),resolveSessionAgent,
            createUserMessage,freezeMessage,onError,now:()=>clock.now()})
          wake=instance
          wakeRuntime.on('session/event',(session,event)=>{
            if(event?.type!=='user/message')return
            const id=event.data?.id??event.data?.message?.id
            if(typeof id==='string')void instance.consumed(session?.id,id).catch(onError)
          })
          wakeRuntime.on('agent/inbox/discarded',({agent,message})=>{
            if(typeof message?.id==='string')void instance.discarded(agent?.id,message.id).catch(onError)
          })
          wakeRuntime.on('agent/pre-step',(payload,nextStep)=>instance.preStep(payload,nextStep))
          wakeRuntime.effect(()=>{
            const timer=setInterval(()=>{void instance.check().catch(onError)},30000)
            timer.unref?.();void instance.check().catch(onError)
            return ()=>{clearInterval(timer);instance.dispose();if(wake===instance)wake=null}
          })
        }catch(error){onError(error)}
      })
    }
  })
}
