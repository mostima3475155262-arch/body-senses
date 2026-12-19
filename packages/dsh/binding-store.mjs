
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

const UNTRUSTED = 'untrusted'
const MAX_SESSION_LENGTH = 180

const emptyBinding = () => ({ version: 1, sessionId: null, bindingRevision: 0 })

const validSessionId = value =>
  typeof value === 'string' && value.length > 0 && value.length <= MAX_SESSION_LENGTH

/**
 * 读一份绑定文件。永远不抛。
 * @returns {{version:1, sessionId:string|null, bindingRevision:number} | 'untrusted'}
 */
export function readBinding(file) {
  let raw
  try {
    raw = readFileSync(file, 'utf8')
  } catch (error) {
    // 不存在 = 从未绑定，这是合法空状态，不是故障。
    if (error?.code === 'ENOENT') return emptyBinding()
    return UNTRUSTED
  }
  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    return UNTRUSTED
  }
  if (parsed === null || typeof parsed !== 'object') return UNTRUSTED
  if (parsed.version !== 1) return UNTRUSTED
  const { sessionId, bindingRevision } = parsed
  if (!(sessionId === null || validSessionId(sessionId))) return UNTRUSTED
  if (!Number.isSafeInteger(bindingRevision) || bindingRevision < 0) return UNTRUSTED
  return { version: 1, sessionId, bindingRevision }
}

/**
 * 原子写：同目录临时文件 + wx + rename。读者永远看不到半个文件。
 * 写法沿用 autonomy.mjs:41-46，未做改动。
 */
export function writeBinding(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  const temporary = `${file}.${randomUUID()}.tmp`
  writeFileSync(temporary, JSON.stringify(value), { flag: 'wx', mode: 0o600 })
  renameSync(temporary, file)
}

/**
 * @param {object} options
 * @param {string} options.file  binding.json 的绝对路径
 * @param {(id:string)=>boolean} [options.isSession]  会话存在性校验；提供时，绑不存在的会话会抛错
 */
export function createBindingStore({ file, isSession = null }) {
  const read = () => readBinding(file)

  /**
   * 唯一的写入口。
   * - sessionId 未变：不写、不递增（I5）
   * - 文件不可信：允许覆盖修复，版本从 0 起算
   * - 会话不存在：抛错，不改文件
   */
  const bind = sessionId => {
    if (sessionId !== null) {
      if (!validSessionId(sessionId)) throw new Error('Unknown conversation')
      if (typeof isSession === 'function' && !isSession(sessionId)) throw new Error('Unknown conversation')
    }
    const current = read()
    const baseline = current === UNTRUSTED ? emptyBinding() : current
    if (baseline.sessionId === sessionId) return { ...baseline } // 未改变
    const next = {
      version: 1,
      sessionId,
      bindingRevision: baseline.bindingRevision + 1,
    }
    writeBinding(file, next)
    return { ...next }
  }

  const hasBinding = () => {
    const current = read()
    return current !== UNTRUSTED && current.sessionId !== null
  }

  const view = sessionId => {
    const current = read()
    const bound = current !== UNTRUSTED && current.sessionId !== null && current.sessionId === sessionId
    return { bound }
  }

  return { read, bind, hasBinding, view }
}

export { UNTRUSTED }
