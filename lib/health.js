/**
 * 会话健康度：阈值、字节口径与投影定义的纯函数实现。
 *
 * 只在 Host 侧运行。所有统计都来自已提交的会话日志事件，不读文件、
 * 不解压、不修改会话，也不依赖模型或网络。
 */

import { findHandoffEnvelope } from './handoff.js'

export const KEY = 'sessionBaton'
export const STATE_VERSION = 3
export const BYTES_PER_MB = 1_000_000

export const DEFAULT_THRESHOLDS = Object.freeze({
  sizeMb: Object.freeze({ gray: 20, red: 50 }),
  events: Object.freeze({ gray: 5000, red: 15000 }),
  // 上下文窗口占用（百分比）。由内置 contextPressure 投影在客户端合并进来。
  context: Object.freeze({ gray: 50, red: 80 }),
})

const LEVEL_RANK = Object.freeze({ safe: 0, gray: 1, danger: 2 })

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function isPositiveInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

const ORIGIN_ID_PATTERN = /^[A-Za-z0-9._:-]{1,160}$/

function isOrigin(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && typeof value.sessionId === 'string' && ORIGIN_ID_PATTERN.test(value.sessionId)
    && typeof value.title === 'string' && value.title.length <= 120
    && typeof value.generatedAt === 'string' && value.generatedAt.length <= 64
}

function userMessageText(event) {
  const data = event && event.data && typeof event.data === 'object' ? event.data : {}
  const content = data.content ?? data.message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let text = ''
  for (const block of content) {
    if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') text += block.text
  }
  return text
}

/**
 * 新会话 B 的第一条用户消息是交接 prompt（intro + 交接包 + outro），
 * 其中的机器可读信封记录了来源会话 A：sourceSessionId / title / generatedAt。
 * 只从 user/message 事件提取，一旦识别到就固定下来，不被后续消息改写。
 */
function originFromEvent(event) {
  if (!event || event.type !== 'user/message') return null
  const meta = findHandoffEnvelope(userMessageText(event))
  if (!meta || typeof meta !== 'object' || typeof meta.sourceSessionId !== 'string') return null
  const sessionId = meta.sourceSessionId.trim()
  if (!ORIGIN_ID_PATTERN.test(sessionId)) return null
  const title = typeof meta.title === 'string' ? meta.title.replace(/\s+/g, ' ').trim().slice(0, 120) : ''
  const generatedAt = typeof meta.generatedAt === 'string' ? meta.generatedAt.slice(0, 64) : ''
  return { sessionId, title, generatedAt }
}

/**
 * 把插件配置归一成三维阈值。某一维配置非法时只回退该维，并给出告警。
 * @param {unknown} raw - cordis.patch.yml 里的插件 config
 * @returns {{thresholds: {sizeMb: {gray:number,red:number}, events:{gray:number,red:number}, context:{gray:number,red:number}}, warnings: string[]}}
 */
export function normalizeConfig(raw) {
  const warnings = []
  const thresholds = {
    sizeMb: { ...DEFAULT_THRESHOLDS.sizeMb },
    events: { ...DEFAULT_THRESHOLDS.events },
    context: { ...DEFAULT_THRESHOLDS.context },
  }
  if (raw === undefined || raw === null) return { thresholds, warnings }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    warnings.push('config 必须是对象，已全部回退默认值')
    return { thresholds, warnings }
  }

  const size = raw.sizeMb
  if (size !== undefined) {
    const gray = size && size.gray
    const red = size && size.red
    if (isFiniteNumber(gray) && isFiniteNumber(red) && gray > 0 && red > gray) {
      thresholds.sizeMb = { gray, red }
    } else {
      warnings.push('sizeMb 需满足 0 < gray < red，已回退默认值 20 / 50 MB')
    }
  }

  const events = raw.events
  if (events !== undefined) {
    const gray = events && events.gray
    const red = events && events.red
    if (isPositiveInteger(gray) && isPositiveInteger(red) && red > gray) {
      thresholds.events = { gray, red }
    } else {
      warnings.push('events 需满足 0 < gray < red 且均为正整数，已回退默认值 5000 / 15000')
    }
  }

  const context = raw.context
  if (context !== undefined) {
    const gray = context && context.gray
    const red = context && context.red
    if (isFiniteNumber(gray) && isFiniteNumber(red) && gray > 0 && red > gray && red <= 100) {
      thresholds.context = { gray, red }
    } else {
      warnings.push('context 需满足 0 < gray < red <= 100（百分比），已回退默认值 50 / 80')
    }
  }

  return { thresholds, warnings }
}

/**
 * 按 v4 物理会话头的字段顺序重建首行，用于 init 时的字节基线。
 * @param {object} header - Projection init 收到的轻量 SessionHeader
 * @returns {string} 不含换行的首行 JSON
 */
export function headerLineJson(header) {
  const h = header || {}
  const line = {
    type: 'session',
    version: h.version,
    id: h.id,
    createdAt: h.createdAt,
  }
  if (h.cwd !== undefined) line.cwd = h.cwd
  if (h.parentSession !== undefined) line.parentSession = h.parentSession
  line.isSeeded = Boolean(h.isSeeded)
  if (h.origin !== undefined) line.origin = h.origin
  line.delegationDepth = h.delegationDepth ?? 0
  if (h.agentPreset !== undefined) line.agentPreset = h.agentPreset
  return JSON.stringify(line)
}

/** 会话首行的 UTF-8 字节数，含行尾换行。 */
export function headerBytes(header) {
  return Buffer.byteLength(headerLineJson(header), 'utf8') + 1
}

/** 一条已提交事件的落盘字节数：紧凑 JSON + 换行。 */
export function eventBytes(event) {
  return Buffer.byteLength(JSON.stringify(event), 'utf8') + 1
}

/** 单维分档：严格小于 gray 才安全；等于 red 仍算灰色，严格大于 red 才危险。 */
export function classifyDimension(value, gray, red) {
  if (value < gray) return 'safe'
  if (value <= red) return 'gray'
  return 'danger'
}

/**
 * 规模两维（体量 + 事件数）分别定档，总体取更严的一档。
 * 上下文占比是三维之一，但数据来自内置 contextPressure 投影，只能客户端合并
 * （见 client.js 的 mergeContextZone），这里不做。
 * @param {{bytes:number, events:number}} state - 日志累计值
 * @param {{sizeMb:{gray:number,red:number}, events:{gray:number,red:number}}} thresholds - 归一后的阈值
 */
export function classifyHealth(state, thresholds) {
  const sizeLevel = classifyDimension(state.bytes, thresholds.sizeMb.gray * BYTES_PER_MB, thresholds.sizeMb.red * BYTES_PER_MB)
  const eventLevel = classifyDimension(state.events, thresholds.events.gray, thresholds.events.red)
  const level = LEVEL_RANK[sizeLevel] >= LEVEL_RANK[eventLevel] ? sizeLevel : eventLevel
  const drivers = []
  if (sizeLevel === level) drivers.push('size')
  if (eventLevel === level) drivers.push('events')
  return { level, sizeLevel, eventLevel, drivers }
}

/** 构造发给 Client 的完整视图；Client 只负责格式化与绘制（并在客户端把上下文占比并成第三维）。 */
export function buildView(state, thresholds) {
  const health = classifyHealth(state, thresholds)
  return {
    bytes: state.bytes,
    events: state.events,
    level: health.level,
    sizeLevel: health.sizeLevel,
    eventLevel: health.eventLevel,
    drivers: health.drivers,
    // 交接子会话的来源会话；普通会话为 null。
    origin: state.origin ?? null,
    thresholds: {
      sizeMb: { gray: thresholds.sizeMb.gray, red: thresholds.sizeMb.red },
      events: { gray: thresholds.events.gray, red: thresholds.events.red },
      context: { gray: thresholds.context.gray, red: thresholds.context.red },
    },
  }
}

function assert(condition, message) {
  if (!condition) throw new TypeError(`[session-baton] ${message}`)
}

function validateState(value) {
  assert(value !== null && typeof value === 'object' && !Array.isArray(value), '投影状态必须是对象')
  assert(Number.isSafeInteger(value.bytes) && value.bytes >= 0, '投影状态 bytes 非法')
  assert(Number.isSafeInteger(value.events) && value.events >= 0, '投影状态 events 非法')
  assert(value.origin === undefined || value.origin === null || isOrigin(value.origin), '投影状态 origin 非法')
  return value
}

const LEVELS = new Set(['safe', 'gray', 'danger'])
const DRIVERS = new Set(['size', 'events'])

function validateView(value) {
  assert(value !== null && typeof value === 'object' && !Array.isArray(value), '视图必须是对象')
  assert(Number.isSafeInteger(value.bytes) && value.bytes >= 0, '视图 bytes 非法')
  assert(Number.isSafeInteger(value.events) && value.events >= 0, '视图 events 非法')
  assert(LEVELS.has(value.level) && LEVELS.has(value.sizeLevel) && LEVELS.has(value.eventLevel), '视图档位非法')
  assert(Array.isArray(value.drivers) && value.drivers.every((d) => DRIVERS.has(d)), '视图 drivers 非法')
  assert(value.origin === undefined || value.origin === null || isOrigin(value.origin), '视图 origin 非法')
  const t = value.thresholds
  assert(t && typeof t === 'object', '视图 thresholds 缺失')
  assert(isFiniteNumber(t.sizeMb?.gray) && isFiniteNumber(t.sizeMb?.red) && t.sizeMb.gray > 0 && t.sizeMb.red > t.sizeMb.gray, '视图 sizeMb 阈值非法')
  assert(isPositiveInteger(t.events?.gray) && isPositiveInteger(t.events?.red) && t.events.red > t.events.gray, '视图 events 阈值非法')
  assert(isFiniteNumber(t.context?.gray) && isFiniteNumber(t.context?.red) && t.context.gray > 0 && t.context.red > t.context.gray && t.context.red <= 100, '视图 context 阈值非法')
  return value
}

/**
 * 宿主只调用 schema.parse() 校验缓存与出站视图；这里用极小的手写 schema
 * 保持零依赖，不引入完整 zod。
 */
export const stateSchema = { parse: validateState }
export const viewSchema = { parse: validateView }

/**
 * 创建注册到 ctx.sessionProjections 的定义。
 * @param {{sizeMb:{gray:number,red:number}, events:{gray:number,red:number}, context:{gray:number,red:number}}} thresholds - 已归一阈值
 */
export function createHealthProjection(thresholds) {
  let lastState = null
  let lastView = null
  return {
    key: KEY,
    stateVersion: STATE_VERSION,
    stateSchema,
    init: (header) => ({ bytes: headerBytes(header), events: 0, origin: null }),
    apply: (state, event) => {
      const next = {
        ...state,
        bytes: state.bytes + eventBytes(event),
        events: state.events + 1,
      }
      if (!state.origin) {
        const origin = originFromEvent(event)
        if (origin) next.origin = origin
      }
      return next
    },
    wire: {
      viewSchema,
      summary: false,
      view: (state) => {
        if (state === lastState && lastView !== null) return lastView
        lastState = state
        lastView = buildView(state, thresholds)
        return lastView
      },
    },
  }
}

/**
 * 对解压后的日志文本做全量回放，用于回归校准；与线上增量 fold 共用同一加法。
 * @param {string} text - 解压后的 JSONL 文本
 * @param {(thresholds: object) => object} makeDefinition - 投影定义工厂
 * @param {object} thresholds - 已归一阈值
 */
export function replayLogText(text, thresholds) {
  const def = createHealthProjection(thresholds)
  const lines = text.split('\n')
  if (lines.at(-1) === '') lines.pop()
  const header = JSON.parse(lines[0])
  // 文件首行是物理记录（含 type 字段），直接作为 init 的 header 输入时字段与内部 SessionHeader 略有差异；
  // headerBytes 只取自己认识的字段并重建同一顺序，因此这里直接用解析后的首行即可。
  let state = def.init(header, 0)
  for (let i = 1; i < lines.length; i += 1) state = def.apply(state, JSON.parse(lines[i]))
  return state
}
