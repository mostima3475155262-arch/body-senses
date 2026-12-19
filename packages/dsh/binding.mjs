import { homedir } from 'node:os'
import { join } from 'node:path'
import { createBindingStore } from './binding-store.mjs'

export const name = 'dsh-body-live-binding'
export const inject = ['connection', 'sessions']
export const routePath = '/api/dsh-body-binding/session'
export const changePath = `${routePath}/change`

export function bindingHandler(controller) {
  const respond = (status, data) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })
  const valid = value => typeof value === 'string' && value.length > 0 && value.length <= 180
  const view = id => ({ bound: controller.view(id).bound, hasBinding: controller.hasBinding(), bindingOnly: true })
  return async request => {
    const origin=request.headers.get('origin')
    if(origin&&origin!==new URL(request.url).origin)return respond(403,{message:'origin_rejected'})
    if (request.method === 'GET') {
      const session = new URL(request.url).searchParams.get('session')
      return valid(session) ? respond(200, view(session)) : respond(400, { message: '请打开一间对话' })
    }
    if (request.method !== 'POST') return respond(405, { message: '不支持这种操作' })
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
      return respond(415, { message: '请求格式不正确' })
    }
    const body = request.body?.getReader()
    if (!body) return respond(400, { message: '请选择一间对话' })
    try {
      const decoder = new TextDecoder()
      let raw = '', length = 0
      for (;;) {
        const { done, value } = await body.read()
        if (done) break
        length += value.byteLength
        if (length > 1024) { await body.cancel(); return respond(413, { message: '请求太长' }) }
        raw += decoder.decode(value, { stream: true })
      }
      const { session, bind } = JSON.parse(raw + decoder.decode())
      if (!valid(session) || typeof bind !== 'boolean') return respond(400, { message: '请选择一间对话' })
      if (!bind && !controller.view(session).bound) return respond(409, { message: '这间对话没有绑定身体' })
      controller.bind(bind ? session : null)
      return respond(200, view(session))
    } catch { return respond(409, { message: '没有改动绑定。请确认这间对话已打开，再试一次。' }) }
    finally { body.releaseLock() }
  }
}

export function apply(ctx, config = {}) {
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(config.ownerId ?? '')) throw new Error('invalid_owner')
  // Existing binding.json remains independent and has this one binding writer.
  // Four-clock intake/reminder state is never stored in this authorization file.
  const controller = createBindingStore({
    file: join(homedir(), '.body-senses', 'dsh', config.ownerId, 'binding.json'),
    isSession: id => Boolean(ctx.get('sessions').get(id)),
  })
  // The DSH connection service authenticates owner requests before dispatching
  // the route. No credentials or body data are sent to the renderer or tools.
  const fetch = bindingHandler(controller)
  const routes = ctx.get('connection').fetch
  routes.register({ path: routePath, methods: ['GET'], requestBody: 'buffered', fetch })
  routes.register({ path: changePath, methods: ['POST'], requestBody: 'streaming', fetch })
}
