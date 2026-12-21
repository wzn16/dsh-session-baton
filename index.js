/**
 * dsh-session-health / 宿主半。
 *
 * 1. 注册 `sessionHealth` 投影：每条已提交的会话事件只做一次字节数与条数累加，
 *    再由 DSH 投影通道推给 Client。只读日志、不轮询文件，也不写会话。
 * 2. 注册 `/session-health-handoff` 命令：把当前会话的已提交事件提炼成精炼交接包，
 *    返回给浮层里的「带着上下文开新会话」按钮。命令本身不建会话、不调用模型。
 */

import { createHealthProjection, normalizeConfig } from './lib/health.js'
import { buildHandoff, hasOpenTurn } from './lib/handoff.js'

export const name = 'session-health'
export const inject = ['sessionProjections', 'commands']

/**
 * @param {any} ctx - Cordis 上下文
 * @param {unknown} config - 阈值配置（可省略）
 */
export async function apply(ctx, config = {}) {
  const { thresholds, warnings } = normalizeConfig(config)
  for (const warning of warnings) {
    const logger = ctx.logger || ctx.get?.('logger')
    if (typeof logger?.warn === 'function') logger.warn(`[session-health] ${warning}`)
  }
  await ctx.sessionProjections.register(createHealthProjection(thresholds))

  ctx.commands.register({
    name: 'session-health-handoff',
    description: '把当前会话提炼成精炼交接包（本地只读，不调用模型，不创建会话）',
    recordInput: false,
    handler: async (invocation) => {
      const session = invocation?.agent?.session
      if (!session || typeof session.readEvents !== 'function') {
        return { kind: 'error', text: 'E_NO_SESSION' }
      }
      try {
        // 半开区间默认取整段已提交日志；运行中的 token 尚未提交，不会被误抓。
        const events = await session.readEvents()
        if (hasOpenTurn(events)) return { kind: 'error', text: 'E_TURN_OPEN' }
        const text = buildHandoff(session.header ?? {}, events)
        if (typeof text !== 'string' || text.trim() === '') return { kind: 'error', text: 'E_EMPTY_HANDOFF' }
        return { kind: 'success', text }
      } catch (error) {
        const reason = error && typeof error.message === 'string' ? error.message : String(error)
        return { kind: 'error', text: `E_HANDOFF_FAILED:${reason}` }
      }
    },
  })
}
