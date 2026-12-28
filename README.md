<p align="center">
  <img src="assets/readme/hero.svg" width="100%" alt="dsh-session-baton：在 DSH 会话顶部显示健康度胶囊，用体感校准风险，并能本地提炼交接包后开启新会话">
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3FB950?style=flat-square" alt="License MIT"></a>
  <img src="https://img.shields.io/badge/DSH-^0.3.0--rc.4%20%7C%7C%20^0.4.0--rc.1-58A6FF?style=flat-square" alt="DSH ^0.3.0-rc.4 || ^0.4.0-rc.1">
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-D29922?style=flat-square" alt="零运行时依赖">
  <a href="https://www.npmjs.com/package/dsh-session-baton"><img src="https://img.shields.io/npm/v/dsh-session-baton?style=flat-square" alt="npm version"></a>
  <a href="https://github.com/wzn16/dsh-session-baton/releases"><img src="https://img.shields.io/github/v/release/wzn16/dsh-session-baton?style=flat-square" alt="GitHub release"></a>
</p>

**dsh-session-baton（会话接力 / Session Baton）** 是一个 DeepSeek Harness（DSH）会话插件：顶部一枚三态胶囊告诉你这个会话还能不能继续，灰色区/危险区由你的实际体感（「当前仍流畅」/「已经有点卡」）校准提醒；该换时点「开启新会话」，**本地提炼交接包 → 直接新建并打开一个带着上下文的新会话**（零模型调用，沿用原工作区与预设）。

> 已发布 npm：[`dsh-session-baton`](https://www.npmjs.com/package/dsh-session-baton)（当前 v0.7.0）；也可通过 `github:` 地址或本地目录安装。不依赖任何外部服务。

---

## 为什么不叫它「又一个会话健康度插件」

同样叫 session health 的插件已经不少：会话文件帧诊断、按模型上下文窗口算分的侧栏灯、上下文健康卡片、给 prompt 的交接模板……这个插件的重点不是「算一个分」，而是两件别人没做的事：

| 常见做法 | dsh-session-baton |
|---|---|
| 只按 token 窗口占比 / 压缩次数 / 缓存命中率打分 | 也看上下文窗口占比（与 DSH 头部计量条同源），但**同时**量「这个会话本身有多重」：解压后日志体量 + 持久化事件数 + 上下文占比，三维取更严一档（默认 20/50 MB、5,000/15,000 条、50/80%，可配置） |
| 红线一刀切，数字说了算 | **体感校准**：灰色区或危险区都能由你回答「当前仍流畅 / 已经有点卡」；说流畅就显示「已确认流畅」并暂缓提醒，再涨约 20% 才重新评估；说卡就直接升红 |
| 给提示、把模板塞进输入框，剩下的你自己来 | **交接落到底**：本地确定性提炼出一份几 KB 的交接包（不调模型），新建同工作区同预设的会话 → 标题「交接 · 原标题」→ 投递并自动打开；投递失败只重试投递、不重复建会话 |
| 只是提醒 | 旧会话原样保留；当前轮没结束时会拒绝交接，不会带走半截工作 |

## 为什么做它

长会话越堆越大，切会话开始变慢、渲染越来越吃内存；上下文窗口也会越填越满。但只看数字并不可靠：**同一个数字，有人已经卡，有人还很流畅。**

这个插件把两件事分开：

- **规模是预警信号**：解压后体积、持久化事件数继续测量、如实展示，但不再拿静态阈值直接宣判“你已经卡了”。
- **上下文窗口是第三个刻度**：复用 DSH 头部同源的 `contextPressure` 投影读「已用 / 窗口」百分比（默认 50% 灰、80% 红）；没有用量数据时不参与定档。
- **体感是校准信号**：灰色区或危险区一键选「当前仍流畅」或「已经有点卡」，状态立刻跟着你的真实感受走——数字说危险、你觉得不卡时也能自证。

真到收尾时，不用手工复制长对话：点「开启新会话」，它把目标、进度、文件与错误线索精炼成一份几 KB 的交接包交给新会话。

## 它长什么样

> 顶部 hero 是界面示意；实际插件跟随 DSH 明暗主题，从真实会话日志取值。

顶部胶囊只占两字宽度：`● 安全` / `● 灰色` / `● 危险`；当你在灰色区或危险区确认仍流畅后显示绿色 `● 流畅`。

点开后是详情浮层：

- 会话体量（解压后）、事件条数、上下文窗口占比 3 条刻度，各自所在区间、刻度条与阈值说明
- 当前档位由哪项指标决定；混合档位时每项单独着色
- 距离下一档还有多少余量，或「仍流畅」反馈的复评条件
- **实际体感**：`当前仍流畅` / `已经有点卡`
- `复制摘要`：把当前状态复制成一段纯文本
- `开启新会话`：本地交接 + 新建并打开带上下文的新会话

## 三档与体感校准

原始规模档位（三维，取最严一档）：

| 档位 | 会话体量（解压后） | 事件条数 | 上下文窗口占比 | 建议 |
|---|---|---|---|---|
| 安全区 | < 20 MB | 且 < 5,000 | 且 < 50% | 无感，放心用 |
| 灰色区 | 20–50 MB | 或 5,000–15,000 | 或 50–80% | 进入提醒区：切换若仍流畅可以继续用，变慢就收尾交接 |
| 危险区 | > 50 MB | 或 > 15,000 | 或 > 80% | 渲染内存可能涨到数 GB、明显卡顿——立即交接开新会话 |

- 1 MB 按 1,000,000 字节计；三维分别定档，总体取更严的一档。
- 事件条数是持久化日志记录数（不含首行会话头），不是模型回复轮数；轮数、执行步数读取现有 `sessionStats` 作为副信息。
- 体量来自每条已提交事件的紧凑 JSON 字节数加换行，再加会话头；与解压后的日志文件逐字节一致。
- 上下文占比 = `(projectedTokens ?? pressureTokens) / contextWindow`，来自 DSH 内置 `contextPressure` 投影（与头部上下文计量条同源）；尚无用量数据时不参与定档，压缩后自动回落。

**原始档位落入灰色区或危险区时，多一行「实际体感」：**

| 你的选择 | 效果 |
|---|---|
| **当前仍流畅** | 本会话立即显示绿色「流畅」并暂缓提醒（危险区同样可用——数字说危险、你觉得不卡时可以自证）。记下当时体量、事件数与上下文占比；任一项再增长约 **20%**，反馈失效并重新提醒 |
| **已经有点卡** | 不等规模到危险线，直接升为红色危险区并建议立即交接 |
| 再点一次已选项 | 撤销反馈，回到原始规模档位 |

例：10.24 MB / 2,316 条事件原本为灰色；点「当前仍流畅」后变绿「流畅」，到约 2,780 条事件或约 12.3 MB 时才重新提醒。

反馈按 `sessionId` 存在本机 localStorage（`dsh-session-baton.feedback.<sessionId>`），不影响其它会话或其它机器，也不写会话日志。原始安全区不显示反馈行；灰色区与危险区都显示。

## 开启新会话：带上下文，但不是把垃圾一起搬走

DSH 原生 Fork 会把父会话事件前缀完整复制进子会话——上下文一字不差，但旧的日志负担也一起继承，新会话一开局仍然很重。

这个按钮走的是**本地精炼交接 + 新建轻会话**：

```mermaid
flowchart LR
  A["旧会话<br/>已提交事件"] -->|"Host 本地提炼<br/>零模型调用"| B["交接包<br/>目标 · 近况 · 文件 · 错误"]
  B --> C["新建会话<br/>同工作区 · 同 Agent 预设"]
  C --> D["标题：交接 · 原标题"]
  D --> E["交接包作为第一条消息<br/>投递上下文"]
  E --> F["自动打开新会话"]
  A -. "保留原样，不归档不删除" .-> A
```

交接包包含：

1. 原会话标题、id、工作区、Agent 预设与生成时间
2. 最初诉求与最近几条真实用户诉求（过滤 system-reminder、MNEMON 等运行时注入）
3. DSH 已有压缩摘要（存在时复用）
4. 最近助手最终可见回复（不抄内部 reasoning）
5. 最近触及的文件/路径、近期命令调用、失败的工具调用
6. 使用说明与原会话索引：这是节选不是完整日志，需要逐字核对时回原会话

行为细节：

- **不调用额外模型**：提炼全程本地、确定性、可复现；有长度上限，实测真实会话样本约 6.1k 字符 / 10.5 KB。
- **只在空闲时交接**：当前轮尚未收尾时按钮会提示等回复完成，避免只带走半截工作。
- **失败不丢上下文**：若新会话已建好但上下文投递失败，按钮变成「重试投递上下文」，复用同一 `sessionId` + `requestId` 只重试投递，不会重复建会话。
- **自动挂进原分组**：按原会话 cwd 匹配工作区，以 `workspaceId` 创建，新会话直接出现在侧栏的原工作区分组下；cwd 匹配不到任何工作区时才退回按目录创建（此时进「未分组」）。
- **新会话会正常调用模型**：打包零模型调用，但新会话收到第一条消息后会按正常流程回复。
- **新会话保留原会话入口**：交接生成的子会话在顶部健康度胶囊旁显示 `↩ 原会话 · 原标题`，点击直接跳回来源会话；普通会话不显示。来源从交接包首行的机器信封（`sourceSessionId` / `title`）识别，由 Host 投影 `sessionBaton` 的 `origin` 字段下发，随会话日志重放持久化（不依赖本机 localStorage，旧交接会话也能识别）。
- 旧会话保持原样；不自动归档、不删除、不压缩。旧会话日志只会多出这次命令的少量生命周期事件。

## 安装（npm / GitHub）

**方式一：npm（推荐）**

在 DSH 的 **插件 → 添加插件** 中填包名：

```text
dsh-session-baton
```

或指定版本 `dsh-session-baton@0.7.0`；npm 页面：https://www.npmjs.com/package/dsh-session-baton 。安装后按提示重载或重启 DSH。

**方式二：DSH 插件面板填 GitHub 地址**

```text
github:wzn16/dsh-session-baton
```

或完整 URL：`https://github.com/wzn16/dsh-session-baton`。DSH 会通过 Git 安装这个包并读取 `package.json` 里的 `dsh.bundle.patch`。安装后按提示重载或重启 DSH。

**方式三：克隆后从本地目录安装**

```sh
git clone https://github.com/wzn16/dsh-session-baton.git
```

然后在 **插件 → 添加插件** 选择克隆下来的目录，或让宿主 `plugin_manager install_bundle` 指向该绝对路径。

**装完确认**：会话顶部右侧出现 `● 安全 / ● 灰色 / ● 危险` 胶囊；点开能看到体量与事件条数两行刻度；插件管理页显示「会话接力 · Session Baton」。

> 要求：DSH `^0.3.0-rc.4 || ^0.4.0-rc.1`（已实测 `0.3.0-rc.4` 与 `0.4.0-rc.1`），Node.js >= 22。宿主 API 仍处 rc 阶段，升级 DSH 后建议先跑测试并实际点开一次浮层。

## 配置

阈值在 `cordis.patch.yml` 的插件行里改，默认：

```yaml
config:
  sizeMb:
    gray: 20
    red: 50
  events:
    gray: 5000
    red: 15000
  context:
    gray: 50
    red: 80
```

某一维非法（非数字、gray ≥ red 等）时仅该维回退默认值，不影响其它维。`context` 是百分比（0–100）。

**也可以在浮层里改**：点胶囊 → 底部「阈值设置」→ 三行数字（会话体量 MB / 事件条数 / 上下文 %，各 灰–红 两个值）→ 保存。这里改的是**本机覆盖**（localStorage `dsh-session-baton.thresholds`），优先级高于 `cordis.patch.yml` 的默认值；「恢复默认」一键清掉。

体感反馈的存在 localStorage，不写 Host 配置。清掉对应键或点按钮撤销即可回到纯规模档位。

## 隐私与边界

- 健康度投影是只读的：不轮询文件、不解压、不联网、不调用模型；只对已提交事件做 O(1) 累加。
- 交接提炼只读取当前会话已提交的事件，不把内容发到任何外部服务；是否调用模型只由新会话正常回复决定。
- 不自动归档、不删除或压缩旧会话，不修改历史消息。
- 体量和事件数是规模代理指标，不代表渲染进程实时内存占用；最终是否该换由你的体感反馈与实际卡顿共同决定。
- 已知限制：只在深色主题做过完整实机截图与交互复核；浅色主题、极窄窗口/触摸、整应用重启后的冷缓存恢复未实机验证。
- 「开启新会话」完整链路的参数与重试/幂等由单元测试覆盖；真实 UI 中受「未收尾轮次拒绝」与测试时界面切走限制，发布前未完成一次真实空闲点击的成功链路录屏。

## 开发与测试

零运行时依赖、零构建步骤：Host 是 ESM，Client 直接用 DSH Client Module Loader 注册到 `conversation.session.header.utilities` 槽位。

```sh
git clone https://github.com/wzn16/dsh-session-baton.git
cd dsh-session-baton
node --test test/*.test.mjs
```

33 项测试覆盖：

| 文件 | 覆盖 |
|---|---|
| `test/health.test.mjs` | 状态投影、配置回退（含 context 百分比阈值）、阈值边界、真实会话字节对账 |
| `test/handoff.test.mjs` | 交接包提炼、注入过滤、reasoning 隔离、长度上限、真实会话样本 |
| `test/host.test.mjs` | Host 注册投影与 `/session-baton-handoff` 命令、未收尾拒绝、错误码 |
| `test/client-flow.test.mjs` | 真实 `client.js` 工厂、新建/命名/投递/打开、投递失败幂等重试、体感合成与 120% 复评边界、上下文第三维口径与合并、apply 注册契约与 hook 顺序回归 |

```text
index.js              Host：sessionBaton 投影 + /session-baton-handoff 命令
lib/health.js         阈值、字节口径、分档纯函数
lib/handoff.js        本地会话交接包提炼
client.js             Client：顶部胶囊、详情浮层、体感反馈、交接流程
cordis.patch.yml      插件行与默认阈值
locale/*.json         插件管理页标题与描述（中/英）
assets/readme/        README 视觉
```

## 更新日志

见 [CHANGELOG.md](CHANGELOG.md)。当前 `0.7.0`：三维健康度（体量 / 事件数 / 上下文窗口占比）、体感校准（灰区+危险区）、短胶囊「开启新会话」、带上下文新建会话及新会话顶部的「原会话」回跳入口，共 38 项测试。

---

<details>
<summary><strong>English overview</strong></summary>

**dsh-session-baton** is a DeepSeek Harness plugin that adds a compact session-health pill to the conversation header.

- Measures decompressed durable log size and event count incrementally from committed events.
- Raw zones: safe, gray (reminder), danger. Gray copy is a heads-up, not a claim that the session is already slow.
- In the gray or danger zone you can answer how it actually feels: **Still smooth** turns this session green (“Smooth”) until a metric grows ~20% (so you can vouch for a session whose numbers say danger when it doesn't feel slow yet); **A bit laggy** raises it to danger immediately. Feedback is stored per session in localStorage.
- **开启新会话 / Open new session** distills the current session locally into a compact handoff (goals, recent intents, prior compaction summaries, final assistant replies, touched paths, commands, failed tool calls, source index) without an extra model call, creates a fresh session in the same workspace/preset, delivers the handoff as its first message, and opens it. The old session is left untouched. Failed delivery is retried idempotently without creating a duplicate session.
- Adds a third axis from DSH's built-in `contextPressure` projection: context-window occupancy (defaults 50% gray / 80% red), merged with size and event count by the strictest zone.
- Handoff child sessions keep a visible **origin session entry** (`↩ Origin · <title>`) beside the health pill; clicking it jumps back to the source session. The origin is read by the Host `sessionBaton` projection from the handoff envelope (`sourceSessionId` / `title`) and persists through log replay.
- On npm as [`dsh-session-baton`](https://www.npmjs.com/package/dsh-session-baton) (v0.7.0), no build step, zero runtime dependencies. Install via the DSH Plugins page by package name `dsh-session-baton`, from GitHub (`github:wzn16/dsh-session-baton`), or clone and add the local directory.
- Requires DSH `^0.3.0-rc.4 || ^0.4.0-rc.1` (tested on `0.3.0-rc.4` and `0.4.0-rc.1`) and Node.js >= 22. See [CHANGELOG.md](CHANGELOG.md) for the release history.

</details>

## License

[MIT](LICENSE) © 2026 wzn16
