import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import vm from 'node:vm'

import { buildHandoff } from '../lib/handoff.js'

const here = dirname(fileURLToPath(import.meta.url))
const source = readFileSync(join(here, '..', 'client.js'), 'utf8')

function loadClientPlugin() {
  let captured
  const window = { __ModuleLoader__: { load(definition) { captured = definition } } }
  vm.runInNewContext(source, { window, crypto: globalThis.crypto, console })
  assert.equal(captured.id, 'dsh-session-baton')
  const react = { createElement() {}, useState() {}, useRef() {}, useEffect() {}, useCallback() {}, useId() {} }
  const plugin = captured.factory((name) => {
    assert.equal(name, 'react')
    return react
  })
  return plugin
}

const plugin = loadClientPlugin()
const {
  runHandoffFlow,
  parseHandoffMeta,
  localizeHandoffError,
  unwrapRemote,
  readHandoffFromExecution,
  buildHandoffPrompt,
  smoothFeedbackValid,
  resolveEffectiveHealth,
  feedbackStorageKey,
  contextOccupancy,
  mergeContextZone,
  formatTokens,
  sanitizeThresholds,
  applyThresholdOverrides,
} = plugin.__test
const plain = (value) => JSON.parse(JSON.stringify(value))

const HEADER = { id: 'session-old', cwd: '/Users/x/proj', agentPreset: 'standard', createdAt: 1 }
const EVENTS = [
  { seq: 0, time: 1, type: 'turn/start', data: {} },
  { seq: 1, time: 2, type: 'user/message', data: { content: [{ type: 'text', text: '把交接按钮做进健康度浮层' }] } },
  { seq: 2, time: 3, type: 'session/title', data: { title: '交接按钮' } },
  { seq: 3, time: 4, type: 'turn/end', data: {} },
]
const HANDOFF = buildHandoff(HEADER, EVENTS, { now: 123456 })

const DICT = {
  'handoff.unavailable': 'unavailable',
  'handoff.noSession': 'no session',
  'handoff.noContent': 'no content',
  'handoff.waitTurn': 'wait for turn',
  'handoff.newTitle': '交接 · {title}',
  'handoff.defaultTitle': '交接的新会话',
  'handoff.prompt.intro': 'INTRO',
  'handoff.prompt.outro': 'OUTRO',
}
const t = (key, params = {}) => (DICT[key] || key).replace(/\{(\w+)\}/g, (_m, k) => String(params[k] ?? ''))

function harness(overrides = {}) {
  const calls = { commands: [], create: [], rename: [], prompt: [], open: [], phases: [] }
  const remote = {
    commands: {
      async execute(sessionId, line, attachments) {
        calls.commands.push({ sessionId, line, attachments })
        if (overrides.command) return overrides.command(sessionId, line)
        return { ok: true, value: { commandId: 'cmd-1', result: { kind: 'success', text: HANDOFF } } }
      },
    },
    session: {
      async create(request) {
        calls.create.push(request)
        if (overrides.create) return overrides.create(request, calls.create.length)
        return { ok: true, value: { sessionId: request.sessionId, agentPreset: request.agentPreset } }
      },
      async rename(request) {
        calls.rename.push(request)
        if (overrides.rename) return overrides.rename(request)
        return { ok: true, value: { title: request.title, seq: 1 } }
      },
      async prompt(request) {
        calls.prompt.push(request)
        if (overrides.prompt) return overrides.prompt(request, calls.prompt.length)
        return { ok: true, value: { accepted: true } }
      },
    },
  }
  const uiWorkspace = {
    openSession(id) {
      calls.open.push(id)
      if (overrides.open) overrides.open(id)
    },
  }
  const refs = {
    createdRef: { current: null },
    busyRef: { current: false },
    onPhase: (state) => calls.phases.push({ ...state }),
  }
  return { calls, remote, uiWorkspace, refs }
}

test('真实 client 工厂可加载并暴露交接流程；信封解析与错误码本地化正确', () => {
  // 冷启动安全模式：模块不声明 inject 列表（对齐 task-capsule），服务经 ctx.get() 取
  assert.equal(plugin.inject, undefined)
  assert.equal(typeof plugin.apply, 'function')
  const meta = parseHandoffMeta(HANDOFF)
  assert.equal(meta.sourceSessionId, HEADER.id)
  assert.equal(parseHandoffMeta('not a handoff'), null)
  assert.equal(localizeHandoffError(Object.assign(new Error('E_TURN_OPEN'), { code: 'E_TURN_OPEN' }), t), 'wait for turn')
  assert.equal(localizeHandoffError(new Error('E_HANDOFF_FAILED:disk'), t), 'disk')
  assert.throws(() => unwrapRemote({ ok: false, error: { code: 'x', message: 'nope' } }), /nope/)
  assert.throws(() => readHandoffFromExecution({ result: { kind: 'error', text: 'E_TURN_OPEN' } }), /E_TURN_OPEN/)
})

test('成功路径：取交接包 → 同工作区同预设新建 → 命名 → 投递完整上下文 → 打开新会话', async () => {
  const { calls, remote, uiWorkspace, refs } = harness()
  const result = await runHandoffFlow({ remote, uiWorkspace, sessionId: 'session-current', t, ...refs })
  assert.equal(result.phase, 'done')
  assert.equal(result.opened, true)
  assert.deepEqual(calls.phases.map((p) => p.phase), ['packing', 'creating', 'prompting', 'opening', 'done'])
  assert.equal(calls.commands.length, 1)
  assert.equal(calls.commands[0].line, '/session-baton-handoff')
  assert.equal(calls.create.length, 1)
  const create = calls.create[0]
  assert.match(create.sessionId, /^session-[0-9a-f-]{36}$/)
  assert.equal(create.cwd, '/Users/x/proj')
  assert.equal(create.agentPreset, 'standard')
  assert.equal(calls.rename.length, 1)
  assert.equal(calls.rename[0].sessionId, create.sessionId)
  assert.equal(calls.rename[0].title, '交接 · 交接按钮')
  assert.equal(calls.prompt.length, 1)
  const prompt = calls.prompt[0]
  assert.equal(prompt.sessionId, create.sessionId)
  assert.equal(prompt.mode, 'queue')
  assert.match(prompt.requestId, /^session-baton-handoff-/)
  assert.equal(prompt.content.length, 1)
  assert.equal(prompt.content[0].type, 'text')
  assert.ok(prompt.content[0].text.includes('INTRO'))
  assert.ok(prompt.content[0].text.includes(HANDOFF))
  assert.ok(prompt.content[0].text.includes('OUTRO'))
  assert.ok(prompt.content[0].text.includes('把交接按钮做进健康度浮层'))
  assert.deepEqual(calls.open, [create.sessionId])
  assert.equal(refs.createdRef.current, null)
  assert.equal(refs.busyRef.current, false)
})

test('工作区分组：cwd 能匹配工作区时用 workspaceId 创建，匹配不到退回 cwd', async () => {
  // 直接走 harness：cwd 命中 → create 收 workspaceId，不带 cwd
  const hitCalls = { create: [] }
  const hitHarness = harness({
    create: (request) => { hitCalls.create.push(request); return { ok: true, value: { sessionId: request.sessionId } } },
  })
  const hit = await runHandoffFlow({
    remote: hitHarness.remote,
    uiWorkspace: hitHarness.uiWorkspace,
    sessionId: 'session-current',
    t,
    createdRef: hitHarness.refs.createdRef,
    busyRef: hitHarness.refs.busyRef,
    resolveWorkspaceId: (cwd) => (cwd === '/Users/x/proj' ? 'ws-123' : undefined),
    onPhase: hitHarness.refs.onPhase,
  })
  assert.equal(hit.phase, 'done')
  assert.equal(hitCalls.create.length, 1)
  assert.equal(hitCalls.create[0].workspaceId, 'ws-123')
  assert.equal(hitCalls.create[0].cwd, undefined)

  // cwd 未命中 → 保持旧行为，用 cwd 创建（会话进「未分组」）
  const missCalls = { create: [] }
  const missHarness = harness({
    create: (request) => { missCalls.create.push(request); return { ok: true, value: { sessionId: request.sessionId } } },
  })
  const miss = await runHandoffFlow({
    remote: missHarness.remote,
    uiWorkspace: missHarness.uiWorkspace,
    sessionId: 'session-current',
    t,
    createdRef: missHarness.refs.createdRef,
    busyRef: missHarness.refs.busyRef,
    resolveWorkspaceId: () => undefined,
    onPhase: missHarness.refs.onPhase,
  })
  assert.equal(miss.phase, 'done')
  assert.equal(missCalls.create[0].workspaceId, undefined)
  assert.equal(missCalls.create[0].cwd, '/Users/x/proj')

  // 未提供 resolveWorkspaceId 时也退回 cwd（兼容旧行为）
  const legacyCalls = { create: [] }
  const legacyHarness = harness({
    create: (request) => { legacyCalls.create.push(request); return { ok: true, value: { sessionId: request.sessionId } } },
  })
  await runHandoffFlow({
    remote: legacyHarness.remote,
    uiWorkspace: legacyHarness.uiWorkspace,
    sessionId: 'session-current',
    t,
    createdRef: legacyHarness.refs.createdRef,
    busyRef: legacyHarness.refs.busyRef,
    onPhase: legacyHarness.refs.onPhase,
  })
  assert.equal(legacyCalls.create[0].cwd, '/Users/x/proj')
})

test('已建会话但投递失败：进入 orphan，重试只重复 prompt 且复用同一 sessionId/requestId', async () => {
  let fail = true
  const { calls, remote, uiWorkspace, refs } = harness({
    prompt: () => fail ? { ok: false, error: { code: 'gateway/internal', message: 'temporary delivery failure' } } : { ok: true, value: { accepted: true } },
  })
  const first = await runHandoffFlow({ remote, uiWorkspace, sessionId: 'session-current', t, ...refs })
  assert.equal(first.phase, 'orphan')
  assert.equal(first.reason, 'temporary delivery failure')
  assert.ok(first.newId)
  assert.equal(calls.create.length, 1)
  assert.equal(calls.prompt.length, 1)
  assert.equal(calls.open.length, 0)
  assert.equal(calls.commands.length, 1)
  assert.equal(refs.createdRef.current.stage, 'created')
  const firstRequest = { ...calls.prompt[0] }

  fail = false
  const second = await runHandoffFlow({ remote, uiWorkspace, sessionId: 'session-current', t, ...refs })
  assert.equal(second.phase, 'done')
  assert.equal(second.newId, first.newId)
  assert.equal(calls.commands.length, 1, '不得重新取交接包')
  assert.equal(calls.create.length, 1, '不得重复建会话')
  assert.equal(calls.rename.length, 1)
  assert.equal(calls.prompt.length, 2)
  assert.equal(calls.prompt[1].sessionId, firstRequest.sessionId)
  assert.equal(calls.prompt[1].requestId, firstRequest.requestId, '重试必须复用请求幂等键')
  assert.deepEqual(calls.open, [first.newId])
  assert.equal(refs.createdRef.current, null)
})

test('未收尾轮次：命令返回 E_TURN_OPEN 时停在 error，不建会话、不投递', async () => {
  const { calls, remote, uiWorkspace, refs } = harness({
    command: () => ({ ok: true, value: { commandId: 'c', result: { kind: 'error', text: 'E_TURN_OPEN' } } }),
  })
  const result = await runHandoffFlow({ remote, uiWorkspace, sessionId: 'session-current', t, ...refs })
  assert.equal(result.phase, 'error')
  assert.equal(result.reason, 'wait for turn')
  assert.equal(calls.create.length, 0)
  assert.equal(calls.prompt.length, 0)
  assert.equal(calls.open.length, 0)
  assert.equal(refs.createdRef.current, null)
  assert.equal(refs.busyRef.current, false)
})

test('新建失败：清掉 prepared 状态可重试；改名失败不阻断投递', async () => {
  let failCreate = true
  const { calls, remote, uiWorkspace, refs } = harness({
    create: (req) => failCreate ? { ok: false, error: { code: 'session/create-failed', message: 'cannot create' } } : { ok: true, value: { sessionId: req.sessionId } },
    rename: () => ({ ok: false, error: { code: 'gateway/internal', message: 'rename unavailable' } }),
  })
  const first = await runHandoffFlow({ remote, uiWorkspace, sessionId: 'session-current', t, ...refs })
  assert.equal(first.phase, 'error')
  assert.equal(first.reason, 'cannot create')
  assert.equal(refs.createdRef.current, null)
  assert.equal(calls.prompt.length, 0)

  failCreate = false
  const second = await runHandoffFlow({ remote, uiWorkspace, sessionId: 'session-current', t, ...refs })
  assert.equal(second.phase, 'done')
  assert.equal(second.opened, true)
  assert.equal(calls.commands.length, 2, '新建失败后重试可重新取最新交接包')
  assert.equal(calls.create.length, 2)
  assert.equal(calls.prompt.length, 1)
  assert.match(calls.prompt[0].content[0].text, /INTRO/)
})

test('没有 remote 时给出明确错误且不抛异常', async () => {
  const { refs } = harness()
  const phases = []
  const result = await runHandoffFlow({ remote: undefined, uiWorkspace: undefined, sessionId: 's', t, createdRef: refs.createdRef, busyRef: refs.busyRef, onPhase: (s) => phases.push(s) })
  assert.equal(result, null)
  assert.equal(phases.length, 1)
  assert.equal(phases[0].phase, 'error')
  assert.equal(phases[0].reason, 'unavailable')
  assert.equal(phases[0].newId, '')
  assert.equal(phases[0].opened, false)
})

test('buildHandoffPrompt 把完整交接包夹在开场与收尾指令之间', () => {
  const text = buildHandoffPrompt(HANDOFF, t)
  assert.ok(text.startsWith('INTRO\n\n'))
  assert.ok(text.endsWith('\n\nOUTRO'))
  assert.ok(text.includes(HANDOFF))
})

test('体感反馈：灰色区点“当前仍流畅”显示为安全/流畅，规模再涨 20% 后重新提醒', () => {
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const gray = { level: 'gray', bytes: 10_240_000, events: 2316 }
  const smooth = { kind: 'smooth', bytes: 10_240_000, events: 2316, at: 1 }
  assert.deepEqual(plain(resolveEffectiveHealth(gray, smooth)), { level: 'safe', mode: 'smooth', feedbackActive: true })
  assert.equal(smoothFeedbackValid(gray, smooth), true)

  // 事件或体量任一达到确认时的 120%：反馈失效，回到原始灰色提醒
  const justBelowEvents = { level: 'gray', bytes: 10_240_000, events: 2779 }
  assert.equal(smoothFeedbackValid(justBelowEvents, smooth), true)
  const atEventsLimit = { level: 'gray', bytes: 10_240_000, events: 2780 }
  assert.equal(smoothFeedbackValid(atEventsLimit, smooth), false)
  assert.deepEqual(plain(resolveEffectiveHealth(atEventsLimit, smooth)), { level: 'gray', mode: 'raw', feedbackActive: false })
  const atBytesLimit = { level: 'gray', bytes: 12_288_000, events: 2316 }
  assert.equal(smoothFeedbackValid(atBytesLimit, smooth), false)

  // 规模已远超确认时的 120%：反馈照样失效（即便在危险区）
  assert.deepEqual(plain(resolveEffectiveHealth({ level: 'danger', bytes: 51_000_000, events: 2316 }, smooth)), { level: 'danger', mode: 'raw', feedbackActive: false })
  // 原始安全区不展示反馈覆盖
  assert.deepEqual(plain(resolveEffectiveHealth({ level: 'safe', bytes: 1_000_000, events: 10 }, smooth)), { level: 'safe', mode: 'raw', feedbackActive: false })
})

test('体感反馈：危险区也能说“当前仍流畅”（数字说危险、体感不卡时自证），同样按 20% 复评', () => {
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const danger = { level: 'danger', bytes: 26_180_000, events: 5626 }
  const smooth = { kind: 'smooth', bytes: 26_180_000, events: 5626, at: 1 }
  assert.deepEqual(plain(resolveEffectiveHealth(danger, smooth)), { level: 'safe', mode: 'smooth', feedbackActive: true })
  assert.equal(smoothFeedbackValid(danger, smooth), true)
  // 再涨约 20% → 失效，回到危险区
  assert.equal(smoothFeedbackValid({ ...danger, events: 6752 }, smooth), false)
  assert.deepEqual(plain(resolveEffectiveHealth({ ...danger, events: 6752 }, smooth)), { level: 'danger', mode: 'raw', feedbackActive: false })
  // 危险区说“已经有点卡”仍是危险（feedbackActive 标为生效）
  assert.deepEqual(plain(resolveEffectiveHealth(danger, { kind: 'laggy', bytes: 1, events: 1, at: 1 })), { level: 'danger', mode: 'laggy', feedbackActive: true })
})

test('体感反馈：“已经有点卡”在灰色区直接升为危险；无反馈或损坏数据不改变原始档位', () => {
  const plain = (value) => JSON.parse(JSON.stringify(value))
  const gray = { level: 'gray', bytes: 10_240_000, events: 2316 }
  assert.deepEqual(plain(resolveEffectiveHealth(gray, { kind: 'laggy', bytes: 10_240_000, events: 2316, at: 1 })), { level: 'danger', mode: 'laggy', feedbackActive: true })
  assert.deepEqual(plain(resolveEffectiveHealth(gray, null)), { level: 'gray', mode: 'raw', feedbackActive: false })
  assert.deepEqual(plain(resolveEffectiveHealth(gray, { kind: 'smooth' })), { level: 'gray', mode: 'raw', feedbackActive: false })
  assert.equal(smoothFeedbackValid(gray, { kind: 'smooth', bytes: 'bad', events: 1 }), false)
  // 反馈按会话隔离存储
  assert.equal(feedbackStorageKey('session-a'), 'dsh-session-baton.feedback.session-a')
  assert.notEqual(feedbackStorageKey('session-a'), feedbackStorageKey('session-b'))
})

test('apply：不依赖模块级 inject 列表，服务全部经 ctx.get(name) 取；remote.session/commands 直接取命名空间服务', () => {
  const fakeSession = { create() {}, prompt() {}, rename() {} }
  const fakeCommands = { execute() {} }
  const fakeWorkspace = { openSession() {} }
  const calls = { injectSlot: [], register: null, registered: [] }
  const localeDicts = []
  const ctx = {
    effect: (fn) => fn(),
    get(name) {
      return {
        slots: {
          inject(slot, fn) { calls.injectSlot.push(slot); return fn() },
          register(options, component) { calls.registered.push({ options, component }); return () => {} },
        },
        locale: { register(ns, dict) { localeDicts.push({ ns, dict }); return () => {} } },
        uiWorkspace: fakeWorkspace,
        'remote.session': fakeSession,
        'remote.commands': fakeCommands,
      }[name]
    },
  }
  plugin.apply(ctx)
  assert.deepEqual(calls.injectSlot, ['conversation.session.header.utilities'])
  assert.equal(localeDicts.length, 1)
  assert.equal(localeDicts[0].ns, 'dsh-session-baton')
  const reg = calls.registered[0]
  assert.equal(reg.options.name, 'conversation.session.header.utilities')
  assert.equal(reg.options.id, 'dsh-session-baton')
  assert.equal(reg.options.order, 4)
  const injected = reg.options.inject()
  assert.equal(injected.remote.session, fakeSession)
  assert.equal(injected.remote.commands, fakeCommands)
  assert.equal(injected.uiWorkspace, fakeWorkspace)

  // slots 缺失时 apply 不抛异常（降级 warn）
  const warnings = []
  const origWarn = console.warn
  console.warn = (...a) => warnings.push(a.join(' '))
  try {
    plugin.apply({ effect: (fn) => fn(), get: () => undefined })
  } finally {
    console.warn = origWarn
  }
  assert.equal(warnings.length, 1)
})

test('locale 晚于本插件就绪：动态 inject 等到 locale 出现后再注册词典', () => {
  const localeDicts = []
  let injectDeps
  let injectCallback
  const slots = {
    inject(slot, fn) { return fn() },
    register() { return () => {} },
  }
  const ctx = {
    effect: (fn) => fn(),
    inject(deps, fn) {
      injectDeps = deps
      injectCallback = fn
      return () => {}
    },
    get(name) {
      if (name === 'slots') return slots
      // 刷新后的冷启动：apply 时 locale 还没就绪
      if (name === 'locale') return undefined
      return undefined
    },
  }
  plugin.apply(ctx)
  assert.deepEqual(plain(injectDeps), ['locale'])
  assert.equal(localeDicts.length, 0)
  const locale = {
    register(ns, dicts) {
      localeDicts.push({ ns, dicts })
      return () => {}
    },
  }
  injectCallback({ locale, effect: (fn) => fn() })
  assert.equal(localeDicts.length, 1)
  assert.equal(localeDicts[0].ns, 'dsh-session-baton')
  assert.equal(localeDicts[0].dicts.zh['badge.safe'], '安全')
  assert.equal(localeDicts[0].dicts.en['badge.safe'], 'Safe')
})

test('回归：所有 hook 都在“投影不可用”早退之前调用（否则槽位条目会被 abdicate，胶囊消失）', () => {
  const start = source.indexOf('function HealthWidget')
  const early = source.indexOf('if (!view || typeof view.bytes', start)
  const useWorkspacesCall = source.indexOf('useWorkspaces((snapshot)', start)
  assert.ok(start >= 0 && early > start, '找不到 HealthWidget 的早退分支')
  assert.ok(useWorkspacesCall > start, '找不到 useWorkspaces 调用')
  assert.ok(useWorkspacesCall < early, 'useWorkspaces 必须在早退之前调用')
  // 早退到组件结束之间不允许再出现 hook 调用
  const body = source.slice(early, source.indexOf('return {', early))
  const hookPattern = /\b(use[A-Z]\w*)\s*\(/g
  const found = []
  let m
  while ((m = hookPattern.exec(body))) found.push(m[1])
  assert.deepEqual(found, [], `早退之后仍有 hook 调用：${found.join(', ')}`)
})

test('上下文第三维：contextPressure 取百分比，缺失或为 0 窗口时不影响原档位', () => {
  assert.equal(contextOccupancy(null), null)
  assert.equal(contextOccupancy({}), null)
  assert.equal(contextOccupancy({ pressureTokens: 500, contextWindow: 0 }), null)
  assert.deepEqual(plain(contextOccupancy({ pressureTokens: 500, contextWindow: 1000 })), { percent: 50, used: 500, window: 1000 })
  // projectedTokens（推算下一次请求的占用）优先于 pressureTokens，与 DSH 头部计量条口径一致
  assert.deepEqual(plain(contextOccupancy({ pressureTokens: 500, projectedTokens: 720, contextWindow: 1000 })), { percent: 72, used: 720, window: 1000 })
  assert.equal(contextOccupancy({ pressureTokens: 1200, contextWindow: 1000 }).percent, 100)
})

test('上下文第三维：与体量/事件取更严一档，并标出 drivers', () => {
  const base = {
    bytes: 1_000_000, events: 10, level: 'safe', sizeLevel: 'safe', eventLevel: 'safe', drivers: ['size', 'events'],
    thresholds: { sizeMb: { gray: 20, red: 50 }, events: { gray: 2000, red: 5000 }, context: { gray: 50, red: 80 } },
  }
  const safe = plain(mergeContextZone(base, null))
  assert.equal(safe.level, 'safe')
  assert.equal(safe.contextPercent, null)
  assert.equal(safe.contextLevel, 'safe')

  const grayCtx = plain(mergeContextZone(base, { percent: 50, used: 500, window: 1000 }))
  assert.equal(grayCtx.level, 'gray')
  assert.equal(grayCtx.contextLevel, 'gray')
  assert.deepEqual(grayCtx.drivers, ['context'])

  const dangerCtx = plain(mergeContextZone(base, { percent: 81, used: 810, window: 1000 }))
  assert.equal(dangerCtx.level, 'danger')
  assert.equal(dangerCtx.contextLevel, 'danger')

  const sizeGray = { ...base, level: 'gray', sizeLevel: 'gray', drivers: ['size'] }
  const bothGray = plain(mergeContextZone(sizeGray, { percent: 60, used: 600, window: 1000 }))
  assert.equal(bothGray.level, 'gray')
  assert.deepEqual(bothGray.drivers, ['size', 'context'])

  // 上下文 danger 压过 size 的 gray
  const dangerByCtx = plain(mergeContextZone(sizeGray, { percent: 85, used: 850, window: 1000 }))
  assert.equal(dangerByCtx.level, 'danger')
  assert.deepEqual(dangerByCtx.drivers, ['context'])
})

test('体感反馈复评：上下文占比涨过确认时的 120% 也失效', () => {
  const feedback = { kind: 'smooth', bytes: 10_240_000, events: 2316, contextPercent: 50, at: 1 }
  const view = (contextPercent) => ({ level: 'gray', sizeLevel: 'gray', eventLevel: 'safe', bytes: 10_240_000, events: 2316, contextPercent, contextLevel: 'gray', contextUsed: 0, contextWindow: 100, thresholds: { sizeMb: { gray: 20, red: 50 }, events: { gray: 2000, red: 5000 }, context: { gray: 50, red: 80 } } })
  assert.equal(smoothFeedbackValid(view(59), feedback), true)
  assert.equal(smoothFeedbackValid(view(60), feedback), false)
  assert.deepEqual(plain(resolveEffectiveHealth(view(60), feedback)), { level: 'gray', mode: 'raw', feedbackActive: false })
  assert.deepEqual(plain(resolveEffectiveHealth(view(55), feedback)), { level: 'safe', mode: 'smooth', feedbackActive: true })
})


test('本机阈值设置：sanitizeThresholds 校验，applyThresholdOverrides 用覆盖值重算体量/事件档位', () => {
  assert.equal(sanitizeThresholds(null), null)
  assert.equal(sanitizeThresholds({ sizeMb: { gray: 20, red: 50 }, events: { gray: 1, red: 2 }, context: { gray: 50, red: 120 } }), null)
  assert.equal(sanitizeThresholds({ sizeMb: { gray: 60, red: 50 }, events: { gray: 1, red: 2 }, context: { gray: 50, red: 80 } }), null)
  const ok = sanitizeThresholds({ sizeMb: { gray: 30, red: 60 }, events: { gray: 5000, red: 15000 }, context: { gray: 50, red: 80 } })
  assert.deepEqual(plain(ok), { sizeMb: { gray: 30, red: 60 }, events: { gray: 5000, red: 15000 }, context: { gray: 50, red: 80 } })

  const view = {
    bytes: 26_000_000, events: 5800, level: 'danger', sizeLevel: 'gray', eventLevel: 'danger', drivers: ['events'],
    thresholds: { sizeMb: { gray: 20, red: 50 }, events: { gray: 2000, red: 5000 }, context: { gray: 50, red: 80 } },
  }
  // 默认阈值下 5800 事件是危险；覆盖到 5000/15000 后 5800 只到灰色
  const out = plain(applyThresholdOverrides(view, ok))
  assert.equal(out.level, 'gray')
  assert.equal(out.eventLevel, 'gray')
  assert.equal(out.sizeLevel, 'safe')
  assert.deepEqual(out.drivers, ['events'])
  assert.deepEqual(out.thresholds, plain(ok))
  assert.equal(applyThresholdOverrides(view, null), view)
})

test('原会话入口：交接会话顶部渲染「原会话」按钮，点击跳回 source session；普通会话不渲染', () => {
  function loadedWith(react) {
    let captured
    const window = { __ModuleLoader__: { load(definition) { captured = definition } } }
    vm.runInNewContext(source, { window, crypto: globalThis.crypto, console })
    return captured.factory((name) => { assert.equal(name, 'react'); return react })
  }
  const states = []
  const refs = []
  let cursor = 0
  const react = {
    createElement(type, props, ...children) { return { type, props: props || {}, children } },
    useState(init) {
      const i = cursor++
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init
      return [states[i], (v) => { states[i] = typeof v === 'function' ? v(states[i]) : v }]
    },
    useRef(init) { const i = cursor++; if (!(i in refs)) refs[i] = { current: init }; return refs[i] },
    useEffect() { cursor++ },
    useCallback(fn) { cursor++; return fn },
    useId() { cursor++; return 'render-test' },
  }
  const p = loadedWith(react)
  const opened = []
  const t = (key, params = {}) => key + ' ' + Object.values(params).join(' ')
  const rawView = (origin) => ({
    bytes: 1_234_567, events: 12, level: 'safe', sizeLevel: 'safe', eventLevel: 'safe', drivers: ['size', 'events'],
    origin,
    thresholds: { sizeMb: { gray: 20, red: 50 }, events: { gray: 5000, red: 15000 }, context: { gray: 50, red: 80 } },
  })
  const render = (view, uiWorkspace = { openSession(id) { opened.push(id) } }) => {
    cursor = 0
    return p.__test.HealthWidget({
      useProjection: (key) => key === 'sessionBaton' ? view : key === 'sessionStats' ? { turns: 2, steps: 3 } : undefined,
      useDocumentPortal: () => null,
      useWorkspaces: (selector) => selector({ items: [] }),
      t, remote: undefined, uiWorkspace, sessionId: 'session-child',
    })
  }
  const find = (node, pred, out = []) => {
    if (Array.isArray(node)) { for (const child of node) find(child, pred, out); return out }
    if (!node || typeof node !== 'object') return out
    if (pred(node)) out.push(node)
    if (node.children) find(node.children, pred, out)
    return out
  }
  const origin = { sessionId: 'session-origin-1', title: '原会话任务', generatedAt: '2026-12-28T00:59:45.816Z' }
  const tree = render(rawView(origin))
  const button = find(tree, (n) => n.type === 'button' && n.props.className === 'sh-origin')[0]
  assert.ok(button, '应渲染原会话入口按钮')
  assert.equal(button.props['data-origin-session-id'], 'session-origin-1')
  assert.ok(button.props.title.includes('session-origin-1'))
  button.props.onClick()
  assert.deepEqual(opened, ['session-origin-1'])

  // 普通会话没有 origin：不渲染入口
  const plainTree = render(rawView(null))
  assert.equal(find(plainTree, (n) => n.type === 'button' && n.props.className === 'sh-origin').length, 0)

  // uiWorkspace 不可用时不抛异常，渲染错误提示
  const broken = render(rawView(origin), undefined)
  const failButton = find(broken, (n) => n.type === 'button' && n.props.className === 'sh-origin')[0]
  assert.doesNotThrow(() => failButton.props.onClick())
})
