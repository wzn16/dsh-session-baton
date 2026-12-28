import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

import {
  DEFAULT_LIMITS,
  buildHandoff,
  clip,
  findHandoffEnvelope,
  hasOpenTurn,
  isInjectedUserText,
  parseHandoffEnvelope,
  summarizeSession,
} from '../lib/handoff.js'

const NOW = 1_800_000_000_000
const HEADER = { id: 'session-handoff-test', cwd: '/Users/x/proj', agentPreset: 'standard', createdAt: 123 }

function content(text) {
  return [{ type: 'text', text }]
}

function fixture() {
  return [
    { seq: 0, time: 1000, type: 'turn/start', data: { turn: 1 } },
    { seq: 1, time: 1001, type: 'user/message', data: { content: content('把登录页的报错修掉，并补一个回归测试。') } },
    { seq: 2, time: 1002, type: 'user/message', data: { content: content('<system-reminder> HUGE INJECTED</system-reminder>') } },
    { seq: 3, time: 1003, type: 'user/message', data: { content: content('MNEMON RUNTIME MEMORY SNAPSHOT\n注入的不算用户诉求') } },
    { seq: 4, time: 1004, type: 'session/title', data: { title: '修登录并补回归测试' } },
    {
      seq: 5,
      time: 1005,
      type: 'assistant/message',
      data: { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'reasoning', text: '内部推理不该进交接包' }, ...content('先定位问题，再跑测试。'), { type: 'tool-call', callId: 'c1' }] } },
    },
    { seq: 6, time: 1006, type: 'tool/call', data: { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: JSON.stringify({ command: 'npm test -- login', description: '跑登录回归测试' }) } },
    { seq: 7, time: 1007, type: 'tool/result', data: { turn: 1, step: 1, message: { role: 'tool', toolCallId: 'c1', isError: true, content: content('AssertionError: expected 401 to be 200') } } },
    { seq: 8, time: 1008, type: 'tool/call', data: { turn: 1, step: 1, callId: 'c2', name: 'write', arguments: JSON.stringify({ file_path: '/Users/x/proj/src/login.js', content: '很多内容不抄进摘要' }) } },
    { seq: 9, time: 1009, type: 'tool/call', data: { turn: 1, step: 1, callId: 'c3', name: 'apply_patch', arguments: JSON.stringify({ input: '*** Begin Patch\n*** Update File: /Users/x/proj/test/login.test.js\n+x\n*** End Patch' }) } },
    { seq: 10, time: 1010, type: 'tool/call', data: { turn: 1, step: 1, callId: 'c4', name: 'read_image', arguments: JSON.stringify({ file_path: '/Users/x/.dsh/attachments/v1/abc.png' }) } },
    { seq: 11, time: 1011, type: 'compaction/summary', data: { summary: '早先已完成需求梳理，确认只改登录页，不动权限模型。' } },
    { seq: 12, time: 1012, type: 'turn/end', data: { turn: 1 } },
    { seq: 13, time: 2000, type: 'turn/start', data: { turn: 2 } },
    { seq: 14, time: 2001, type: 'user/message', data: { content: content('继续，把修好的结果告诉我') } },
    { seq: 15, time: 2002, type: 'assistant/message', data: { turn: 2, step: 1, message: { role: 'assistant', content: content('已修复并补了回归测试；尚未真机验证。') } } },
    { seq: 16, time: 2003, type: 'turn/end', data: { turn: 2 } },
  ]
}

test('clip 标明截断与原始长度', () => {
  assert.equal(clip('  abc  ', 10), 'abc')
  const out = clip('0123456789', 4)
  assert.ok(out.startsWith('0123…'))
  assert.ok(out.includes('原文 10 字'))
})

test('过滤运行时注入的用户消息，保留真实诉求', () => {
  assert.equal(isInjectedUserText('<system-reminder> x'), true)
  assert.equal(isInjectedUserText('MNEMON RUNTIME MEMORY SNAPSHOT\n...'), true)
  assert.equal(isInjectedUserText('可以'), false)
  assert.equal(isInjectedUserText('把登录页的报错修掉'), false)
  const s = summarizeSession(fixture(), HEADER)
  assert.deepEqual(s.recentUsers.map((u) => u.text), ['把登录页的报错修掉，并补一个回归测试。', '继续，把修好的结果告诉我'])
  assert.equal(s.firstUser.text.startsWith('把登录页'), true)
})

test('提炼标题、压缩摘要、助手可见文本、工作集与错误，不泄露 reasoning', () => {
  const s = summarizeSession(fixture(), HEADER)
  assert.equal(s.title, '修登录并补回归测试')
  assert.equal(s.turns, 2)
  assert.equal(s.openTurn, false)
  assert.equal(s.eventCount, fixture().length)
  assert.match(s.recentCompaction.summary, /确认只改登录页/)
  assert.deepEqual(s.recentAssistant.map((a) => a.text), ['已修复并补了回归测试；尚未真机验证。'])
  assert.deepEqual(s.recentFiles, ['/Users/x/proj/src/login.js', '/Users/x/proj/test/login.test.js'])
  assert.equal(s.recentCommands.length, 1)
  assert.equal(s.recentCommands[0].description, '跑登录回归测试')
  assert.deepEqual(s.recentErrors.map((e) => e.tool), ['bash'])
  assert.match(s.recentErrors[0].text, /expected 401/)
  assert.ok(!JSON.stringify(s).includes('内部推理'))
  assert.ok(!JSON.stringify(s).includes('.dsh/attachments'))
})

test('生成带机器可读信封的交接包，新会话提示可直接携带', () => {
  const text = buildHandoff(HEADER, fixture(), { now: NOW })
  assert.ok(text.startsWith('<!-- session-baton-handoff: '))
  assert.ok(text.includes('# 会话交接包'))
  assert.ok(text.includes('最初诉求：把登录页的报错修掉'))
  assert.ok(text.includes('/Users/x/proj/src/login.js'))
  assert.ok(text.includes('AssertionError'), '错误文本来自工具 result，应包含')
  assert.ok(text.includes('expected 401 to be 200'))
  assert.ok(text.includes('尚未真机验证'))
  assert.ok(text.includes('旧会话未被修改'))
  assert.ok(text.includes('不是完整逐字记录'))
  assert.ok(!text.includes('内部推理不该进交接包'))
  const meta = parseHandoffEnvelope(text)
  assert.equal(meta.v, 1)
  assert.equal(meta.sourceSessionId, HEADER.id)
  assert.equal(meta.title, '修登录并补回归测试')
  assert.equal(meta.cwd, '/Users/x/proj')
  assert.equal(meta.agentPreset, 'standard')
  assert.equal(meta.events, fixture().length)
  assert.ok(text.length < 14000, `交接包应保持精炼，实际 ${text.length} 字符`)
})

test('超长材料按上限截断，交接包仍有界', () => {
  const huge = String('长内容').repeat(5000)
  const events = [
    { seq: 0, time: 1, type: 'turn/start', data: {} },
    { seq: 1, time: 2, type: 'user/message', data: { content: content(huge) } },
    { seq: 2, time: 3, type: 'assistant/message', data: { turn: 1, step: 1, message: { content: content(huge) } } },
    { seq: 3, time: 4, type: 'tool/call', data: { callId: 'x', name: 'bash', arguments: JSON.stringify({ command: huge, description: huge }) } },
    { seq: 4, time: 5, type: 'tool/result', data: { message: { toolCallId: 'x', isError: true, content: content(huge) } } },
    { seq: 5, time: 6, type: 'compaction/summary', data: { summary: huge } },
    { seq: 5, time: 7, type: 'turn/end', data: {} },
  ]
  const text = buildHandoff(HEADER, events, { now: NOW })
  assert.ok(text.length < 12000, `实际 ${text.length}`)
  assert.ok(text.includes('已截断'))
  assert.ok(DEFAULT_LIMITS.maxAssistantChars < 2000)
})

test('open turn 检测与损坏信封', () => {
  const open = fixture().slice(0, 14)
  assert.equal(hasOpenTurn(open), true)
  assert.equal(hasOpenTurn(fixture()), false)
  assert.equal(parseHandoffEnvelope('没有信封'), null)
  assert.equal(parseHandoffEnvelope('<!-- session-baton-handoff: {bad} -->'), null)
  const tricky = buildHandoff({ ...HEADER, cwd: '/tmp/a-->b' }, fixture(), { now: NOW })
  assert.equal(parseHandoffEnvelope(tricky).cwd, '/tmp/a-->b')
})

test('真实会话样本：能提炼出当前目标、最近结论与已触及文件', { skip: !existsSync(join(homedir(), '.dsh/sessions')) }, () => {
  const ws = join(homedir(), '.dsh/sessions/--Users-zhaonan-~5DE5~4F5C-dsh--')
  if (!existsSync(ws)) return
  const dir = readdirSync(ws).find((n) => n.startsWith('session-9c96f47d-8420'))
  if (!dir) return
  const file = join(ws, dir, 'session.v4.jsonl.zstd')
  const text = zstdDecompressSync(readFileSync(file)).toString('utf8')
  const lines = text.split('\n').filter(Boolean)
  const header = JSON.parse(lines[0])
  const events = lines.slice(1).map((l) => JSON.parse(l))
  const handoff = buildHandoff(header, events, { now: NOW })
  const meta = parseHandoffEnvelope(handoff)
  assert.equal(meta.sourceSessionId, header.id)
  const summary = summarizeSession(events, header)
  assert.ok(summary.title.length > 0)
  assert.ok(summary.recentAssistant.length > 0)
  assert.ok(summary.recentFiles.some((p) => p.includes('dsh-session-')))  // 改名前后目录都匹配
  assert.ok(handoff.includes('会话交接包'))
})


test('findHandoffEnvelope：能从被 prompt 包住的整条消息里找到信封，坏 marker 返回 null', () => {
  const handoff = buildHandoff(HEADER, fixture(), { now: NOW })
  const wrapped = `你正在接续一个已有会话。\n\n${handoff}\n\n请先简短复述。`
  const meta = findHandoffEnvelope(wrapped)
  assert.equal(meta.sourceSessionId, HEADER.id)
  assert.equal(parseHandoffEnvelope(handoff).sourceSessionId, HEADER.id)
  assert.equal(findHandoffEnvelope('没有 marker'), null)
  assert.equal(findHandoffEnvelope('<!-- session-baton-handoff: {bad} -->'), null)
  assert.equal(findHandoffEnvelope('<!-- session-baton-handoff: {"sourceSessionId":"x"} 缺少结束符'), null)
})
