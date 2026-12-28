/**
 * dsh-session-baton / 客户端半。
 *
 * 顶部右侧工具区的一枚紧凑胶囊 + 点开后的详情浮层。数据全部来自宿主
 * `sessionBaton` 投影；Client 不读日志、不自己数事件、不写 DOM。
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-baton',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useRef, useEffect, useCallback, useId } = React

    const NS = 'dsh-session-baton'
    const BYTES_PER_MB = 1_000_000

    const ZH = {
      'badge.safe': '安全',
      'badge.gray': '灰色',
      'badge.danger': '危险',
      'badge.smooth': '流畅',
      'badge.unavailable': '暂不可用',
      'unavailable': '会话健康度暂不可用，正在等待会话数据',
      'zone.safe': '安全区',
      'zone.gray': '灰色区',
      'zone.danger': '危险区',
      'zone.smooth': '已确认流畅',
      'advice.safe': '无感，放心用',
      'advice.gray': '进入提醒区：切换若仍流畅可以继续用，变慢就收尾交接',
      'advice.danger': '渲染内存可能涨到数 GB、明显卡顿——\n立即交接开新会话',
      'advice.smooth': '当前体感流畅，可以继续用；规模明显增长时会重新评估',
      'advice.lag': '你已反馈有点卡顿——立即交接开新会话，不要等规模到危险线',
      'feedback.label': '实际体感',
      'feedback.smooth': '当前仍流畅',
      'feedback.lag': '已经有点卡',
      'panel.title': '会话健康度',
      'panel.close': '关闭会话健康度',
      'metric.size': '会话体量（解压后）',
      'metric.events': '事件条数',
      'metric.context': '上下文窗口',
      'context.caption': '安全 < {safe}% · 灰色 {safe}–{red}% · 危险 > {red}%',
      'context.unavailable': '尚无请求用量数据；发一条消息后再看',
      'driver.context': '当前由上下文窗口占比决定档位',
      'driver.multi': '多项指标共同决定当前档位',
      'distance.context.safe': '上下文距灰色区还有 {n} 个百分点',
      'distance.context.gray': '上下文距危险区还有 {n} 个百分点',
      'summary.context': '上下文窗口：{value}（{used} / {window} tokens）· {zone}',
      'tooltip.context': '{zone} · 会话体量 {size}（解压后）· {events} 条事件 · 上下文 {percent}% · {advice}',
      'size.caption': '安全 < {safe} MB · 灰色 {safe}–{red} MB · 危险 > {red} MB',
      'events.caption': '安全 < {safe} · 灰色 {safe}–{red} · 危险 > {red}',
      'driver.size': '当前由会话体量决定档位',
      'driver.events': '当前由事件数决定档位',
      'driver.both': '两项共同决定当前档位',
      'driver.smooth': '已按你的体感反馈暂缓规模提醒',
      'driver.lag': '已按你的体感反馈判为危险区',
      'distance.safe': '距灰色区还有 {size} / {events} 条事件',
      'distance.gray': '距危险区还有 {size} / {events} 条事件',
      'distance.danger': '已进入危险区，建议先交接再开新会话',
      'distance.smooth': '规模再增长约 20%（或进入危险区）时会重新提醒',
      'distance.smooth.danger': '你已确认当前仍流畅；规模再增长约 20% 时会重新评估',
      'distance.lag': '体感已经变慢，建议立即交接',
      'stats.line': '{turns} 轮 · {steps} 个执行步',
      'disclaimer': '按会话日志规模估算，不代表实时内存',
      'copy.action': '复制摘要',
      'copy.done': '已复制',
      'copy.failed': '复制失败，请重试',
      'handoff.action': '开启新会话',
      'handoff.tooltip': '把当前会话提炼成精简交接包，新建并打开一个带上下文的新会话；旧会话保留不动',
      'handoff.packing': '整理上下文…',
      'handoff.creating': '开启新会话…',
      'handoff.prompting': '投递上下文…',
      'handoff.opening': '正在打开…',
      'handoff.openAgain': '打开新会话',
      'handoff.retry': '重试',
      'handoff.retryPrompt': '重试投递上下文',
      'handoff.orphan': '新会话已建好，但上下文投递失败；点按钮只重试投递，不会重复建会话',
      'handoff.createdNotOpened': '新会话已建好（{id}），可在左侧会话列表打开',
      'handoff.error': '交接失败：{reason}',
      'handoff.waitTurn': '这一轮还没收尾，等回复完成后再交接',
      'handoff.unavailable': '当前环境没有可用的会话遥控接口',
      'handoff.noContent': '没有提炼到可交接的内容',
      'handoff.noSession': '无法读取当前会话日志',
      'handoff.newTitle': '交接 · {title}',
      'handoff.defaultTitle': '交接的新会话',
      'handoff.prompt.intro': '你正在接续一个已有会话。下面是上一个会话生成的交接包；请把它当作当前工作的上下文，不要从头重做。',
      'handoff.prompt.outro': '请先简短复述：你接上的目标、当前进度和下一步准备做什么；如有不明确或冲突，先向我确认，再开始。',
      'tooltip': '{zone} · 会话体量 {size}（解压后）· {events} 条事件 · {advice}',
      'summary.title': '会话健康度：{zone}',
      'summary.advice': '{advice}',
      'summary.size': '会话体量（解压后）：{value} · {zone}',
      'summary.events': '事件条数：{value} · {zone}',
      'summary.stats': '对话规模：{turns} 轮 · {steps} 个执行步',
      'summary.disclaimer': '（按会话日志规模估算，不代表实时内存）',
      'settings.open': '阈值设置',
      'settings.close': '收起设置',
      'settings.size': '会话体量（MB）',
      'settings.events': '事件条数',
      'settings.context': '上下文占比（%）',
      'settings.gray': '灰色',
      'settings.red': '危险',
      'settings.save': '保存',
      'settings.reset': '恢复默认',
      'settings.cancel': '取消',
      'settings.invalid': '阈值无效：需 0 < 灰 < 红，且上下文红 ≤ 100',
      'settings.note': '仅本机生效（localStorage）；恢复默认回到插件默认阈值',
      'origin.entry': '原会话 · {title}',
      'origin.untitled': '未命名原会话',
      'origin.tooltip': '回到原会话：{title}（{id}）',
      'origin.openError': '无法打开原会话（可能已删除或归档）',
    }

    const EN = {
      'badge.safe': 'Safe',
      'badge.gray': 'Gray',
      'badge.danger': 'Danger',
      'badge.smooth': 'Smooth',
      'badge.unavailable': 'n/a',
      'unavailable': 'Session health is temporarily unavailable while waiting for session data',
      'zone.safe': 'Safe zone',
      'zone.gray': 'Gray zone',
      'zone.danger': 'Danger zone',
      'zone.smooth': 'Confirmed smooth',
      'advice.safe': 'No noticeable slowdown; use it with confidence.',
      'advice.gray': 'This session is in the reminder zone. Keep going if switching still feels smooth; hand off once it slows down.',
      'advice.danger': 'Rendering memory may reach several GB and lag noticeably —\nhand off and open a new session now.',
      'advice.smooth': 'Feels smooth right now, so you can keep going. I will re-check after the session grows noticeably.',
      'advice.lag': 'You reported some lag — hand off and open a new session now instead of waiting for the danger line.',
      'feedback.label': 'How does it feel?',
      'feedback.smooth': 'Still smooth',
      'feedback.lag': 'A bit laggy',
      'panel.title': 'Session health',
      'panel.close': 'Close session health',
      'metric.size': 'Session size (decompressed)',
      'metric.events': 'Event count',
      'metric.context': 'Context window',
      'context.caption': 'Safe < {safe}% · Gray {safe}–{red}% · Danger > {red}%',
      'context.unavailable': 'No request usage yet — check again after sending a message',
      'driver.context': 'Context window occupancy sets the current zone',
      'driver.multi': 'Several metrics set the current zone',
      'distance.context.safe': '{n} percentage points of context until the gray zone',
      'distance.context.gray': '{n} percentage points of context until the danger zone',
      'summary.context': 'Context window: {value} ({used} / {window} tokens) · {zone}',
      'tooltip.context': '{zone} · Session size {size} (decompressed) · {events} events · context {percent}% · {advice}',
      'size.caption': 'Safe < {safe} MB · Gray {safe}–{red} MB · Danger > {red} MB',
      'events.caption': 'Safe < {safe} · Gray {safe}–{red} · Danger > {red}',
      'driver.size': 'Session size sets the current zone',
      'driver.events': 'Event count sets the current zone',
      'driver.both': 'Both metrics set the current zone',
      'driver.smooth': 'Size reminder paused by your smoothness feedback',
      'driver.lag': 'Marked danger by your smoothness feedback',
      'distance.safe': '{size} / {events} events until the gray zone',
      'distance.gray': '{size} / {events} events until the danger zone',
      'distance.danger': 'Danger zone reached — hand off before opening a new session',
      'distance.smooth': 'I will re-check after about 20% more growth, or immediately at the danger line.',
      'distance.smooth.danger': 'You confirmed it still feels smooth; I will re-check after about 20% more growth.',
      'distance.lag': 'It already feels slow — hand off now.',
      'stats.line': '{turns} turns · {steps} steps',
      'disclaimer': 'Estimated from session log size; not live memory use',
      'copy.action': 'Copy summary',
      'copy.done': 'Copied',
      'copy.failed': 'Copy failed, please retry',
      'handoff.action': 'Open new session',
      'handoff.tooltip': 'Distill this session into a compact handoff, then create and open a fresh session with that context; the old session stays untouched',
      'handoff.packing': 'Packing context…',
      'handoff.creating': 'Creating session…',
      'handoff.prompting': 'Delivering context…',
      'handoff.opening': 'Opening…',
      'handoff.openAgain': 'Open new session',
      'handoff.retry': 'Retry',
      'handoff.retryPrompt': 'Retry delivery',
      'handoff.orphan': 'The new session exists, but delivering its context failed. Retry only the delivery; no duplicate session will be created.',
      'handoff.createdNotOpened': 'New session created ({id}); open it from the sidebar.',
      'handoff.error': 'Handoff failed: {reason}',
      'handoff.waitTurn': 'This turn has not finished yet. Wait for the reply to complete before handing off.',
      'handoff.unavailable': 'The session remote interface is unavailable',
      'handoff.noContent': 'No context could be extracted for handoff',
      'handoff.noSession': 'Could not read the current session log',
      'handoff.newTitle': 'Handoff · {title}',
      'handoff.defaultTitle': 'Handoff session',
      'handoff.prompt.intro': 'You are continuing work from an earlier session. The handoff below was distilled from that session; treat it as the current working context and do not restart from scratch.',
      'handoff.prompt.outro': 'First briefly restate the goal you picked up, current progress, and what you plan to do next. If anything is unclear or conflicts, confirm with me before acting.',
      'tooltip': '{zone} · Session size {size} (decompressed) · {events} events · {advice}',
      'summary.title': 'Session health: {zone}',
      'summary.advice': '{advice}',
      'summary.size': 'Session size (decompressed): {value} · {zone}',
      'summary.events': 'Event count: {value} · {zone}',
      'summary.stats': 'Conversation: {turns} turns · {steps} steps',
      'summary.disclaimer': '(Estimated from session log size; not live memory use)',
      'settings.open': 'Thresholds',
      'settings.close': 'Hide thresholds',
      'settings.size': 'Session size (MB)',
      'settings.events': 'Event count',
      'settings.context': 'Context (%)',
      'settings.gray': 'gray',
      'settings.red': 'danger',
      'settings.save': 'Save',
      'settings.reset': 'Reset to defaults',
      'settings.cancel': 'Cancel',
      'settings.invalid': 'Invalid thresholds: need 0 < gray < red, and context red ≤ 100',
      'settings.note': 'Saved locally (localStorage); reset returns to the plugin defaults',
      'origin.entry': 'Origin · {title}',
      'origin.untitled': 'Untitled origin session',
      'origin.tooltip': 'Back to the origin session: {title} ({id})',
      'origin.openError': 'Couldn’t open the origin session — it may have been deleted or archived',
    }

    const STYLE = `
.sh-root { display: inline-flex; align-items: center; gap: 6px; flex: none; }
.sh-origin {
  display: inline-flex; align-items: center; gap: 4px; flex: none;
  height: 24px; max-width: 230px; box-sizing: border-box; padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font-family: inherit; font-size: 12px; line-height: 22px; white-space: nowrap; cursor: pointer;
  transition: background-color 160ms cubic-bezier(.22,1,.36,1), border-color 160ms cubic-bezier(.22,1,.36,1);
}
.sh-origin:hover { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-brand-primary); }
.sh-origin-arrow { flex: none; color: var(--dsw-alias-brand-primary); font-size: 12px; }
.sh-origin-title { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.sh-origin-error { max-width: 200px; font-size: 11px; color: var(--dsw-alias-state-error-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sh-root.sh-level-safe, .sh-panel.sh-level-safe { --sh-state: var(--dsw-alias-state-success-primary); }
.sh-root.sh-level-gray, .sh-panel.sh-level-gray { --sh-state: var(--dsw-alias-state-warn-primary); }
.sh-root.sh-level-danger, .sh-panel.sh-level-danger { --sh-state: var(--dsw-alias-state-error-primary); }

.sh-trigger {
  display: inline-flex; align-items: center; gap: 6px; flex: none;
  height: 24px; padding: 0 9px; box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font-family: inherit; font-size: 12px; font-weight: 500; line-height: 1;
  white-space: nowrap; cursor: pointer; user-select: none;
  transition: background-color 160ms cubic-bezier(.22,1,.36,1), border-color 160ms cubic-bezier(.22,1,.36,1);
}
.sh-trigger:hover, .sh-trigger[aria-expanded='true'] { background: var(--dsw-alias-bg-layer-2); }
.sh-trigger[aria-expanded='true'] { border-color: var(--dsw-alias-border-l2); }
.sh-root.sh-level-gray .sh-trigger, .sh-root.sh-level-danger .sh-trigger {
  border-color: color-mix(in srgb, var(--sh-state) 42%, var(--dsw-alias-border-l1));
  background: color-mix(in srgb, var(--sh-state) 9%, var(--dsw-alias-bg-layer-1));
}
.sh-root.sh-level-gray .sh-trigger:hover, .sh-root.sh-level-gray .sh-trigger[aria-expanded='true'],
.sh-root.sh-level-danger .sh-trigger:hover, .sh-root.sh-level-danger .sh-trigger[aria-expanded='true'] {
  background: color-mix(in srgb, var(--sh-state) 16%, var(--dsw-alias-bg-layer-2));
}
.sh-trigger:focus-visible, .sh-copy:focus-visible, .sh-handoff:focus-visible, .sh-feedback-btn:focus-visible, .sh-close:focus-visible {
  outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px;
}
.sh-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: var(--sh-state); }
.sh-unavailable { --sh-state: var(--dsw-alias-state-idle-primary); cursor: default; }
.sh-sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

.sh-panel {
  position: fixed; z-index: 1100; box-sizing: border-box;
  width: min(336px, calc(100vw - 24px)); max-height: calc(100dvh - 24px);
  overflow-x: hidden; overflow-y: auto; padding: 14px 16px 14px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px;
  background: var(--dsw-specific-menu, var(--dsw-alias-bg-layer-2)); color: var(--dsw-alias-label-primary);
  backdrop-filter: var(--dsw-menu-backdrop-filter, blur(16px));
  -webkit-backdrop-filter: var(--dsw-menu-backdrop-filter, blur(16px));
  box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.24));
  font-family: inherit; font-size: 12px; line-height: 1.5; text-align: left;
  outline: none;
}
.sh-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.sh-eyebrow { font-size: 11px; font-weight: 500; color: var(--dsw-alias-label-secondary); letter-spacing: 0.02em; }
.sh-close {
  display: inline-flex; align-items: center; justify-content: center;
  width: 24px; height: 24px; margin: -3px -4px -3px 0; padding: 0;
  border: 0; border-radius: 6px; background: transparent;
  color: var(--dsw-alias-label-secondary); font: inherit; font-size: 17px; line-height: 1;
  cursor: pointer;
}
.sh-close:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sh-status { display: flex; align-items: center; gap: 8px; }
.sh-status-dot { width: 10px; height: 10px; border-radius: 50%; flex: none; background: var(--sh-state); }
.sh-zone { font-size: 18px; font-weight: 650; line-height: 24px; letter-spacing: -0.01em; color: var(--dsw-alias-label-primary); }
.sh-advice { margin-top: 4px; font-size: 13px; line-height: 20px; font-weight: 500; color: var(--dsw-alias-label-primary); white-space: pre-line; }
.sh-driver { margin-top: 5px; font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-primary); }

.sh-metrics { display: grid; gap: 12px; margin-top: 14px; }
.sh-metric-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.sh-metric-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sh-metric-figure { display: inline-flex; align-items: baseline; gap: 7px; flex: none; }
.sh-metric-value { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
.sh-metric-zone { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.sh-metric-zone.sh-level-safe { --sh-state: var(--dsw-alias-state-success-primary); }
.sh-metric-zone.sh-level-gray { --sh-state: var(--dsw-alias-state-warn-primary); }
.sh-metric-zone.sh-level-danger { --sh-state: var(--dsw-alias-state-error-primary); }
.sh-mini-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--sh-state); display: inline-block; }
.sh-tone-safe { --sh-marker-color: var(--dsw-alias-state-success-primary); }
.sh-tone-gray { --sh-marker-color: var(--dsw-alias-state-warn-primary); }
.sh-tone-danger { --sh-marker-color: var(--dsw-alias-state-error-primary); }
.sh-track { position: relative; display: flex; height: 6px; margin-top: 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
.sh-seg { display: block; height: 6px; flex: none; opacity: 0.62; }
.sh-seg:first-child { border-radius: 999px 0 0 999px; }
.sh-seg:last-of-type { border-radius: 0 999px 999px 0; }
.sh-seg-safe { background: var(--dsw-alias-state-success-primary); }
.sh-seg-gray { background: var(--dsw-alias-state-warn-primary); }
.sh-seg-danger { background: var(--dsw-alias-state-error-primary); }
.sh-marker {
  position: absolute; top: 50%; width: 10px; height: 10px; box-sizing: border-box;
  border-radius: 50%; background: var(--sh-marker-color, var(--sh-state));
  border: 2px solid var(--dsw-alias-bg-overlay);
  box-shadow: 0 0 0 1px var(--dsw-alias-border-l2);
  transform: translate(-50%, -50%);
  transition: left 160ms cubic-bezier(.22,1,.36,1);
}
.sh-caption { margin-top: 5px; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }

.sh-distance {
  margin-top: 13px; padding: 7px 10px; border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1);
  font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums;
}
.sh-feedback { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.sh-feedback-label { margin-right: 2px; font-size: 11px; line-height: 24px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.sh-feedback-btn {
  height: 24px; padding: 0 9px; box-sizing: border-box;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px;
  background: transparent; color: var(--dsw-alias-label-secondary);
  font-family: inherit; font-size: 11px; font-weight: 500; line-height: 22px;
  white-space: nowrap; cursor: pointer;
  transition: background-color 160ms cubic-bezier(.22,1,.36,1), border-color 160ms cubic-bezier(.22,1,.36,1), color 160ms cubic-bezier(.22,1,.36,1);
}
.sh-feedback-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.sh-feedback-smooth[aria-pressed='true'] {
  border-color: var(--dsw-alias-state-success-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 16%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}
.sh-feedback-lag[aria-pressed='true'] {
  border-color: var(--dsw-alias-state-error-primary);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 16%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
}
.sh-stats { margin-top: 7px; font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.sh-foot { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.sh-disclaimer { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.sh-actions { display: flex; align-items: center; gap: 8px; }
.sh-copy {
  flex: none; height: 30px; box-sizing: border-box; padding: 0 11px;
  border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary);
  font-family: inherit; font-size: 12px; font-weight: 500; line-height: 28px;
  cursor: pointer; white-space: nowrap;
  transition: background-color 160ms cubic-bezier(.22,1,.36,1), border-color 160ms cubic-bezier(.22,1,.36,1);
}
.sh-copy:hover { background: var(--dsw-alias-bg-layer-2); }
.sh-copy[data-state='failed'] { border-color: var(--dsw-alias-state-error-primary); }
.sh-handoff {
  flex: 1 1 auto; min-width: 0; height: 30px; box-sizing: border-box; padding: 0 11px;
  border: 1px solid var(--dsw-alias-brand-primary); border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-1));
  color: var(--dsw-alias-label-primary);
  font-family: inherit; font-size: 12px; font-weight: 600; line-height: 28px;
  cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  transition: background-color 160ms cubic-bezier(.22,1,.36,1), border-color 160ms cubic-bezier(.22,1,.36,1), opacity 160ms cubic-bezier(.22,1,.36,1);
}
.sh-handoff:hover:not(:disabled) {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, var(--dsw-alias-bg-layer-2));
}
.sh-handoff:disabled { opacity: 0.7; cursor: default; }
.sh-handoff-note { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
.sh-handoff-note[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }

@media (prefers-reduced-motion: reduce) {
  .sh-trigger, .sh-marker, .sh-copy, .sh-handoff, .sh-feedback-btn { transition: none; }
}
.sh-settings-toggle { margin-top: 6px; }
.sh-link { border: none; background: none; padding: 0; font: inherit; font-size: 11px; color: var(--dsw-alias-label-secondary); text-decoration: underline; cursor: pointer; }
.sh-link:hover { color: var(--dsw-alias-label-primary); }
.sh-settings { margin-top: 8px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; display: grid; gap: 6px; }
.sh-set-row { display: flex; align-items: center; gap: 6px; }
.sh-set-label { flex: 1 1 auto; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sh-set-input { width: 58px; box-sizing: border-box; padding: 2px 4px; border-radius: 5px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 11px; font-variant-numeric: tabular-nums; }
.sh-set-sep { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sh-set-error { font-size: 11px; color: var(--dsw-alias-state-error-primary); }
.sh-set-actions { display: flex; gap: 6px; margin-top: 2px; }
.sh-set-btn { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border-radius: 6px; padding: 2px 8px; font-size: 11px; cursor: pointer; }
.sh-set-note { font-size: 11px; color: var(--dsw-alias-label-secondary); }
`

    function formatMb(bytes) {
      return `${(bytes / BYTES_PER_MB).toFixed(2)} MB`
    }

    function formatThreshold(n) {
      if (Number.isInteger(n)) return String(n)
      return String(Number(n.toFixed(3)))
    }

    function formatInt(n) {
      return Math.round(n).toLocaleString('en-US')
    }

    function formatTokens(n) {
      if (!Number.isFinite(n) || n < 0) return '0'
      if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
      if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
      return String(Math.round(n))
    }

    const HANDOFF_MARKER_PREFIX = '<!-- session-baton-handoff: '
    const HANDOFF_MARKER_SUFFIX = ' -->'

    function parseHandoffMeta(text) {
      const firstLine = String(text || '').split('\n', 1)[0]
      if (!firstLine.startsWith(HANDOFF_MARKER_PREFIX) || !firstLine.endsWith(HANDOFF_MARKER_SUFFIX)) return null
      try {
        const value = JSON.parse(firstLine.slice(HANDOFF_MARKER_PREFIX.length, firstLine.length - HANDOFF_MARKER_SUFFIX.length))
        return value && typeof value === 'object' ? value : null
      } catch (_error) {
        return null
      }
    }

    function randomId() {
      try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
      } catch (_error) {
        // 退到时间戳 + 随机数
      }
      return `${Date.now()}-${Math.random().toString(16).slice(2)}`
    }

    function unwrapRemote(result) {
      if (result && typeof result === 'object' && result.ok === false) {
        const error = result.error || {}
        const failure = new Error(error.message || error.code || 'remote call failed')
        failure.code = error.code || 'E_REMOTE'
        throw failure
      }
      if (!result || typeof result !== 'object') throw new Error('empty remote response')
      return result.value
    }

    function readHandoffFromExecution(execution) {
      const result = execution && execution.result
      if (!result || result.kind !== 'success' || typeof result.text !== 'string' || result.text.trim() === '') {
        const raw = result && typeof result.text === 'string' ? result.text : 'E_HANDOFF_FAILED'
        const failure = new Error(raw)
        failure.code = raw.split(':')[0]
        throw failure
      }
      return result.text
    }

    function localizeHandoffError(error, t) {
      const raw = error && typeof error.message === 'string' ? error.message : String(error || '')
      const code = error && typeof error.code === 'string' ? error.code : raw.split(':')[0]
      if (code === 'E_TURN_OPEN' || raw.includes('E_TURN_OPEN')) return t('handoff.waitTurn')
      if (code === 'E_NO_SESSION' || raw.includes('E_NO_SESSION')) return t('handoff.noSession')
      if (code === 'E_EMPTY_HANDOFF' || raw.includes('E_EMPTY_HANDOFF')) return t('handoff.noContent')
      if (raw.startsWith('E_HANDOFF_FAILED:')) return raw.slice('E_HANDOFF_FAILED:'.length)
      return raw || t('handoff.noContent')
    }

    function buildHandoffPrompt(handoffText, t) {
      return [t('handoff.prompt.intro'), '', handoffText, '', t('handoff.prompt.outro')].join('\n')
    }

    const FEEDBACK_GROWTH = 0.2
    const FEEDBACK_KEY_PREFIX = 'dsh-session-baton.feedback.'
    const EMPTY_ITEMS = Object.freeze([])
    const THRESHOLDS_KEY = 'dsh-session-baton.thresholds'

    /** 校验并规整本机阈值覆盖（localStorage）；非法返回 null（回退宿主默认阈值）。 */
    function sanitizeThresholds(raw) {
      if (!raw || typeof raw !== 'object') return null
      const pair = (p, max) => p && Number.isFinite(p.gray) && Number.isFinite(p.red)
        && p.gray > 0 && p.red > p.gray && p.red <= max
      const sizeMb = raw.sizeMb
      const events = raw.events
      const context = raw.context
      if (!pair(sizeMb, Number.MAX_SAFE_INTEGER) || !pair(events, Number.MAX_SAFE_INTEGER) || !pair(context, 100)) return null
      return {
        sizeMb: { gray: sizeMb.gray, red: sizeMb.red },
        events: { gray: events.gray, red: events.red },
        context: { gray: context.gray, red: context.red },
      }
    }

    function readThresholdOverrides() {
      try {
        const raw = localStorage.getItem(THRESHOLDS_KEY)
        if (!raw) return null
        return sanitizeThresholds(JSON.parse(raw))
      } catch (_error) {
        return null
      }
    }

    /** 用本机阈值覆盖重算体量/事件两维（上下文维随后由 mergeContextZone 用覆盖后的阈值算）。 */
    function applyThresholdOverrides(view, overrides) {
      if (!view || !overrides) return view
      const sizeLevel = view.bytes < overrides.sizeMb.gray * BYTES_PER_MB ? 'safe'
        : view.bytes <= overrides.sizeMb.red * BYTES_PER_MB ? 'gray' : 'danger'
      const eventLevel = view.events < overrides.events.gray ? 'safe'
        : view.events <= overrides.events.red ? 'gray' : 'danger'
      const level = LEVEL_RANK[sizeLevel] >= LEVEL_RANK[eventLevel] ? sizeLevel : eventLevel
      const drivers = []
      if (sizeLevel === level) drivers.push('size')
      if (eventLevel === level) drivers.push('events')
      return { ...view, thresholds: overrides, sizeLevel, eventLevel, level, drivers }
    }

    function feedbackStorageKey(sessionId) {
      return `${FEEDBACK_KEY_PREFIX}${sessionId}`
    }

    function readFeedback(sessionId) {
      if (!sessionId) return null
      try {
        const raw = localStorage.getItem(feedbackStorageKey(sessionId))
        if (!raw) return null
        const value = JSON.parse(raw)
        if (!value || typeof value !== 'object') return null
        if (value.kind !== 'smooth' && value.kind !== 'laggy') return null
        return value
      } catch (_error) {
        return null
      }
    }

    const LEVEL_RANK = { safe: 0, gray: 1, danger: 2 }

    /**
     * 从 DSH 内置 contextPressure 投影读上下文窗口占用百分比，口径同头部计量条：
     * 分子优先 projectedTokens（推算下一次请求的占用），退回 pressureTokens；分母 contextWindow。
     */
    function contextOccupancy(pressure) {
      if (!pressure || typeof pressure !== 'object') return null
      const windowSize = pressure.contextWindow
      const used = pressure.projectedTokens !== undefined ? pressure.projectedTokens : pressure.pressureTokens
      if (!Number.isFinite(windowSize) || windowSize <= 0) return null
      if (!Number.isFinite(used) || used < 0) return null
      return { percent: Math.min(100, Math.round((used / windowSize) * 100)), used, window: windowSize }
    }

    /**
     * 把上下文窗口占比并成第三维：体量 / 事件数 / 上下文 取更严的一档。
     * 尚无用量数据时上下文维按 safe 处理，不影响其它两维。
     */
    function mergeContextZone(view, context) {
      if (!view) return view
      const contextThresholds = view.thresholds && view.thresholds.context
      const known = Boolean(context) && Number.isFinite(context.percent) && contextThresholds
        && Number.isFinite(contextThresholds.gray) && Number.isFinite(contextThresholds.red)
      const contextLevel = !known
        ? 'safe'
        : context.percent < contextThresholds.gray
          ? 'safe'
          : context.percent <= contextThresholds.red ? 'gray' : 'danger'
      const level = LEVEL_RANK[contextLevel] > LEVEL_RANK[view.level] ? contextLevel : view.level
      const drivers = []
      if (view.sizeLevel === level) drivers.push('size')
      if (view.eventLevel === level) drivers.push('events')
      if (contextLevel === level) drivers.push('context')
      return {
        ...view,
        level,
        drivers,
        contextLevel,
        contextPercent: known ? context.percent : null,
        contextUsed: known ? context.used : null,
        contextWindow: known ? context.window : null,
      }
    }

    /**
     * “仍流畅”只在本会话仍处原始灰色区且规模没有明显增长时生效；
     * 事件数或体量任一达到确认时的 120%，或原始档位进入危险区，就重新提醒。
     */
    function smoothFeedbackValid(view, feedback) {
      if (!feedback || feedback.kind !== 'smooth') return false
      if (!view || typeof view.bytes !== 'number' || typeof view.events !== 'number') return false
      if (!Number.isFinite(feedback.bytes) || !Number.isFinite(feedback.events)) return false
      const bytesLimit = Math.ceil(feedback.bytes * (1 + FEEDBACK_GROWTH))
      const eventsLimit = Math.max(feedback.events + 1, Math.ceil(feedback.events * (1 + FEEDBACK_GROWTH)))
      if (!(view.bytes < bytesLimit && view.events < eventsLimit)) return false
      // 上下文占比同样按约 20% 的涨幅复评：涨过确认时的 120% 就重新提醒。
      if (Number.isFinite(feedback.contextPercent) && Number.isFinite(view.contextPercent)) {
        const contextLimit = Math.max(feedback.contextPercent + 1, Math.ceil(feedback.contextPercent * (1 + FEEDBACK_GROWTH)))
        if (view.contextPercent >= contextLimit) return false
      }
      return true
    }

    /**
     * 把原始规模档位与用户体感反馈合成为界面显示的健康度。
     * 反馈只在原始灰色区生效：仍流畅 → 安全区（显示“流畅”）；有点卡 → 危险区。
     */
    function resolveEffectiveHealth(view, feedback) {
      const raw = view && view.level
      // 灰色区与危险区都可以用体感校准：数字说“危险”但你感觉不卡时，也能说“当前仍流畅”。
      if (!view || (raw !== 'gray' && raw !== 'danger') || !feedback || typeof feedback !== 'object') {
        return { level: raw, mode: 'raw', feedbackActive: false }
      }
      if (feedback.kind === 'laggy') return { level: 'danger', mode: 'laggy', feedbackActive: true }
      if (feedback.kind === 'smooth' && smoothFeedbackValid(view, feedback)) {
        return { level: 'safe', mode: 'smooth', feedbackActive: true }
      }
      return { level: raw, mode: 'raw', feedbackActive: false }
    }

    /**
     * 交接主流程（与 React 解耦，便于单测）：
     * 取交接包 → 新建会话 → 尽力命名 → 投递上下文 → 尽力打开新会话。
     * 已建会话后投递失败时保留 createdRef，重试只重复投递，不重复建会话。
     */
    async function runHandoffFlow({ remote, uiWorkspace, sessionId, t, createdRef, busyRef, resolveWorkspaceId, onPhase }) {
      if (busyRef.current) return null
      if (!remote || !remote.session || !remote.commands || !sessionId) {
        onPhase({ phase: 'error', reason: t('handoff.unavailable'), newId: '', opened: false })
        return null
      }

      busyRef.current = true
      let created = createdRef.current
      try {
        if (!created) {
          onPhase({ phase: 'packing', reason: '', newId: '', opened: false })
          const execution = unwrapRemote(await remote.commands.execute(sessionId, '/session-baton-handoff', []))
          const handoffText = readHandoffFromExecution(execution)
          const meta = parseHandoffMeta(handoffText) || {}
          created = {
            stage: 'prepared',
            meta,
            handoffText,
            sessionId: `session-${randomId()}`,
            requestId: `session-baton-handoff-${randomId()}`,
          }
          createdRef.current = created

          onPhase({ phase: 'creating', reason: '', newId: '', opened: false })
          const createRequest = { sessionId: created.sessionId }
          // workspaceId 与 cwd 互斥：能解析出工作区就挂组创建，否则退回 cwd（会话进「未分组」）。
          const workspaceId = typeof resolveWorkspaceId === 'function' && typeof meta.cwd === 'string' && meta.cwd !== ''
            ? resolveWorkspaceId(meta.cwd)
            : undefined
          if (workspaceId) createRequest.workspaceId = workspaceId
          else if (typeof meta.cwd === 'string' && meta.cwd !== '') createRequest.cwd = meta.cwd
          if (typeof meta.agentPreset === 'string' && meta.agentPreset !== '') createRequest.agentPreset = meta.agentPreset
          const createdValue = unwrapRemote(await remote.session.create(createRequest))
          const actualId = createdValue && typeof createdValue.sessionId === 'string' ? createdValue.sessionId : ''
          if (actualId === '') throw new Error('session.create returned no sessionId')
          created.stage = 'created'
          created.sessionId = actualId

          // 改名只是可读性增强，失败不影响新会话和上下文投递。
          try {
            const oldTitle = typeof meta.title === 'string' ? meta.title.trim().slice(0, 48) : ''
            const prefix = t('handoff.newTitle', { title: '' }).trim()
            // 连续交接时原标题已带「交接 · 」前缀，不再叠加第二层。
            const title = !oldTitle
              ? t('handoff.defaultTitle')
              : oldTitle.startsWith(prefix) ? oldTitle : t('handoff.newTitle', { title: oldTitle })
            unwrapRemote(await remote.session.rename({ sessionId: actualId, title }))
          } catch (_renameError) {
            // 忽略改名失败
          }
        }

        onPhase({ phase: 'prompting', reason: '', newId: created.sessionId, opened: false })
        const promptValue = unwrapRemote(await remote.session.prompt({
          requestId: created.requestId,
          sessionId: created.sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: buildHandoffPrompt(created.handoffText, t) }],
        }))
        if (!promptValue || promptValue.accepted !== true) throw new Error('prompt was not accepted')

        const newId = created.sessionId
        createdRef.current = null
        onPhase({ phase: 'opening', reason: '', newId, opened: false })
        let opened = false
        if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
          try {
            uiWorkspace.openSession(newId)
            opened = true
          } catch (_openError) {
            opened = false
          }
        }
        const doneState = { phase: 'done', reason: '', newId, opened }
        onPhase(doneState)
        return doneState
      } catch (error) {
        const reason = localizeHandoffError(error, t)
        const current = createdRef.current
        let next
        if (current && current.stage === 'created' && current.sessionId) {
          // 会话已经建好：保留它，只重试投递；同一 requestId 由服务端幂等接收。
          next = { phase: 'orphan', reason, newId: current.sessionId, opened: false }
        } else {
          createdRef.current = null
          next = { phase: 'error', reason, newId: '', opened: false }
        }
        onPhase(next)
        return next
      } finally {
        busyRef.current = false
      }
    }

    function Track({ value, gray, red, tone }) {
      const max = red * 1.5
      const pct = (n) => Math.max(0, Math.min(100, (n / max) * 100))
      const marker = Math.min(98, Math.max(1.5, pct(value)))
      return h(
        'div',
        { className: 'sh-track', 'aria-hidden': 'true' },
        h('span', { className: 'sh-seg sh-seg-safe', style: { width: `${pct(gray)}%` } }),
        h('span', { className: 'sh-seg sh-seg-gray', style: { width: `${pct(red - gray)}%` } }),
        h('span', { className: 'sh-seg sh-seg-danger', style: { width: `${pct(max - red)}%` } }),
        h('span', { className: `sh-marker sh-tone-${tone}`, style: { left: `${marker}%` } }),
      )
    }

    function Metric({ label, value, zoneLabel, zoneKey, caption, track }) {
      return h(
        'div',
        { className: 'sh-metric' },
        h(
          'div',
          { className: 'sh-metric-head' },
          h('span', { className: 'sh-metric-label' }, label),
          h(
            'span',
            { className: 'sh-metric-figure' },
            h('span', { className: 'sh-metric-value' }, value),
            h(
              'span',
              { className: `sh-metric-zone sh-level-${zoneKey}` },
              h('span', { className: 'sh-mini-dot', 'aria-hidden': 'true' }),
              zoneLabel,
            ),
          ),
        ),
        track,
        h('div', { className: 'sh-caption' }, caption),
      )
    }

    function HealthWidget(props) {
      const { useProjection, useDocumentPortal, t, remote, uiWorkspace, useWorkspaces, sessionId } = props
      const rawView = useProjection('sessionBaton')
      const stats = useProjection('sessionStats')
      // DSH 内置的上下文占用投影（与头部计量条同源：token 已用 / 窗口）
      const pressure = useProjection('contextPressure')
      const [open, setOpen] = useState(false)
      const [pos, setPos] = useState({ top: 48, right: 12 })
      const [copyState, setCopyState] = useState('idle')
      const [handoff, setHandoff] = useState({ phase: 'idle', reason: '', newId: '', opened: false })
      const [feedback, setFeedback] = useState(() => readFeedback(sessionId))
      const [thresholdOverrides, setThresholdOverrides] = useState(() => readThresholdOverrides())
      const [settings, setSettings] = useState(null)
      const [settingsError, setSettingsError] = useState('')
      const [originError, setOriginError] = useState('')
      const rootRef = useRef(null)
      const triggerRef = useRef(null)
      const panelRef = useRef(null)
      const copyTimer = useRef(null)
      const createdRef = useRef(null)
      const busyRef = useRef(false)
      const titleId = useId()
      const panelId = `${titleId}-panel`
      const handoffNoteId = `${titleId}-handoff-note`
      const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null
      // 所有 hook 必须在任何早退（如投影尚不可用）之前调用，否则两次渲染 hook 数不一致，
      // React 抛错会把整个槽位条目 abdicate 掉（顶部胶囊就"消失"了）。
      const workspaceItems = typeof useWorkspaces === 'function'
        ? useWorkspaces((snapshot) => (snapshot && Array.isArray(snapshot.items) ? snapshot.items : EMPTY_ITEMS))
        : EMPTY_ITEMS

      const updatePosition = useCallback(() => {
        const rect = triggerRef.current && triggerRef.current.getBoundingClientRect()
        if (!rect) return
        setPos({
          top: Math.round(rect.bottom + 8),
          right: Math.max(12, Math.round(window.innerWidth - rect.right)),
        })
      }, [])

      useEffect(() => {
        if (!open) return undefined
        updatePosition()
        const onViewportChange = () => updatePosition()
        window.addEventListener('resize', onViewportChange)
        window.addEventListener('scroll', onViewportChange, true)
        return () => {
          window.removeEventListener('resize', onViewportChange)
          window.removeEventListener('scroll', onViewportChange, true)
        }
      }, [open, updatePosition])

      useEffect(() => {
        if (!open) return undefined
        const frame = window.requestAnimationFrame(() => {
          if (panelRef.current) panelRef.current.focus({ preventScroll: true })
        })
        return () => window.cancelAnimationFrame(frame)
      }, [open])

      useEffect(() => {
        if (!open) return undefined
        const onPointerDown = (event) => {
          const target = event.target
          if (rootRef.current && rootRef.current.contains(target)) return
          if (panelRef.current && panelRef.current.contains(target)) return
          setOpen(false)
        }
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          setOpen(false)
          if (triggerRef.current) triggerRef.current.focus({ preventScroll: true })
        }
        document.addEventListener('pointerdown', onPointerDown, true)
        document.addEventListener('keydown', onKeyDown, true)
        return () => {
          document.removeEventListener('pointerdown', onPointerDown, true)
          document.removeEventListener('keydown', onKeyDown, true)
        }
      }, [open])

      useEffect(() => {
        return () => {
          if (copyTimer.current) window.clearTimeout(copyTimer.current)
        }
      }, [])

      useEffect(() => {
        setFeedback(readFeedback(sessionId))
        setOriginError('')
      }, [sessionId])

      // 本机阈值覆盖（设置里改的）先重算体量/事件两维，再并入上下文第三维，三维取更严一档
      const contextInfo = contextOccupancy(pressure)
      const baseView = thresholdOverrides ? applyThresholdOverrides(rawView, thresholdOverrides) : rawView
      const view = mergeContextZone(baseView, contextInfo)

      useEffect(() => {
        if (!feedback) return
        if (!view || typeof view.bytes !== 'number' || typeof view.events !== 'number') return
        const applicable = (view.level === 'gray' || view.level === 'danger') && (feedback.kind === 'laggy' || smoothFeedbackValid(view, feedback))
        if (applicable) return
        setFeedback(null)
        try {
          localStorage.removeItem(feedbackStorageKey(sessionId))
        } catch (_error) {
          // localStorage 不可用时仅清内存态
        }
      }, [view, view?.level, view?.bytes, view?.events, feedback, sessionId])

      if (!view || typeof view.bytes !== 'number' || typeof view.events !== 'number' || !view.thresholds) {
        return h(
          'span',
          { className: 'sh-root' },
          h('style', null, STYLE),
          h(
            'span',
            {
              className: 'sh-trigger sh-unavailable',
              role: 'status',
              title: t('unavailable'),
              'aria-label': t('unavailable'),
            },
            h('span', { className: 'sh-dot', 'aria-hidden': 'true' }),
            h('span', null, t('badge.unavailable')),
          ),
        )
      }

      const rawLevel = view.level
      const effective = resolveEffectiveHealth(view, feedback)
      const level = effective.level
      const feedbackMode = effective.mode
      const feedbackActive = effective.feedbackActive
      const sizeMb = view.bytes / BYTES_PER_MB
      const thresholds = view.thresholds
      const sizeText = formatMb(view.bytes)
      const eventsText = formatInt(view.events)
      const contextKnown = Number.isFinite(view.contextPercent)
      const contextTokens = contextKnown ? `${formatTokens(view.contextUsed)} / ${formatTokens(view.contextWindow)} tokens` : ''
      const origin = view.origin && typeof view.origin === 'object' && typeof view.origin.sessionId === 'string'
        ? view.origin
        : null
      const originTitle = origin ? (origin.title || t('origin.untitled')) : ''
      const originLabel = origin ? t('origin.entry', { title: originTitle }) : ''
      const originTooltip = origin ? t('origin.tooltip', { title: originTitle, id: origin.sessionId }) : ''
      const openOrigin = () => {
        if (!origin) return
        setOriginError('')
        try {
          if (!uiWorkspace || typeof uiWorkspace.openSession !== 'function') throw new Error('uiWorkspace unavailable')
          uiWorkspace.openSession(origin.sessionId)
        } catch (_error) {
          setOriginError(t('origin.openError'))
        }
      }
      const openSettings = () => {
        const cur = view.thresholds
        setSettings({
          sizeMb: { gray: cur.sizeMb.gray, red: cur.sizeMb.red },
          events: { gray: cur.events.gray, red: cur.events.red },
          context: { gray: cur.context.gray, red: cur.context.red },
        })
        setSettingsError('')
      }
      const closeSettings = () => {
        setSettings(null)
        setSettingsError('')
      }
      const updateDraft = (dim, key, value) => {
        setSettings((prev) => (prev ? { ...prev, [dim]: { ...prev[dim], [key]: value } } : prev))
      }
      const saveSettings = () => {
        const clean = sanitizeThresholds(settings)
        if (!clean) {
          setSettingsError(t('settings.invalid'))
          return
        }
        try {
          localStorage.setItem(THRESHOLDS_KEY, JSON.stringify(clean))
        } catch (_error) {
          // localStorage 不可用时仅本次生效
        }
        setThresholdOverrides(clean)
        setSettings(null)
        setSettingsError('')
      }
      const resetSettings = () => {
        try {
          localStorage.removeItem(THRESHOLDS_KEY)
        } catch (_error) {
          // 忽略
        }
        setThresholdOverrides(null)
        setSettings(null)
        setSettingsError('')
      }
      const thresholdField = (dim, label) => h(
        'div',
        { className: 'sh-set-row' },
        h('span', { className: 'sh-set-label' }, label),
        h('input', {
          type: 'number', className: 'sh-set-input', 'aria-label': `${label} ${t('settings.gray')}`,
          value: Number.isFinite(settings[dim].gray) ? String(settings[dim].gray) : '',
          onChange: (e) => updateDraft(dim, 'gray', e.target.value === '' ? NaN : Number(e.target.value)),
        }),
        h('span', { className: 'sh-set-sep', 'aria-hidden': 'true' }, '–'),
        h('input', {
          type: 'number', className: 'sh-set-input', 'aria-label': `${label} ${t('settings.red')}`,
          value: Number.isFinite(settings[dim].red) ? String(settings[dim].red) : '',
          onChange: (e) => updateDraft(dim, 'red', e.target.value === '' ? NaN : Number(e.target.value)),
        }),
      )
      const zoneLabel = (key) => t(`zone.${key}`)
      const zoneTitle = feedbackMode === 'smooth' ? t('zone.smooth') : t(`zone.${level}`)
      const advice = feedbackMode === 'smooth'
        ? t('advice.smooth')
        : feedbackMode === 'laggy'
          ? t('advice.lag')
          : t(`advice.${level}`)
      const tooltip = contextKnown
        ? t('tooltip.context', { zone: zoneTitle, size: sizeText, events: eventsText, percent: view.contextPercent, advice })
        : t('tooltip', { zone: zoneTitle, size: sizeText, events: eventsText, advice })

      let distance = ''
      if (feedbackMode === 'smooth') {
        distance = rawLevel === 'danger' ? t('distance.smooth.danger') : t('distance.smooth')
      } else if (feedbackMode === 'laggy') {
        distance = t('distance.lag')
      } else if (rawLevel === 'safe') {
        distance = t('distance.safe', {
          size: formatMb(Math.max(0, thresholds.sizeMb.gray * BYTES_PER_MB - view.bytes)),
          events: formatInt(Math.max(0, thresholds.events.gray - view.events)),
        })
      } else if (level === 'gray') {
        distance = t('distance.gray', {
          size: formatMb(Math.max(0, thresholds.sizeMb.red * BYTES_PER_MB - view.bytes)),
          events: formatInt(Math.max(0, thresholds.events.red - view.events)),
        })
      } else {
        distance = t('distance.danger')
      }

      let contextDistance = ''
      if (contextKnown && !feedbackActive && thresholds.context) {
        if (level === 'safe') contextDistance = t('distance.context.safe', { n: Math.max(0, thresholds.context.gray - view.contextPercent) })
        else if (level === 'gray') contextDistance = t('distance.context.gray', { n: Math.max(0, thresholds.context.red - view.contextPercent) })
      }

      let driver = ''
      if (feedbackMode === 'smooth') {
        driver = t('driver.smooth')
      } else if (feedbackMode === 'laggy') {
        driver = t('driver.lag')
      } else if (rawLevel !== 'safe' && Array.isArray(view.drivers) && view.drivers.length > 0) {
        driver = view.drivers.length === 1
          ? t(`driver.${view.drivers[0]}`)
          : view.drivers.length === 2 ? t('driver.both') : t('driver.multi')
      }

      const hasStats = stats && Number.isFinite(stats.turns) && Number.isFinite(stats.steps)
      const statsLine = hasStats ? t('stats.line', { turns: formatInt(stats.turns), steps: formatInt(stats.steps) }) : ''

      const buildSummary = () => {
        const lines = [
          t('summary.title', { zone: zoneTitle }),
          t('summary.advice', { advice }),
          t('summary.size', { value: sizeText, zone: zoneLabel(view.sizeLevel) }),
          t('summary.events', { value: eventsText, zone: zoneLabel(view.eventLevel) }),
        ]
        if (contextKnown) lines.push(t('summary.context', { value: `${view.contextPercent}%`, used: formatTokens(view.contextUsed), window: formatTokens(view.contextWindow), zone: zoneLabel(view.contextLevel) }))
        lines.push(distance)
        if (hasStats) lines.push(t('summary.stats', { turns: formatInt(stats.turns), steps: formatInt(stats.steps) }))
        lines.push(t('summary.disclaimer'))
        return lines.join('\n')
      }

      const onCopy = async () => {
        if (copyTimer.current) window.clearTimeout(copyTimer.current)
        let succeeded = false
        try {
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') throw new Error('clipboard unavailable')
          await navigator.clipboard.writeText(buildSummary())
          succeeded = true
          setCopyState('done')
        } catch (_error) {
          setCopyState('failed')
        }
        copyTimer.current = window.setTimeout(() => setCopyState('idle'), succeeded ? 1800 : 6000)
      }

      const chooseFeedback = (kind) => {
        let next
        if (feedback && feedback.kind === kind && feedbackActive) {
          next = null
        } else {
          next = { kind, bytes: view.bytes, events: view.events, contextPercent: contextKnown ? view.contextPercent : undefined, at: Date.now() }
        }
        setFeedback(next)
        try {
          if (next) localStorage.setItem(feedbackStorageKey(sessionId), JSON.stringify(next))
          else localStorage.removeItem(feedbackStorageKey(sessionId))
        } catch (_error) {
          // localStorage 不可用时仅保留内存态
        }
      }

      const updateHandoff = (next) => {
        setHandoff(next)
      }

      /**
       * 交接包里有原会话 cwd。优先用 cwd 精确匹配工作区，改用 workspaceId
       * 创建——这样会话被挂进侧栏工作区分组，而不是落进「未分组」。
       * workspaceItems 是上方渲染期 hook 取好的快照，这里不在事件回调里调 hook。
       */
      const resolveWorkspaceIdForCwd = (cwd) => {
        if (typeof cwd !== 'string' || cwd === '') return undefined
        const normalizedCwd = cwd.replace(/\/+$/, '')
        const hit = workspaceItems.find((item) => typeof item.path === 'string' && item.path.replace(/\/+$/, '') === normalizedCwd)
        return hit ? hit.workspaceId : undefined
      }

      const runHandoff = async () => {
        if (busyRef.current) return
        if (handoff.phase === 'done') {
          if (handoff.newId && uiWorkspace && typeof uiWorkspace.openSession === 'function') {
            try {
              uiWorkspace.openSession(handoff.newId)
            } catch (_error) {
              // 保留已建好的 newId，用户可以再次点按钮打开或从侧栏找到它。
            }
          }
          return
        }
        await runHandoffFlow({
          remote,
          uiWorkspace,
          sessionId,
          t,
          createdRef,
          busyRef,
          resolveWorkspaceId: resolveWorkspaceIdForCwd,
          onPhase: updateHandoff,
        })
      }

      const handoffBusy = ['packing', 'creating', 'prompting', 'opening'].includes(handoff.phase)
      const handoffLabel = handoff.phase === 'packing'
        ? t('handoff.packing')
        : handoff.phase === 'creating'
          ? t('handoff.creating')
          : handoff.phase === 'prompting'
            ? t('handoff.prompting')
            : handoff.phase === 'opening'
              ? t('handoff.opening')
              : handoff.phase === 'done'
                ? t('handoff.openAgain')
                : handoff.phase === 'orphan'
                  ? t('handoff.retryPrompt')
                  : handoff.phase === 'error'
                    ? t('handoff.retry')
                    : t('handoff.action')
      const handoffNote = handoff.phase === 'error'
        ? (handoff.reason === t('handoff.waitTurn') ? handoff.reason : t('handoff.error', { reason: handoff.reason }))
        : handoff.phase === 'orphan'
          ? t('handoff.orphan') + (handoff.reason ? `（${handoff.reason}）` : '')
          : handoff.phase === 'done' && !handoff.opened
            ? t('handoff.createdNotOpened', { id: handoff.newId })
            : ''

      const onToggle = () => setOpen((value) => !value)
      const closeAndRestoreFocus = () => {
        setOpen(false)
        if (triggerRef.current) triggerRef.current.focus({ preventScroll: true })
      }

      const panel = open
        ? h(
          'div',
          {
            ref: panelRef,
            id: panelId,
            className: `sh-panel sh-level-${level}`,
            style: {
              top: `${pos.top}px`,
              right: `${pos.right}px`,
              maxHeight: `max(120px, calc(100dvh - ${pos.top + 12}px))`,
            },
            role: 'dialog',
            'aria-modal': 'false',
            'aria-labelledby': titleId,
            tabIndex: -1,
          },
          h(
            'div',
            { className: 'sh-head' },
            h('span', { className: 'sh-eyebrow', id: titleId }, t('panel.title')),
            h('button', {
              type: 'button',
              className: 'sh-close',
              'aria-label': t('panel.close'),
              title: t('panel.close'),
              onClick: closeAndRestoreFocus,
            }, '×'),
          ),
          h(
            'div',
            { className: 'sh-status' },
            h('span', { className: 'sh-status-dot', 'aria-hidden': 'true' }),
            h('span', { className: 'sh-zone' }, zoneLabel(level)),
          ),
          h('div', { className: 'sh-advice' }, advice),
          driver ? h('div', { className: 'sh-driver' }, driver) : null,
          h(
            'div',
            { className: 'sh-metrics' },
            h(Metric, {
              label: t('metric.size'),
              value: sizeText,
              zoneLabel: zoneLabel(view.sizeLevel),
              zoneKey: view.sizeLevel,
              caption: t('size.caption', {
                safe: formatThreshold(thresholds.sizeMb.gray),
                red: formatThreshold(thresholds.sizeMb.red),
              }),
              track: h(Track, { value: sizeMb, gray: thresholds.sizeMb.gray, red: thresholds.sizeMb.red, tone: view.sizeLevel }),
            }),
            h(Metric, {
              label: t('metric.events'),
              value: eventsText,
              zoneLabel: zoneLabel(view.eventLevel),
              zoneKey: view.eventLevel,
              caption: t('events.caption', {
                safe: formatThreshold(thresholds.events.gray),
                red: formatThreshold(thresholds.events.red),
              }),
              track: h(Track, { value: view.events, gray: thresholds.events.gray, red: thresholds.events.red, tone: view.eventLevel }),
            }),
            contextKnown
              ? h(Metric, {
                label: t('metric.context'),
                value: `${view.contextPercent}%`,
                zoneLabel: zoneLabel(view.contextLevel),
                zoneKey: view.contextLevel,
                caption: `${contextTokens} · ${t('context.caption', { safe: formatThreshold(thresholds.context.gray), red: formatThreshold(thresholds.context.red) })}`,
                track: h(Track, { value: view.contextPercent, gray: thresholds.context.gray, red: thresholds.context.red, tone: view.contextLevel }),
              })
              : h(Metric, {
                label: t('metric.context'),
                value: '—',
                zoneLabel: t('badge.unavailable'),
                zoneKey: 'safe',
                caption: t('context.unavailable'),
                track: null,
              }),
          ),
          h('div', { className: 'sh-distance' }, distance),
          contextDistance ? h('div', { className: 'sh-distance' }, contextDistance) : null,
          rawLevel === 'gray' || rawLevel === 'danger'
            ? h(
              'div',
              { className: 'sh-feedback', role: 'group', 'aria-label': t('feedback.label') },
              h('span', { className: 'sh-feedback-label' }, t('feedback.label')),
              h('button', {
                type: 'button',
                className: 'sh-feedback-btn sh-feedback-smooth',
                'aria-pressed': feedbackActive && feedbackMode === 'smooth',
                onClick: () => chooseFeedback('smooth'),
              }, t('feedback.smooth')),
              h('button', {
                type: 'button',
                className: 'sh-feedback-btn sh-feedback-lag',
                'aria-pressed': feedbackActive && feedbackMode === 'laggy',
                onClick: () => chooseFeedback('laggy'),
              }, t('feedback.lag')),
            )
            : null,
          hasStats ? h('div', { className: 'sh-stats' }, statsLine) : null,
          h('div', { className: 'sh-settings-toggle' },
            h('button', { type: 'button', className: 'sh-link', 'aria-expanded': settings !== null, onClick: settings ? closeSettings : openSettings },
              settings ? t('settings.close') : t('settings.open')),
          ),
          settings
            ? h('div', { className: 'sh-settings' },
              thresholdField('sizeMb', t('settings.size')),
              thresholdField('events', t('settings.events')),
              thresholdField('context', t('settings.context')),
              settingsError ? h('div', { className: 'sh-set-error', role: 'alert' }, settingsError) : null,
              h('div', { className: 'sh-set-actions' },
                h('button', { type: 'button', className: 'sh-set-btn', onClick: saveSettings }, t('settings.save')),
                h('button', { type: 'button', className: 'sh-set-btn', onClick: resetSettings }, t('settings.reset')),
                h('button', { type: 'button', className: 'sh-set-btn', onClick: closeSettings }, t('settings.cancel')),
              ),
              h('div', { className: 'sh-set-note' }, t('settings.note')),
            )
            : null,
          h(
            'div',
            { className: 'sh-foot' },
            h('div', { className: 'sh-disclaimer' }, t('disclaimer')),
            h(
              'div',
              { className: 'sh-actions' },
              h('button', {
                type: 'button',
                className: 'sh-copy',
                'data-state': copyState,
                onClick: onCopy,
              }, copyState === 'done' ? t('copy.done') : copyState === 'failed' ? t('copy.failed') : t('copy.action')),
              h('button', {
                type: 'button',
                className: 'sh-handoff',
                title: t('handoff.tooltip'),
                'aria-describedby': handoffNote ? handoffNoteId : undefined,
                disabled: handoffBusy,
                onClick: runHandoff,
              }, handoffLabel),
            ),
            h(
              'span',
              { className: 'sh-sr-only', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
              copyState === 'done' ? t('copy.done') : copyState === 'failed' ? t('copy.failed') : '',
            ),
            handoffNote
              ? h('div', {
                id: handoffNoteId,
                className: 'sh-handoff-note',
                'data-tone': handoff.phase === 'error' || handoff.phase === 'orphan' ? 'error' : 'info',
                role: 'status',
                'aria-live': 'polite',
              }, handoffNote)
              : null,
          ),
        )
        : null

      return h(
        'span',
        { ref: rootRef, className: `sh-root sh-level-${level}` },
        h('style', null, STYLE),
        origin
          ? h(
            'button',
            {
              type: 'button',
              className: 'sh-origin',
              title: originTooltip,
              'aria-label': originTooltip,
              'data-origin-session-id': origin.sessionId,
              onClick: openOrigin,
            },
            h('span', { className: 'sh-origin-arrow', 'aria-hidden': 'true' }, '↩'),
            h('span', { className: 'sh-origin-title' }, originLabel),
          )
          : null,
        originError ? h('span', { className: 'sh-origin-error', role: 'status', title: originError }, originError) : null,
        h(
          'button',
          {
            ref: triggerRef,
            type: 'button',
            className: 'sh-trigger',
            title: tooltip,
            'aria-label': tooltip,
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            'aria-controls': open ? panelId : undefined,
            onClick: onToggle,
          },
          h('span', { className: 'sh-dot', 'aria-hidden': 'true' }),
          h('span', null, feedbackMode === 'smooth' ? t('badge.smooth') : t(`badge.${level}`)),
        ),
        panel ? (Portal ? h(Portal, null, panel) : panel) : null,
      )
    }

    return {
      __test: {
        runHandoffFlow,
        parseHandoffMeta,
        unwrapRemote,
        readHandoffFromExecution,
        localizeHandoffError,
        buildHandoffPrompt,
        smoothFeedbackValid,
        resolveEffectiveHealth,
        feedbackStorageKey,
        contextOccupancy,
        mergeContextZone,
        formatTokens,
        sanitizeThresholds,
        applyThresholdOverrides,
        HealthWidget,
      },
      // 冷启动安全模式（对齐 task-capsule 的已验证写法）：模块不带 inject 列表，
      // 全部服务用 ctx.get() 取——ctx 属性代理会拦未声明的嵌套命名空间
      // （remote.session 抛 “without inject”），ctx.get() 不经过该代理。
      apply(ctx) {
        const get = (name) => {
          try {
            if (typeof ctx.get === 'function') return ctx.get(name)
          } catch (_error) {
            /* 服务缺失时降级 */
          }
          return undefined
        }
        const slots = get('slots')
        const locale = get('locale')
        const registerDictionaries = (targetCtx) => {
          let targetLocale = targetCtx && targetCtx.locale
          if ((!targetLocale || typeof targetLocale.register !== 'function') && targetCtx && typeof targetCtx.get === 'function') {
            try {
              targetLocale = targetCtx.get('locale')
            } catch (_error) {
              /* 服务缺失时降级 */
            }
          }
          if (!targetLocale || typeof targetLocale.register !== 'function') return
          const owner = targetCtx && typeof targetCtx.effect === 'function' ? targetCtx : ctx
          owner.effect(() => targetLocale.register(NS, { zh: ZH, en: EN }), 'dsh-session-baton: dictionaries')
        }
        if (typeof ctx.inject === 'function') {
          // locale 可能晚于本插件就绪（刷新后冷启动尤甚），动态 inject 等它出现再注册词典；
          // 旧宿主没有 locale 服务时回调不触发，槽位里的 t 只会回退成 key。
          ctx.inject(['locale'], (localeCtx) => {
            registerDictionaries(localeCtx)
          })
        } else if (locale && typeof locale.register === 'function') {
          registerDictionaries(ctx)
        }
        if (!slots || typeof slots.inject !== 'function') {
          const warn = (ctx.logger && typeof ctx.logger.warn === 'function' && ctx.logger.warn) || console.warn
          warn('[session-baton] slots 服务不可用，顶部胶囊未注册')
          return
        }
        const uiWorkspace = get('uiWorkspace')
        // 嵌套 Remote 命名空间是以 `remote.<ns>` 为名独立注册的 Cordis 服务：
        // 直接取命名空间服务（而不是 `ctx.remote.session`，那条路会被 inject 守卫拦）。
        const remote = {
          session: get('remote.session'),
          commands: get('remote.commands'),
        }
        slots.inject('conversation.session.header.utilities', () => slots.register({
          name: 'conversation.session.header.utilities',
          id: 'dsh-session-baton',
          order: 4,
          locale: NS,
          inject: () => ({ remote, uiWorkspace }),
        }, HealthWidget))
      },
    }
  },
})
