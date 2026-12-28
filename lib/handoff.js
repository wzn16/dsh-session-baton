/**
 * 会话交接包：从已提交的 DSH 会话事件里做本地、确定性的上下文提炼。
 *
 * 不调用模型、不访问网络、不写文件；同一组事件与时间戳生成的文本相同。
 * 目标不是复制完整日志，而是给新会话一份能立刻接上手的精炼上下文：
 * 原目标、最近诉求、已有压缩摘要、最近助手结论、工作集、错误线索与原会话索引。
 */

export const MARKER_PREFIX = '<!-- session-baton-handoff: '
export const MARKER_SUFFIX = ' -->'

export const DEFAULT_LIMITS = Object.freeze({
  maxFirstIntentChars: 500,
  maxRecentIntents: 3,
  maxRecentIntentChars: 360,
  maxAssistantMessages: 2,
  maxAssistantChars: 1200,
  maxCompactionChars: 2000,
  maxFiles: 18,
  maxFileChars: 140,
  maxCommands: 5,
  maxCommandChars: 220,
  maxErrors: 3,
  maxErrorChars: 240,
})

/** 截断长文本并标明原始长度，避免静默丢信息。 */
export function clip(text, max) {
  const s = String(text ?? '').replace(/\r\n/g, '\n').trim()
  if (s.length <= max) return s
  return `${s.slice(0, max)}…[已截断，原文 ${s.length} 字]`
}

function oneLine(text, max) {
  return clip(String(text ?? '').replace(/\s+/g, ' '), max)
}

function textOfContent(content) {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let out = ''
  for (const block of content) {
    if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      out += block.text
    }
  }
  return out
}

/**
 * 判断一条 user/message 是否是运行时注入的脚手架，而不是人真正输入的话。
 * 注入块可以长达数万字，进入交接包只会淹没真正诉求。
 */
export function isInjectedUserText(text) {
  const t = String(text ?? '').trim()
  if (t === '') return true
  if (t.length > 20000) return true
  const starts = [
    '<system-reminder>',
    '<runtime-memory-file',
    '[MNEMON]',
    'MNEMON RUNTIME MEMORY SNAPSHOT',
    'MNEMON MEMORY SEARCH',
    'MNEMON VIEW TOOLS',
    'MNEMON VIEW ROUTES',
    'Contents of USER.md',
    'Contents of MEMORY.md',
    '这是我们最近的聊天记录',
    '【会话令牌】',
    'Current runtime context',
    'Time sampled while preparing',
    'Browser time zone for this request',
    'Current DSH file policy',
    'Approval policy:',
  ]
  if (starts.some((m) => t.startsWith(m))) return true
  // 兼容被包在其它块里的系统提醒：只有足够长且带明显标记时才过滤，避免误伤正常提及。
  if (t.length > 600 && (t.includes('<system-reminder>') || t.includes('MNEMON RUNTIME MEMORY SNAPSHOT'))) return true
  return false
}

function parseArgs(raw) {
  if (raw && typeof raw === 'object') return raw
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s.startsWith('{') && !s.startsWith('[')) return null
  try {
    return JSON.parse(s)
  } catch {
    return null
  }
}

function pathLike(value) {
  if (typeof value !== 'string') return ''
  const v = value.trim()
  if (v.length < 3 || v.length > 500) return ''
  if (/^https?:\/\//i.test(v)) return ''
  if (v.includes('/.dsh/attachments/')) return ''
  if (v.startsWith('/') || v.startsWith('~/') || v.startsWith('./') || v.startsWith('../')) return v
  // 工作区相对路径：有目录分隔符且末尾像文件名，或带常见扩展名。
  if (v.includes('/') && /[\w.-]+\.[A-Za-z0-9]{1,8}$/.test(v)) return v
  if (/^[\w.@-]+\.(?:mjs|cjs|js|jsx|ts|tsx|json|md|py|yml|yaml|toml|sh|html|css|svg|png)$/i.test(v)) return v
  return ''
}

function addFilePath(target, value) {
  const p = pathLike(value)
  if (p !== '') target.add(p)
}

function extractFilesFromArgs(args, out) {
  if (!args || typeof args !== 'object') return
  for (const key of ['file_path', 'filePath', 'path', 'file', 'filename', 'out', 'target']) {
    if (typeof args[key] === 'string') addFilePath(out, args[key])
  }
  if (Array.isArray(args.files)) {
    for (const item of args.files) {
      if (typeof item === 'string') addFilePath(out, item)
      else if (item && typeof item.path === 'string') addFilePath(out, item.path)
      else if (item && typeof item.file_path === 'string') addFilePath(out, item.file_path)
    }
  }
  if (typeof args.input === 'string' && args.input.includes('*** ')) {
    const re = /^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm
    let m
    while ((m = re.exec(args.input))) addFilePath(out, m[1].trim())
  }
}

/**
 * 扫描已提交事件，提炼交接所需的结构化材料。
 * 只读取事件内容，不修改事件；不把 reasoning 块当作可见结论。
 */
export function summarizeSession(events, header = {}, limits = DEFAULT_LIMITS) {
  const list = Array.isArray(events) ? events : []
  const users = []
  const assistant = []
  const compactions = []
  const calls = new Map()
  const files = new Map()
  const commands = []
  const errors = []
  let title = ''
  let openTurn = false
  let turns = 0
  let updatedAt = 0

  for (let index = 0; index < list.length; index += 1) {
    const event = list[index]
    if (!event || typeof event !== 'object') continue
    const data = event.data && typeof event.data === 'object' ? event.data : {}
    const seq = typeof event.seq === 'number' ? event.seq : index
    if (typeof event.time === 'number' && event.time > updatedAt) updatedAt = event.time

    switch (event.type) {
      case 'session/title': {
        if (typeof data.title === 'string' && data.title.trim() !== '') title = data.title.trim()
        break
      }
      case 'turn/start': {
        openTurn = true
        turns += 1
        break
      }
      case 'turn/end': {
        openTurn = false
        break
      }
      case 'user/message': {
        const text = textOfContent(data.content ?? data.message?.content).trim()
        if (text !== '' && !isInjectedUserText(text)) users.push({ seq, text })
        break
      }
      case 'assistant/message': {
        const content = data.message?.content
        const text = textOfContent(content).trim()
        // 同一消息里带 tool-call 的可见文字只是执行过程的旁白，不是可交接的最终结论。
        const hasToolCall = Array.isArray(content) && content.some((block) => block?.type === 'tool-call')
        if (text !== '' && !hasToolCall) {
          assistant.push({
            seq,
            turn: typeof data.turn === 'number' ? data.turn : 0,
            step: typeof data.step === 'number' ? data.step : 0,
            text,
          })
        }
        break
      }
      case 'tool/call': {
        const call = {
          seq,
          name: typeof data.name === 'string' ? data.name : 'tool',
          args: parseArgs(data.arguments),
          rawArgs: typeof data.arguments === 'string' ? data.arguments : '',
          description: typeof data.description === 'string' ? data.description : '',
          callId: typeof data.callId === 'string' ? data.callId : '',
        }
        if (call.callId !== '') calls.set(call.callId, call)
        const found = new Set()
        extractFilesFromArgs(call.args, found)
        for (const p of found) files.set(p, seq)
        if ((call.name === 'bash' || call.name === 'shell') && call.args && typeof call.args === 'object') {
          const cmd = typeof call.args.command === 'string' ? call.args.command : ''
          if (cmd.trim() !== '') {
            commands.push({
              seq,
              description: typeof call.args.description === 'string' ? call.args.description : call.description,
              command: cmd,
            })
          }
        }
        break
      }
      case 'tool/result': {
        const message = data.message && typeof data.message === 'object' ? data.message : {}
        const callId = typeof message.toolCallId === 'string'
          ? message.toolCallId
          : typeof message.source?.callId === 'string'
            ? message.source.callId
            : typeof data.toolCallId === 'string' ? data.toolCallId : ''
        const isError = message.isError === true || data.isError === true
        if (isError) {
          const text = textOfContent(message.content ?? data.content).trim()
          const call = calls.get(callId)
          errors.push({ seq, tool: call?.name ?? 'tool', text: text || '(工具未返回错误文本)' })
        }
        break
      }
      case 'compaction/summary': {
        const summary = typeof data.summary === 'string' ? data.summary : textOfContent(data.summary)
        if (summary.trim() !== '') compactions.push({ seq, summary: summary.trim() })
        break
      }
      default:
        break
    }
  }

  const firstUser = users[0]
  const recentUsers = users.slice(-limits.maxRecentIntents)
  const recentAssistant = assistant.slice(-limits.maxAssistantMessages)
  const recentCompaction = compactions.length > 0 ? compactions[compactions.length - 1] : null
  const recentCommands = commands.slice(-limits.maxCommands)
  const recentErrors = errors.slice(-limits.maxErrors)
  const recentFiles = [...files.entries()]
    .sort((a, b) => a[1] - b[1])
    .slice(-limits.maxFiles)
    .map(([p]) => p)

  const fallbackTitle = firstUser ? oneLine(firstUser.text, 60) : ''
  return {
    title: title || fallbackTitle || '未命名会话',
    header: {
      id: typeof header.id === 'string' ? header.id : '',
      cwd: typeof header.cwd === 'string' ? header.cwd : '',
      agentPreset: typeof header.agentPreset === 'string' ? header.agentPreset : '',
      createdAt: typeof header.createdAt === 'number' ? header.createdAt : 0,
    },
    eventCount: list.length,
    turns,
    openTurn,
    updatedAt,
    firstUser: firstUser ?? null,
    recentUsers,
    recentAssistant,
    recentCompaction,
    recentFiles,
    recentCommands,
    recentErrors,
  }
}

/** 当前日志是否停在一个尚未收尾的 turn 上（正在跑或异常中断）。 */
export function hasOpenTurn(events) {
  let open = false
  for (const event of events ?? []) {
    if (event?.type === 'turn/start') open = true
    else if (event?.type === 'turn/end') open = false
  }
  return open
}

function markerJson(meta) {
  // JSON 内联进 HTML 注释；转义 -- 防止内容里出现 --> 提前闭合注释。
  return JSON.stringify(meta).replace(/--/g, '-\\u002d')
}

/**
 * 把结构化材料写成交接包 Markdown；首行 HTML 注释携带机器可读元数据。
 */
export function renderHandoff(summary, limits = DEFAULT_LIMITS, now = Date.now()) {
  const s = summary
  const generatedAt = new Date(now).toISOString()
  const meta = {
    v: 1,
    sourceSessionId: s.header.id,
    title: oneLine(s.title, 80),
    cwd: s.header.cwd,
    agentPreset: s.header.agentPreset,
    generatedAt,
    events: s.eventCount,
    turns: s.turns,
  }
  const lines = []
  lines.push(`${MARKER_PREFIX}${markerJson(meta)}${MARKER_SUFFIX}`)
  lines.push('# 会话交接包')
  lines.push('')
  lines.push('> 本地机械提炼的交接上下文，不含模型改写；完整日志仍在原会话，旧会话未被修改。')
  lines.push('')
  lines.push('## 1. 目标与最新诉求')
  lines.push(`- 原会话标题：${oneLine(s.title, 120)}`)
  if (s.header.id) lines.push(`- 原会话 ID：${s.header.id}`)
  if (s.header.cwd) lines.push(`- 工作区：${s.header.cwd}`)
  if (s.header.agentPreset) lines.push(`- 原 Agent 预设：${s.header.agentPreset}`)
  if (!s.firstUser) {
    lines.push('- 未从日志中提炼到真实用户诉求（可能全是运行时注入或会话为空）。')
  } else {
    lines.push(`- 最初诉求：${clip(s.firstUser.text, limits.maxFirstIntentChars).replace(/\n/g, '\n  ')}`)
  }
  if (s.recentUsers.length > 0) {
    lines.push('- 最近诉求（按时间顺序，短回复请结合下文助手结论理解）：')
    for (const u of s.recentUsers) {
      lines.push(`  - ${clip(u.text, limits.maxRecentIntentChars).replace(/\n/g, ' ')}`)
    }
  }
  lines.push('')

  if (s.recentCompaction) {
    lines.push('## 2. 早期上下文（DSH 已有压缩摘要节选）')
    lines.push(clip(s.recentCompaction.summary, limits.maxCompactionChars))
    lines.push('')
  }

  lines.push(`## ${s.recentCompaction ? '3' : '2'}. 最近助手结论（可见回复节选）`)
  if (s.recentAssistant.length === 0) {
    lines.push('（日志中没有可提炼的助手可见文本回复。）')
  } else {
    for (const a of s.recentAssistant) {
      lines.push(`### 第 ${a.turn} 轮 · 第 ${a.step} 步`)
      lines.push(clip(a.text, limits.maxAssistantChars))
      lines.push('')
    }
  }
  lines.push('')

  const workNo = s.recentCompaction ? '4' : '3'
  lines.push(`## ${workNo}. 工作集与运行线索`)
  lines.push('### 涉及的文件 / 路径（按最近触及排序去重）')
  if (s.recentFiles.length === 0) lines.push('- （未捕捉到明确路径）')
  else for (const f of s.recentFiles) lines.push(`- \`${oneLine(f, limits.maxFileChars)}\``)
  lines.push('')
  lines.push('### 最近的命令调用')
  if (s.recentCommands.length === 0) lines.push('- （未捕捉到命令）')
  else {
    for (const c of s.recentCommands) {
      const desc = c.description ? `${oneLine(c.description, 80)}：` : ''
      lines.push(`- ${desc}\`${oneLine(c.command, limits.maxCommandChars).replace(/`/g, 'ˋ')}\``)
    }
  }
  lines.push('')
  lines.push('### 失败的工具调用')
  if (s.recentErrors.length === 0) lines.push('- （日志中未见标记为错误工具结果）')
  else {
    for (const e of s.recentErrors) {
      lines.push(`- ${e.tool}：${oneLine(e.text, limits.maxErrorChars)}`)
    }
  }
  lines.push('')

  const tailNo = Number(workNo) + 1
  lines.push(`## ${tailNo}. 使用说明`)
  lines.push('- 这是原会话的节选交接，不是完整逐字记录；需要核对原文时回到上面的原会话 ID 查看。')
  lines.push('- 先依据「最近诉求」和「最近助手结论」向用户确认要接续的目标与下一步，再开始动手；不要重做已确认完成的部分，也不要编造未列出的决定。')
  lines.push(`- 交接生成时间：${generatedAt}（原会话共 ${s.eventCount} 条持久化事件，${s.turns} 个已开始 turn）。`)
  return lines.join('\n')
}

/**
 * 一步生成交接包。
 * @param {object} header - 会话头（id/cwd/agentPreset/createdAt）
 * @param {readonly object[]} events - 已提交事件快照
 * @param {{limits?: object, now?: number}} [options]
 */
export function buildHandoff(header, events, options = {}) {
  const limits = { ...DEFAULT_LIMITS, ...(options.limits ?? {}) }
  const summary = summarizeSession(events, header, limits)
  return renderHandoff(summary, limits, options.now ?? Date.now())
}

/** 仅供测试与调试：取回交接包首行携带的元数据。 */
export function parseHandoffEnvelope(text) {
  const firstLine = String(text ?? '').split('\n', 1)[0]
  if (!firstLine.startsWith(MARKER_PREFIX) || !firstLine.endsWith(MARKER_SUFFIX)) return null
  try {
    return JSON.parse(firstLine.slice(MARKER_PREFIX.length, firstLine.length - MARKER_SUFFIX.length))
  } catch {
    return null
  }
}

/**
 * 在新会话的首条用户消息里找交接包信封：交接包会被前后包上 prompt 引导语，
 * 所以信封不一定在整条消息的第一行。只认第一处成对的 marker，解析失败返回 null。
 */
export function findHandoffEnvelope(text) {
  const value = typeof text === 'string' ? text : ''
  const start = value.indexOf(MARKER_PREFIX)
  if (start < 0) return null
  const end = value.indexOf(MARKER_SUFFIX, start + MARKER_PREFIX.length)
  if (end < 0) return null
  const line = `${value.slice(start, end)}${MARKER_SUFFIX}`
  return parseHandoffEnvelope(line)
}
