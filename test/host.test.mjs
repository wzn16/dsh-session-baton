import test from 'node:test'
import assert from 'node:assert/strict'

import { apply, inject, name } from '../index.js'
import { parseHandoffEnvelope } from '../lib/handoff.js'

const HEADER = { id: 'session-host-test', cwd: '/Users/x/proj', agentPreset: 'standard', createdAt: 123 }
const text = (t) => [{ type: 'text', text: t }]
const closedTurn = [
  { seq: 0, time: 1, type: 'turn/start', data: { turn: 1 } },
  { seq: 1, time: 2, type: 'user/message', data: { content: text('实现一个本地交接包') } },
  { seq: 2, time: 3, type: 'session/title', data: { title: '实现本地交接包' } },
  { seq: 3, time: 4, type: 'assistant/message', data: { turn: 1, step: 1, message: { content: text('已完成交接包提炼，未调用模型。') } } },
  { seq: 4, time: 5, type: 'turn/end', data: { turn: 1 } },
]

async function setup() {
  const projections = []
  const commands = []
  const warnings = []
  const ctx = {
    sessionProjections: { register: async (definition) => { projections.push(definition); return { dispose: async () => {} } } },
    commands: { register: (definition) => { commands.push(definition); return () => {} } },
    logger: { warn: (message) => warnings.push(message) },
  }
  await apply(ctx, {})
  return { projections, commands, warnings }
}

test('宿主注册健康度投影与交接命令', async () => {
  assert.equal(name, 'session-health')
  assert.deepEqual(inject, ['sessionProjections', 'commands'])
  const { projections, commands, warnings } = await setup()
  assert.equal(projections.length, 1)
  assert.equal(projections[0].key, 'sessionHealth')
  assert.equal(commands.length, 1)
  assert.equal(commands[0].name, 'session-health-handoff')
  assert.equal(typeof commands[0].handler, 'function')
  assert.deepEqual(warnings, [])
})

test('交接命令：已收尾轮次返回可解析的精炼交接包', async () => {
  const { commands } = await setup()
  let reads = 0
  const result = await commands[0].handler({ agent: { session: { header: HEADER, readEvents: async () => { reads += 1; return closedTurn } } } })
  assert.equal(reads, 1)
  assert.equal(result.kind, 'success')
  const meta = parseHandoffEnvelope(result.text)
  assert.equal(meta.sourceSessionId, HEADER.id)
  assert.equal(meta.cwd, HEADER.cwd)
  assert.match(result.text, /实现一个本地交接包/)
  assert.match(result.text, /已完成交接包提炼/)
  assert.ok(!result.text.includes('内部推理'))
})

test('交接命令：未收尾轮次、缺会话与读取失败都返回可识别错误，不伪造交接包', async () => {
  const { commands } = await setup()
  const open = closedTurn.slice(0, 4)
  const wait = await commands[0].handler({ agent: { session: { header: HEADER, readEvents: async () => open } } })
  assert.deepEqual(wait, { kind: 'error', text: 'E_TURN_OPEN' })

  const missing = await commands[0].handler({})
  assert.deepEqual(missing, { kind: 'error', text: 'E_NO_SESSION' })

  const failed = await commands[0].handler({ agent: { session: { header: HEADER, readEvents: async () => { throw new Error('disk locked') } } } })
  assert.equal(failed.kind, 'error')
  assert.ok(failed.text.startsWith('E_HANDOFF_FAILED:'))
  assert.match(failed.text, /disk locked/)
})
