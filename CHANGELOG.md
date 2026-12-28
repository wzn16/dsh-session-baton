# Changelog

## 0.7.0 — 2026-12-28

- **新增原会话入口**：交接生成的新会话顶部、健康度胶囊旁会显示 `↩ 原会话 · 原标题` 入口，点击跳回来源会话；普通会话不显示。入口数据来自 Host 投影 `sessionBaton` 新增的 `origin`（`sessionId` / `title` / `generatedAt`），从新会话首条交接 prompt 内的机器信封识别，随会话日志持久化，不依赖浏览器 localStorage，旧会话只要重建投影就生效。
- `lib/handoff.js` 新增 `findHandoffEnvelope`：能从被 prompt 引导语包住的整条消息中定位信封；`lib/health.js` 投影 `stateVersion` 升到 3，`origin` 进入 state/view schema 校验；非法或后续伪造的 marker 不覆盖已固定来源。
- 客户端新增中英文原文入口文案、`data-origin-session-id` 属性与打开失败提示；交接包中原会话 ID / 标题信息保持原样，可供微信桥等外部适配器按来源会话路由。
- 测试增至 38 项：Host 投影来源识别/防覆盖/坏输入、`findHandoffEnvelope`、真实交接会话日志回放、客户端入口渲染与点击跳回。

## 0.6.3 — 2026-12-28

- **修复 DSH 兼容性声明**：DSH 0.4.0-rc.1 的兼容性检查读取的是顶层 `engines.dsh`（或 `peerDependencies`），此前写在 `dsh.engines.dsh` 的位置不被识别、等于没有版本约束。现改为顶层 `engines.dsh: "^0.3.0-rc.4 || ^0.4.0-rc.1"` 并移除 `dsh.engines`。
- 已用 DSH 0.4.0-rc.1 的 `evaluatePluginCompatibility` 验证通过；`0.4.0-rc.1` 实机验证胶囊、三维浮层、交接会话全链路正常；34 项测试全过。
- README 徽章与要求同步声明 `0.4.0-rc.1` 支持。

## 0.6.2 — 2026-12-24

- 修复刷新 DSH 0.4.0-alpha.1 客户端后顶部胶囊显示 `badge.safe` 等原始 key：`locale` 服务晚于本插件就绪时，原逻辑只取一次 `ctx.get('locale')` 并静默跳过注册。改为 `ctx.inject(['locale'], ...)` 动态等待 locale 就绪后注册 `zh`/`en` 词典；旧宿主无 `inject` 时保持原路径。

## 0.6.1 — 2026-12-22

- 正式发布到 npm 后的元数据/文档版：README 增加 npm 徽章与 npm 安装方式（`dsh-session-baton`），移除「不发布 npm」的旧表述；无代码改动。
## 0.6.0 — 2026-12-22

- **已发布到 npm**：`dsh-session-baton`（首个版本 0.6.0，随后 0.6.1 补上 npm 安装文档）。

- **默认事件阈值调宽**：`events.gray / red` 从 2,000 / 5,000 → **5,000 / 15,000**（很多 1M 上下文的会话很容易超过 5,000 条就被判危险）。体量、上下文默认不变。
- **浮层里可直接改阈值**：新增「阈值设置」折叠区——会话体量 MB / 事件条数 / 上下文占比 % 各一行「灰 < 红」两个数字输入；保存仅本机生效（localStorage: `dsh-session-baton.thresholds`），「恢复默认」回到插件默认；非法输入会提示且不保存。
- 客户端用覆盖阈值重算 体量/事件/上下文 三维（`applyThresholdOverrides` + `mergeContextZone`），`sanitizeThresholds` 校验 0<灰<红（上下文红 ≤100）。
- 测试 33 项全过（新增阈值设置纯函数用例）。
## 0.5.1 — 2026-12-22

- **体感校准扩展到危险区**：此前只有灰色区出现「实际体感」；现在危险区也能点「当前仍流畅」→ 立即显示绿色「已确认流畅」并暂缓提醒（数字说危险、你觉得不卡时可以自证），同样按 +20% 规模复评；「已经有点卡」在危险区仍直接危险。
- 危险区确认流畅后，说明文案改为「你已确认当前仍流畅；规模再增长约 20% 时会重新评估」；`driver.lag` 文案去掉「提前」。
- 测试 32 项全过（新增：危险区仍可反馈且按 20% 复评）。
## 0.5.0 — 2026-12-22

**加上第三维：上下文窗口占比（token / window）**——把之前的弱项补上。

- 读 DSH 内置 `contextPressure` 投影（与会话头部上下文计量条同源）：`(projectedTokens ?? pressureTokens) / contextWindow`，默认 50% 灰、80% 红（`config.context: {gray, red}`，百分比 0–100），与体量、事件数**三维取更严一档**。
- 浮层新增第三条刻度「上下文窗口 37% · 371.4k / 1.0M tokens · 安全 < 50% · 灰色 50–80% · 危险 > 80%」；tooltip / 复制摘要 / driver 文案同步带上；无请求用量数据时显示「尚无用量数据」且不参与定档。
- 体感校准覆盖上下文：灰区点「当前仍流畅」会记下当时占比，占比再涨约 20% 也触发重新提醒。
- 宿主侧 `thresholds.context` 进 view 与 schema 校验（STATE_VERSION 2）。
- 新增 3 项测试（共 31 项）：context 百分比口径、三维合并 drivers、上下文 120% 复评。
## 0.4.0 — 2026-12-22

**改名 + 重新定位**：`dsh-session-health` → **`dsh-session-baton`（会话接力 / Session Baton）**。`dsh-session-health` 这个名字在 GitHub 有 6 个同名仓库、npm 也被占，且好几个都是「会话健康度」插件；改名后主打我们独有的两点：**体感校准** + **本地交接包一键换新会话（零模型调用）**。

- 包名、插件 id（`session-baton`）、投影名（`sessionBaton`）、命令名（`/session-baton-handoff`）、slot id、locale 命名空间、localStorage 前缀（`dsh-session-baton.feedback.*`）、模块 loader id 全部同步改名。
- 投影名从 `sessionHealth` 改为 `sessionBaton`，避免与其它会话健康插件撞投影名。
- README 首页、hero 图、package 描述、插件管理页文案按新定位重写，并新增「为什么不叫它又一个会话健康度插件」对照表。
- 升级注意：旧插件行 `include:session-health` 需先停用/移除，再安装新包（插件 id 变了）。

## 0.3.2 — 2026-12-21

- 修复重启/切换会话后顶部胶囊消失：`HealthWidget` 曾在「投影暂不可用」早退之后才调用 `useWorkspaces`，导致两次渲染 hook 数不一致，React 抛错把槽位条目 abdicate（`active:false`）。已把该 hook 移到所有早退之前，并加回归测试。
- 客户端冷启动更稳：模块不再声明模块级 inject 列表、`dsh.client` 去掉 `immediately`/`inject`；服务统一经 `ctx.get()` 获取，嵌套 Remote 直接用 `ctx.get('remote.session')` / `ctx.get('remote.commands')` 命名空间服务（不再经 `ctx.remote.session` 触发 inject 守卫）。
- 连续交接不再叠加标题前缀（`交接 · 交接 · …` → `交接 · …`）；「这一轮还没收尾」提示不再带「交接失败：」前缀。

## 0.3.1 — 2026-12-21

- 修复「开启新会话」点击无反应：Cordis 嵌套 Remote 命名空间必须逐级 inject，插件 inject 补上 `remote.session` 与 `remote.commands`（此前点击在取 `remote.session` 时抛 `without inject`，界面上表现为无任何反馈）。
- 修复新会话分组：交接包携带原会话 cwd，创建时优先用 `useWorkspaces` 快照按 cwd 精确匹配工作区，改传 `workspaceId`——新会话直接挂进侧栏原工作区分组；匹配不到时保持旧行为退回 `cwd`（进「未分组」）。真实点击验证：新会话落进 lovol-qms 组并自动打开。
- 移除 React StrictMode/HMR 下会吞状态更新的存活标记门控，交接进度提示在热重载后依然可见。
- 测试增至 26 项：新增 workspaceId 命中/未命中/未提供三种创建路径断言。

## 0.3.0 — 2026-12-21

- 健康度从“静态阈值直接判卡顿”改为「规模预警 + 体感校准」：原始灰色区文案柔化为提醒，不再断言已经变慢。
- 原始灰色区浮层新增体感反馈按钮「当前仍流畅」/「已经有点卡」：仍流畅时本会话显示绿色「流畅」，直到事件数或体量再增长约 20% 或原始档位进入危险区才重新提醒；有点卡时直接升为危险区。反馈按 sessionId 存 localStorage，可再次点击撤销或切换，原始安全/危险区不显示反馈覆盖。
- 新增 2 项体感合成测试，总计 25 项通过。
- GitHub 插件发布：补齐 README 视觉与安装说明、MIT LICENSE、CI 与 package 元数据，可从仓库直接安装，无需 npm 包。

## 0.2.1 — 2026-12-21

- 按用户要求把浮层主按钮文案从「带着上下文开新会话」缩短为「开启新会话」；提示气泡仍说明会带精简上下文新建并打开新会话。

## 0.2.0 — 2026-12-21

- 浮层底部新增主按钮「带着上下文开新会话」，与次要按钮「复制摘要」并排；胶囊文案按用户要求收缩回两字：安全 / 灰色 / 危险。
- Host 新增 `/session-health-handoff` 命令与 `lib/handoff.js`：从实时已提交事件本地提炼目标、最近诉求、压缩摘要、助手结论、文件/命令/错误线索与原会话索引，过滤运行时注入、不抄 reasoning、限定长度；未收尾轮次拒绝交接。
- Client 新建同工作区、同 Agent 预设的新会话并命名「交接 · 原标题」，将交接包作为首条消息投递后自动打开；失败区分「未建会话」与「已建会话但投递失败」，后者复用同一 sessionId + requestId 只重试投递，避免重复建会话。
- 新增 17 项交接/宿主/客户端流程测试，总计 23 项；实机确认双按钮布局、灰色区展示与短胶囊。

## 0.1.0 — 2026-12-21

- 首个版本：Host 注册 `sessionHealth` 投影，按解压后字节数与持久化事件条数计算三档健康度。
- Client 在 `conversation.session.header.utilities` 显示顶部状态胶囊，点开为详情浮层，支持复制状态摘要、明暗主题与中英文。
- 阈值可在插件配置中调整。
- 首轮 UI 审查修正：胶囊文案带「会话」语义、决定档位的维度提升到主文字层级、每项指标指针跟随各自档位颜色、复制结果 aria-live 播报、关闭按钮扩大为 24×24、投影不可用时显示中性占位、窄高度浮层限制在视口内；浮层补宿主同款背景模糊，避免透出背后正文。
