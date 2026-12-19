import { describeTools, type WorldDefinition } from 'cortico/world.ts'
import { BodyWorld, bodyToolSpecs, type BodyConfig } from './world.ts'
export const BODY: WorldDefinition<BodyConfig> = {
  id: 'body', label: '身体',
  defaults: () => ({ enabled: false, ownerId: '', zone: 'Asia/Shanghai', biteVol: 25, wake: { enabled: false, pollIntervalMs: 15_000 } }),
  create: ctx => new BodyWorld({ ownerId: ctx.cfg.ownerId, zone: ctx.cfg.zone, biteVol: ctx.cfg.biteVol,
    wakeEnabled: ctx.cfg.wake?.enabled === true, wakePollIntervalMs: ctx.cfg.wake?.pollIntervalMs }),
  describe: { tools: describeTools(bodyToolSpecs(), {}), events: [] },
}
