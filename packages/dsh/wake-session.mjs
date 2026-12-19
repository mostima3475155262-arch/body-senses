/** DSH desktop session composition boundary, pinned to the inspected Host API.
 * Never use the low-level agents.resume without the desktop controller's setup.
 * An incompatible/missing Host capability fails closed instead of publishing a
 * root Agent whose identity is correct but whose preset services are missing.
 */
export function createWakeSessionResolver({ agents, sessionController, agentPresets, isPrimaryAgent }) {
  if (typeof agents?.get !== 'function' || typeof sessionController?.agents?.resolveAgent !== 'function' ||
      typeof agentPresets?.composedPreset !== 'function' || typeof agentPresets?.presetForSession !== 'function' ||
      typeof isPrimaryAgent !== 'function') throw new Error('body-wake-session-capability-unavailable')
  const resolving = new Map()
  const verify = (agent, sessionId) => {
    if (!agent || agent.id !== sessionId || agent.session?.id !== sessionId ||
        agents.get(sessionId) !== agent || isPrimaryAgent(agent) !== true) throw new Error('body-wake-original-root-unconfirmed')
    const actual = agentPresets.composedPreset(agent.ctx)
    const recorded = agentPresets.presetForSession(agent.session)
    // This is the same default-selection rule used by the desktop controller
    // when a legacy Session has no recorded preset. Never hardcode "standard".
    const expected = recorded ?? agentPresets.defaultId
    if (typeof expected !== 'string' || !expected || typeof actual !== 'string' || actual !== expected) {
      throw new Error('body-wake-preset-unconfirmed')
    }
    return agent
  }
  return async sessionId => {
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('body-wake-session-id-invalid')
    const live = agents.get(sessionId)
    if (live) return verify(live, sessionId)
    let task = resolving.get(sessionId)
    if (!task) {
      task = Promise.resolve().then(async () => {
        // The desktop controller observes the original Session projection,
        // composes model selection + preset, and serializes writer acquisition.
        const result = await sessionController.agents.resolveAgent(sessionId)
        if (!result || result.error) throw new Error('body-wake-session-restore-failed', { cause: result?.error })
        return verify(result.agent, sessionId)
      })
      resolving.set(sessionId, task)
    }
    try { return await task }
    finally { if (resolving.get(sessionId) === task) resolving.delete(sessionId) }
  }
}
