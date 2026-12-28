import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

import {
  BYTES_PER_MB,
  DEFAULT_THRESHOLDS,
  buildView,
  classifyDimension,
  classifyHealth,
  createHealthProjection,
  normalizeConfig,
  replayLogText,
  stateSchema,
  viewSchema,
} from '../lib/health.js'

const DEFAULTS = normalizeConfig(undefined).thresholds

test('配置归一：默认值、自定义值、非法值按维回退', () => {
  const none = normalizeConfig(undefined)
  assert.deepEqual(none.thresholds, { sizeMb: { gray: 20, red: 50 }, events: { gray: 5000, red: 15000 }, context: { gray: 50, red: 80 } })
  assert.equal(none.warnings.length, 0)

  const custom = normalizeConfig({ sizeMb: { gray: 10, red: 30 }, events: { gray: 100, red: 300 }, context: { gray: 40, red: 90 } })
  assert.deepEqual(custom.thresholds, { sizeMb: { gray: 10, red: 30 }, events: { gray: 100, red: 300 }, context: { gray: 40, red: 90 } })

  const badSize = normalizeConfig({ sizeMb: { gray: 60, red: 50 }, events: { gray: 100, red: 300 } })
  assert.deepEqual(badSize.thresholds.sizeMb, DEFAULT_THRESHOLDS.sizeMb)
  assert.deepEqual(badSize.thresholds.events, { gray: 100, red: 300 })
  assert.equal(badSize.warnings.length, 1)

  const badEvents = normalizeConfig({ events: { gray: 2000.5, red: 5000 } })
  assert.deepEqual(badEvents.thresholds.events, DEFAULT_THRESHOLDS.events)
  assert.equal(badEvents.warnings.length, 1)

  // 上下文占比阈值是百分比：0 < gray < red <= 100
  const goodContext = normalizeConfig({ context: { gray: 40, red: 90 } })
  assert.deepEqual(goodContext.thresholds.context, { gray: 40, red: 90 })
  const badContext = normalizeConfig({ context: { gray: 60, red: 120 } })
  assert.deepEqual(badContext.thresholds.context, DEFAULT_THRESHOLDS.context)
  assert.equal(badContext.warnings.length, 1)
})

test('单维分档边界：等于下限进灰、等于上限仍灰、严格大于才危险', () => {
  assert.equal(classifyDimension(19_999_999, 20_000_000, 50_000_000), 'safe')
  assert.equal(classifyDimension(20_000_000, 20_000_000, 50_000_000), 'gray')
  assert.equal(classifyDimension(50_000_000, 20_000_000, 50_000_000), 'gray')
  assert.equal(classifyDimension(50_000_001, 20_000_000, 50_000_000), 'danger')

  assert.equal(classifyDimension(1999, 2000, 5000), 'safe')
  assert.equal(classifyDimension(2000, 2000, 5000), 'gray')
  assert.equal(classifyDimension(5000, 2000, 5000), 'gray')
  assert.equal(classifyDimension(5001, 2000, 5000), 'danger')
})

test('总体档位取更严一维，并标出决定档位的维度', () => {
  const safe = classifyHealth({ bytes: 1_939_594, events: 329 }, DEFAULTS)
  assert.deepEqual(safe, { level: 'safe', sizeLevel: 'safe', eventLevel: 'safe', drivers: ['size', 'events'] })

  const grayBySize = classifyHealth({ bytes: 25 * BYTES_PER_MB, events: 1500 }, DEFAULTS)
  assert.equal(grayBySize.level, 'gray')
  assert.deepEqual(grayBySize.drivers, ['size'])

  const redByEvents = classifyHealth({ bytes: 42_950_000, events: 16000 }, DEFAULTS)
  assert.equal(redByEvents.sizeLevel, 'gray')
  assert.equal(redByEvents.eventLevel, 'danger')
  assert.equal(redByEvents.level, 'danger')
  assert.deepEqual(redByEvents.drivers, ['events'])

  const redByBoth = classifyHealth({ bytes: 96_640_730, events: 28353 }, DEFAULTS)
  assert.equal(redByBoth.level, 'danger')
  assert.deepEqual(redByBoth.drivers, ['size', 'events'])

  const exactLimits = classifyHealth({ bytes: 50_000_000, events: 15000 }, DEFAULTS)
  assert.equal(exactLimits.level, 'gray')
})

test('投影折叠：视图引用稳定、可序列化、schema 拒绝坏数据', () => {
  const def = createHealthProjection(DEFAULTS)
  let state = def.init({ version: 4, id: 'session-x', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' }, 0)
  stateSchema.parse(state)
  const first = def.wire.view(state)
  assert.equal(def.wire.view(state), first, '同一 state 必须复用同一 view 引用')
  viewSchema.parse(first)

  state = def.apply(state, { seq: 0, time: 1, type: 'user/message', data: { text: '你好' } })
  stateSchema.parse(JSON.parse(JSON.stringify(state)))
  const second = def.wire.view(state)
  assert.notEqual(second, first)
  assert.ok(second.events === 1 && second.bytes > first.bytes)

  assert.throws(() => stateSchema.parse({ bytes: -1, events: 1 }), TypeError)
  assert.throws(() => stateSchema.parse({ bytes: 1, events: 1.5 }), TypeError)
  assert.throws(() => viewSchema.parse({ ...second, level: 'unknown' }), TypeError)
})

const CALIBRATION = [
  {
    label: '点名的安全区会话',
    path: join(homedir(), '.dsh/sessions/--Users-zhaonan-~5DE5~4F5C-dsh--/session-2d983591-8d74-4f72-aebc-f2e462962dfe/session.v4.jsonl.zstd'),
  },
  {
    label: '96.64 MB 大会话',
    path: join(homedir(), '.dsh/sessions/--Users-zhaonan-~5DE5~4F5C-code-lovol-qms--/session-9e84c6dc-8eb9-41a8-b482-c65d780f73a0/session.v4.jsonl.zstd'),
  },
]

for (const sample of CALIBRATION) {
  test(`口径回归：${sample.label} 的折叠结果与解压文件逐字节相等`, { skip: !existsSync(sample.path) }, () => {
    const raw = zstdDecompressSync(readFileSync(sample.path))
    const text = raw.toString('utf8')
    const expectedEvents = text.split('\n').filter(Boolean).length - 1
    const state = replayLogText(text, DEFAULTS)
    assert.equal(state.bytes, raw.length)
    assert.equal(state.events, expectedEvents)
    const view = buildView(state, DEFAULTS)
    viewSchema.parse(view)
    assert.deepEqual(view.thresholds.context, { gray: 50, red: 80 })
    assert.throws(() => viewSchema.parse({ ...view, thresholds: { ...view.thresholds, context: { gray: 80, red: 50 } } }), TypeError)
  })
}

test('交接子会话识别来源：从首条交接 prompt 的机器信封里读出原会话 ID 与标题', () => {
  const def = createHealthProjection(DEFAULTS)
  let state = def.init({ version: 4, id: 'session-child', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' }, 0)
  const meta = { v: 1, sourceSessionId: 'session-origin-1', title: '原会话任务', cwd: '/tmp', generatedAt: '2026-12-28T08:00:00.000Z' }
  const prompt = `你正在接续一个已有会话。\n\n<!-- session-baton-handoff: ${JSON.stringify(meta)} -->\n# 会话交接包\n正文\n\n请先复述。`
  state = def.apply(state, { seq: 0, time: 1, type: 'user/message', data: { content: [{ type: 'text', text: prompt }] } })
  stateSchema.parse(state)
  assert.deepEqual(state.origin, { sessionId: 'session-origin-1', title: '原会话任务', generatedAt: '2026-12-28T08:00:00.000Z' })
  const view = buildView(state, DEFAULTS)
  viewSchema.parse(view)
  assert.deepEqual(view.origin, state.origin)

  // 后续用户消息里的伪造/普通 marker 不会覆盖已识别的来源
  const fake = { v: 1, sourceSessionId: 'session-fake', title: '假会话', generatedAt: 'x' }
  state = def.apply(state, { seq: 1, time: 2, type: 'user/message', data: { content: [{ type: 'text', text: `<!-- session-baton-handoff: ${JSON.stringify(fake)} -->` }] } })
  assert.equal(state.origin.sessionId, 'session-origin-1')
})

test('原会话标识：普通会话 origin 为 null；非法 session id 被忽略；schema 拒绝坏 origin', () => {
  const def = createHealthProjection(DEFAULTS)
  const state = def.init({ version: 4, id: 'session-normal', createdAt: 1, cwd: '/tmp', isSeeded: false, delegationDepth: 0, agentPreset: 'standard' }, 0)
  assert.equal(state.origin, null)
  assert.equal(buildView(state, DEFAULTS).origin, null)

  const bad = def.apply(state, { seq: 0, time: 1, type: 'user/message', data: { content: [{ type: 'text', text: '<!-- session-baton-handoff: {"sourceSessionId":"../escape","title":"x"} -->' }] } })
  assert.equal(bad.origin, null)
  const plain = def.apply(state, { seq: 0, time: 1, type: 'user/message', data: { content: [{ type: 'text', text: '普通消息没有交接 marker' }] } })
  assert.equal(plain.origin, null)

  assert.throws(() => stateSchema.parse({ bytes: 1, events: 1, origin: { sessionId: 'x', title: 5, generatedAt: '' } }), TypeError)
  assert.throws(() => viewSchema.parse({ ...buildView(state, DEFAULTS), origin: { sessionId: '../escape', title: 't', generatedAt: '' } }), TypeError)
  viewSchema.parse({ ...buildView(state, DEFAULTS), origin: { sessionId: 'session-a', title: 't', generatedAt: '' } })
})
