# 通用设置「显示语言」+ 工作台国际化 · 增量设计（定稿）

> 状态：**已采纳，供实现直接使用**。所有路径相对项目根 `/Users/linanan/Desktop/编辑器`。
> 依据：源码实测扫描 + VS Code 官方文档 `code.visualstudio.com/docs/configure/locales` + Cursor/VS Code 切换流程检索。
> 本文已按 team-lead 拍板的 §9 十项决策定稿（见 §9）。决策 ⑩ 已按 T01 实际开工规格统一为**单文件完整字典**（废弃分片方案，理由见 §2.5）；本版为修订后的定稿。
> 本设计为只读调研产出，**不改动任何代码文件**；跨成员协调统一经 team-lead 中转，本轮不要求并行工程师做任何配合改动。

---

## 1. 现状摘要（实测，非推测）

| 项 | 实测结论 |
|---|---|
| 文案规模 | `preFix/` 下 **49 个文件、418 处**含中文的 UI 字面量/JSX 文本（唯一 367 条；设计阶段估算去重后 280–320 键，**T01 实际交付 421 键**）。含注释的中文不在其中（`workbench.stylex.ts` 129 处、`global.css` 32 处、`icons.tsx` 28 处、`monaco-adapter.ts` 35 处**全是注释**，无需改动） |
| 偏好链路 | `shared/protocol.ts` → `defaultPreferences`（首帧）→ `loadFix/services/preferences-service.ts`（`userData/preferences.json`，`read()` 已做 `{...defaultPreferences, ...value}` 合并）→ `loadFix/ipc/router.ts` → `loadFix/preload.ts` → `preFix/api/editor-api.ts` → `preFix/App.tsx`（`useState` + `updatePreferences` 写回） |
| **易漏的坑** | `loadFix/ipc/validators.ts::validatePreferences()` 是**白名单式强校验**。给 `Preferences` 加 `locale` 却不同步改这里，切换语言时 `writePreferences` 会直接抛错、设置保存失败 |
| 设置对话框 | `SettingsDialog.tsx` 通用页签**实际只有 6 项**：字体大小/自动换行/显示行号/制表符宽度/行内 Git blame/失焦自动保存。「主题」在 `App.tsx` 的活动栏设置**右键子菜单**里，不在对话框内。新增下拉可复用现成 `styles.settingsField / settingsFieldText / settingsFieldTitle / settingsFieldHint / settingsControl`（`workbench.stylex.ts:682-701`），**无需改 StyleX 文件** |
| 状态传导 | `preferences` 已是 `App` 顶层 state 并下发给 `EditorPane/DiffWorkspace/SettingsDialog`，是全应用唯一的偏好源；切换只需一次 `setPreferences` |
| 字符串被「冻结」的位置 | `App.tsx` 的 `BUILTIN_COMMANDS` 是**模块级常量**；`external-change.ts` 的 `DELETED_NOTICE/DIRTY_NOTICE`、`market-catalog.ts` 的 `demoExtensions` 也是模块级。这些不会随 re-render 变，必须改成「函数(t)」或「消息描述符」，否则切到 English 后仍是中文 |
| 运行时消息 | `notice`/`toast` 当前存**已翻译好的字符串**（`setNotice('打开文件失败')`、`showToast(...)`），是 67 处 App 文案的主要来源；`errorMessage(error, fallback)` 把 `error.message` 直接透出 |
| 扩展语言包 | `loadFix/extensions/manifest.ts` 的 `ManifestContributes` 只解析 themes/snippets/languages/commands/keybindings/menus/views/configuration，**确实没有 `localizations`**；用户装的 VS Code 中文语言包不会生效。本轮**不解析** `contributes.localizations`，也**不要求**并行工程师为此留任何接口（见决策 ⑨） |
| 主进程文案 | `loadFix/` 有 ~200 处中文字符串（多为 validator/内部错误），其中一小部分会经 `error.message` 透到渲染层的 notice/toast；原生对话框文案在 `router.ts:338-342`。按决策 ③ 属于 P1 动态数据，本轮不翻译 |
| 其它 | `index.html` 写死 `<html lang="zh-CN">` 与 `<title>本地代码编辑器</title>`；`package.json` **无任何 i18n 依赖**；测试用 `renderToStaticMarkup(<Component/>)` **不包 Provider**（关键：Context 必须有 zh-CN 默认值，否则现有单测全挂）；`vite.config.ts` 已有自定义 StyleX Babel 插件对**每个** `.ts/.tsx` 做 transform |
| 工作树 | 当前有 32 个已修改 + 大量未跟踪文件（历史累积）。**必须基于当前工作树改，不要 `git checkout` 回 HEAD**；`shared/protocol.ts` 与 `loadFix/ipc/validators.ts` 按段落/函数名合并，勿整文件覆盖 |

### 1.1 Cursor / VS Code 调研结论（查证）

VS Code 官方文档原文要点：

- 默认仅内置 English，其它语言依赖 Marketplace **Language Pack 扩展**；列表用 locale code：`en / zh-cn / zh-tw / fr / de / it / es / ja / ko / ru / pt-br / tr / pl / cs / hu`。
- `Ctrl+Shift+P` → **Configure Display Language** → 列出可用语言、**当前项高亮**；未安装语言包则自动安装；**"You are prompted to restart when you select a different display language"**。
- 该命令写入运行时参数文件 **`argv.json`**（也可经 `Preferences: Configure Runtime Arguments` 手改），**不是 `settings.json`**；`settings.json` 里的 `locale` 在 1.70+ 已弃用。
- `code --locale=fr` 单次会话覆盖；缺语言包时**回退 English**；启动时会检测 OS UI 语言并提示装语言包。

Cursor：VS Code fork，**完整复用**上述命令与语言包机制，实操为 `Cmd+Shift+P` → Configure Display Language → 选 `zh-cn` → 安装中文语言包 → **重启/Reload Window**；**没有**把它做进 Settings UI 下拉（检索到的所有教程都以命令面板为入口）。

**该抄什么**：① 名称与语义叫 `Display Language / 显示语言`、只管 UI 文案，不碰文件内容/编码/排序；② 持久值是 locale code、列表项用**语言自名** autonym（简体中文 / English，两种语言下显示一致、不翻译）；③ 当前语言高亮（原生 `<select value>` 天然满足）；④ 未知/缺失语言要有确定性回退；⑤「语言是运行时参数」这个思路（独立、可回退、有默认值）。

**不该抄什么**：

1. **语言包扩展机制 / `contributes.localizations`** —— 我们文案内置、只有 2 种语言，抄它要引入 NLS bundle 生成、缓存、版本匹配、扩展信任链，是纯冗余；且用户明确不为未来功能预留空壳（决策 ⑨）。
2. **重启 / Reload Window 提示** —— VS Code 必须重启是因为 NLS 资源在启动时由主进程注入 `VSCODE_NLS_CONFIG`；我们的字典在渲染层同步 import，React 重渲染即可，重启是纯倒退且需求明确「不需要重启」。
3. **新建 `argv.json` 或写 `settings.json` 的 `locale`** —— 会新增第二条持久化通道，与现有 `Preferences` 重复，且 `settings.json` 那条已被 VS Code 自己弃用。
4. **把命令面板当唯一入口** —— 需求明确放「通用设置」；命令面板最多作为 P2 附加入口。
5. **自动安装语言包 / 联网** —— 违反项目「不默认联网」约定。

**设计本身自带的 4 个非侵入属性**（不是"留口"，不新增任何函数/字段/分支，故不违反决策 ⑨）：① `SUPPORTED_LOCALES` + `LOCALE_LABELS` 单一清单，新增语言 = 加一份字典 + 清单一项 + 下拉一项，组件零改动；② 组件只依赖 `MessageKey`/`t`，不认识具体语言；③ `createTranslator()` 对未知 locale 回退 zh-CN，旧版本读到新版写入的 `ja` 不会白屏；④ `LocaleId` 用 BCP-47（决策 ④），未来若接语言包按 `zh-cn→zh-CN` 映射即可——本轮**不写映射函数、不写 `nlsFilesForLocale()`、不动 `manifest.ts`/`extension-store.ts`**。

---

## 2. 备选方案对比与推荐

### 2.1 文案外置策略（三选一）

| | A. 集中式字典 + `t()` hook ✅采纳 | B. 按组件就近资源 | C. 编译期替换 / 宏 |
|---|---|---|---|
| 形态 | **单个** `messages.ts` 存完整 `key → template` 字典（§2.5）+ `createTranslator(locale)` 纯函数 + `I18nProvider`/`useI18n()`；纯模块显式传 `t` | 每个组件旁 `X.i18n.ts`，`useI18n()` 按组件聚合 | 源码保留中文，Vite 插件按 locale 生成两份 bundle |
| 即时生效 | ✅ 同步重渲染，零 reload | ✅ | ❌ 必须整页重载/重启，**直接违反需求** |
| 类型安全 | ✅ `en satisfies Record<MessageKey,string>` 缺键即编译失败；`t('typo')`（示意假键，仅为演示编译期报错）、插值参数缺失编译失败；纯模块 `t` 参数由 TS 强制 | ⚠️ 校验分散在 49 份资源里，无法编译期保证 en 完整 | ❌ 无 key/插值/复数概念 |
| 防漏改 | ✅ 可写**源码扫描测试**：字典目录外出现中文 UI 字面量即 fail | ❌ 最难发现，漏改的中文安静留在自己文件里 | ⚠️ 源码本身永远是中文，扫不出漏改 |
| 对本项目代价 | 418 处一次性机械替换；421 键 × 2 份字典集中在**单个** `messages.ts`；`preFix/i18n/` 仅 3 个文件 | 49 个额外文件；「取消/关闭/保存/刷新」重复 N 份 | 需与 `vite.config.ts` 已有自定义 StyleX Babel 插件**叠加第二个 transform**，风险高、sourcemap/调试复杂 |
| 与 StyleX/JSX 混排 | ✅ 字典是纯 TS，完全不进 StyleX 链；JSX 里 `{t('toolbar.openFile')}` 与 `stylex.props(...)` 互不干扰 | ✅ | ⚠️ |
| 命令/菜单/Toast/aria/placeholder | ✅ 统一 `t('...')`（此处 `...` 为占位示意，非键名），含 `title`/`aria-label`/`placeholder`/`role=status` | ✅ | ⚠️ 动态拼接串难处理 |
| 插值与复数 | ✅ `{name}` 插值 + 按需 `.one/.other`（决策 ⑤） | 各自发明 | ❌ |
| **推翻条件** | 文案 > ~1500 条、需按功能懒加载、需外部翻译平台交付/运行时热更新、多团队并行审校 | 组件需独立发包/独立翻译、且团队强要求「改组件只改一个目录」 | 只需打包时定语言、不需运行时切换、或有 SSR/多语言 SEO 需求 |

**采纳 A。** 理由：① 唯一同时满足「即时生效 + 零重启 + 零新增依赖」；② 项目当前无 i18n 库，引入 i18next/react-intl 会带进 ICU 复数、异步命名空间、格式化器、后端插件等**全部用不上**的机制，违反「无冗余」，手写约 40 行 translator 足够；③ TypeScript 即校验器，`en` 与 `zhCN` 的键奇偶由编译器强制，这是「避免漏改导致中英混排」的最强一道闸；④ 共享键（`common.cancel`、`common.close`、`common.confirm`）能压掉 367→~300；⑤ 与现有自定义 StyleX 插件零耦合。
**代价**：一次性 ~418 处替换、约 300 键 × 2 语言的手工翻译；之后每加一条文案必须同时补两份字典（由 `satisfies` + 测试强制，不会悄悄漏）。
**明确不做**：不为「未来第 3 种语言」预写 locale 加载器、不写 `%key%` 解析、不写 ICU 复数引擎（见 §2.4）、不写语言包适配层（决策 ⑨）。

### 2.2 locale 状态与持久化

| | A. 复用 `Preferences` 加 `locale` ✅采纳 | B. 独立 `locale.json` + 新 IPC | C. renderer `localStorage` |
|---|---|---|---|
| 改动面 | `shared/protocol.ts` + `validators.ts` + `preferences-service.ts`；**preload/editor-api/router 零改动**（`Preferences` 类型透传） | 新增 service、2 个 IPC handler、preload + editor-api 各 2 处、validator、测试 | 最小 |
| 与现有通道 | ✅ 完全复用，`writePreferences` 一次写入 | ❌ 第二条持久化通道，与 `preferences.json` 语义重复 | ❌ 绕过项目「配置走主进程 userData」约定，清 profile 会丢 |
| 旧配置回退 | ✅ `read()` 已有 `{...default, ...value}`，天然回退 | 需另写 | 需另写 |
| **推翻条件** | 未来需要主进程在**渲染层加载前**就拿到 locale（原生菜单/系统对话框/`--locale` CLI）。届时把 locale 从 `Preferences` 镜像到主进程缓存即可，**不必新建文件** | 同上条件成立且要求「语言与编辑器偏好彻底解耦为不同文件」 | 永不推荐 |

**采纳 A。** `locale` 与 `fontSize/theme` 同为显示偏好，放一起语义一致；切一次 `updatePreferences({...preferences, locale})` 同时完成「状态更新 + 落盘」，无需事件总线。

**兼容性细则（必须实现）**：

- `validatePreferences` 改为 `if (value.locale !== undefined && !isLocaleId(value.locale)) throw ...` —— 允许缺失（前向兼容），拒绝非法值。
- `PreferencesService.read()` 在合并后追加一行归一：`locale: isLocaleId(value.locale) ? value.locale : DEFAULT_LOCALE`（防止未来新版写入的 `ja` 污染字典查找）。
- 默认值 `DEFAULT_LOCALE = 'zh-CN'`（**决策 ①**：现有用户升级后界面不变化，零感知）。
- 值用 BCP-47 `'zh-CN' | 'en'`（**决策 ④**），而非 VS Code 的 `'zh-cn'` —— 要写进 `document.documentElement.lang` 并可用于 `Intl.*`；映射规则只写进注释，本轮**不写映射函数**。
- **决策 ⑧**：locale **不同步主进程**，不新增 IPC、不新增主进程字段、不改 `router.ts`。

### 2.3 切换即时生效的传导

| 方式 | 评价 |
|---|---|
| **React Context + `useI18n()` ✅采纳** | 显式、可测、无全局可变状态。`App` 用 `createTranslator(preferences.locale)`（工厂函数，非 hook），并把整棵树包在 `<I18nProvider locale={...}>` 内；**Context 默认值 = `{locale:'zh-CN', t: zhT}`**，因此现有 `renderToStaticMarkup(<C/>)` 单测**一行都不用改**，且新增英文单测显式包 `<I18nProvider locale="en">` 即可。纯模块（~10 个）显式接 `t: Translate` 参数 |
| 事件总线 / CustomEvent | 每个组件要自己 `useState` + 订阅 + 卸载，49 份样板；首帧还需补一次同步读，容易闪中文。否决 |
| 状态提升逐层 props | `t` 要穿过 49 个组件的 props，改动面爆炸。否决 |
| 模块级 `currentLocale` + `useSyncExternalStore` | 纯模块可直接 `import { t }`，无 prop drilling；但引入全局可变单例，Vitest 用例间需 reset，且「某处忘了重新订阅」很难查。不采纳 |

**关键约束**：**纯模块不给 `t` 设默认参数**（`t = zhT` 看似省事，但会让「忘了传 t」静默显示中文，正是要防的漏改）；由 TypeScript 强制所有调用点显式传 `t`，漏一处就编译失败。组件侧的漏改则由 §6 的源码扫描测试兜住。

### 2.4 动态消息（notice / toast / 错误消息）与复数

- **决策 ⑦：采用消息描述符**。`notice: Message | undefined`、`ToastMessage.message: Message`，`Message = {kind:'key', key, params?} | {kind:'raw', text}`；`msg(key, params)` / `raw(text)` / `resolve(message, t)` 三个小函数（约 15 行）。`errorMessage(error, fallback: Message): Message` 在 `error instanceof Error` 时返回 `raw(error.message)`（主进程/扩展来的文本是**数据**，不翻译，对应决策 ③）。渲染时 `<p>{notice && resolve(notice, t)}</p>`。
  - 收益：67 处 `setNotice/showToast` 本来就要改成 `t(...)`，改成 `msg(...)` 是**同一次编辑**，不增加工作量；且**切换瞬间已显示的 Toast/对话框会立即重译**，无残留中文。
  - 代价：`StatusToast`、`AccessibleDialog` 多一个 `resolve` 调用；`tests/status-toast.test.tsx` 需小幅调整。
- **决策 ⑤：复数按需处理，不引入 ICU / `Intl.PluralRules` 引擎**。仅对**确有单复数差异**的约 10 处文案（`N 项改动`、`N 个文件中有 M 个结果`、`这 N 个文件…`、`注册了 N 个命令`、`领先上游 N 个提交` 等）使用显式 `.one` / `.other` 成对键 + `translate.ts` 内一个约 6 行的 `tCount(t, base, count, extra?)` 按 `count===1` 选键；`tests/i18n-messages.test.ts` 强制成对出现。**无差异的文案一律单键**，不制造空壳。
- `formatRelativeTime(time, now, t)` 注入 `t` 处理「刚刚 / N 分钟前」；其绝对日期分支（`YYYY-MM-DD`）保持数字格式，不随 locale 变化。
- **插值**：只支持 `{name}` 单花括号，`format()` 用 `String.replace(/\{(\w+)\}/g, ...)`；占位符集合的中英一致性由测试强制（防止英文漏 `{count}` 导致数字消失）。
- **决策 ⑥：切换不弹 Toast**，界面即时可见，不需要额外反馈。

### 2.5 单文件完整字典（决策 ⑩ 修订版，对齐 T01 已开工规格）

**定稿**：`preFix/i18n/messages.ts` 是**单文件完整字典**，由 **T01 一次性建全**（已交付 `zhCN` + `en` 各 **421 键**，覆盖 §5 中 49 文件 418 处文案；设计阶段估算 280–320 键，键集以文件为准）；`preFix/i18n/` 只有 3 个文件：`messages.ts` / `translate.ts` / `I18nProvider.tsx`。**T02/T03/T04 完全不碰字典**，只做源码里的 `t()` 替换。

```ts
// preFix/i18n/messages.ts（唯一文案源，唯一写者：T01）
export const LOCALE_LABELS: Record<LocaleId, string> = {
  'zh-CN': '简体中文', en: 'English'   // autonym，不参与翻译
};
export const zhCN = {
  'app.title': '本地代码编辑器',
  'common.cancel': '取消',
  'settings.displayLanguage': '显示语言'
  /* …共 421 键，按 area.subject 命名；此处仅示意 3 个真实键… */
} as const satisfies Readonly<Record<string, string>>;
export type MessageKey = keyof typeof zhCN;
export const en = {
  'app.title': 'Local Code Editor',
  'common.cancel': 'Cancel',
  'settings.displayLanguage': 'Display Language'
  /* …必须与 zhCN 键完全一致，缺/多一个键 tsc 直接报错… */
} as const satisfies Readonly<Record<MessageKey, string>>;
export const DICTIONARIES = { 'zh-CN': zhCN, en } as const;
```

**为什么废弃分片**（team-lead 决策）：分片方案要求 T02/T03/T04 三条并行线**同时编辑同一个 `messages.ts`**（各追加 1 行 import + 1 处 spread）。本项目此前已多次因并发写 / 编辑器旧缓冲覆盖导致改动丢失，这是必须规避的实测风险。单文件方案下 **T01 是字典的唯一写者**，三条替换线零共享写；`en satisfies Record<MessageKey,string>` 同样在编译期保证中英键奇偶，不需要分片内自校验，也不需要 `shards/` 目录、合并骨架或 `labels.ts` 拆分。

**分工约束（工程师必读）**：

- T01 依据 §5 的 49 文件清单**预先建全键表**（已交付 421 键，含 `common.*` 共享键、`notice.*` 动态消息键、`toast.dismiss` 关闭提示 aria、`dialog.discardMany.one` / `.other` 等成对复数键）；本行与下方模板中的键名仅为结构示意，真实键集以 `messages.ts` 的 `zhCN` 为准。T02/T03/T04 只读字典、只改自己的源码文件。
- T02/T03/T04 **不改 `preFix/i18n/**`**；替换时若发现字典缺键，**不要自行追加**，回报 team-lead，由 T01 统一补键（`zhCN` + `en` 各一行）后再继续。
- 缺键时 `t('unknown.key')`（示意假键，非真实键、禁止照抄）会由 TypeScript 直接报错，天然阻断「先写个中文凑合」的绕路；`tests/i18n-coverage.test.ts` 再从源码侧兜底。

**推翻条件**：未来文案超过 ~1500 条、需按功能懒加载、或需外部翻译平台按模块交付 / 多人并行审校时，再考虑按前缀拆分为多个字典文件；届时须同时建立「单一写者」或合并构建流程，避免重现并发写冲突。当前 418 处 / ~300 键规模下，单文件是最简单且风险最低的形态。

---

## 3. 数据结构与接口定义

> **⚠️ 键名权威约定（所有工程师必读）**
> **所有键名以 `preFix/i18n/messages.ts` 的 `zhCN` 为准，按中文原文 grep 定位；本文档正文中的示例键名仅为示意，不构成契约。** 特别地，`t('typo')` / `t('unknown.key')` / `t('unknown')` / `t('not.a.key')` 是演示「编译期报错 / 运行时回退」的**假键**，字典里并不存在，禁止照抄进代码。
> 字典已由 T01 交付，共 **421 键**（`zhCN` + `en` 各 421）；本文各处「约 300 键 / 280–320 键」均为设计阶段估算，一律以已交付文件为准。下方接口代码块与 §2.5 模板均为结构示意（含引号风格、只列 3 个真实键），不替代实际文件。
> **T02/T03/T04 发现缺键不得自行追加，须回报 team-lead 由 T01 统一补键。**

```ts
// ── shared/protocol.ts（追加）────────────────────────────
export const SUPPORTED_LOCALES = ['zh-CN', 'en'] as const;
export type LocaleId = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: LocaleId = 'zh-CN';   // 决策 ①
export function isLocaleId(value: unknown): value is LocaleId {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}
export interface Preferences {
  fontSize: number; wordWrap: boolean; lineNumbers: boolean; tabSize: TabSize;
  theme: ThemeId; gitBlameInline: boolean; autoSave: AutoSaveMode;
  /** 工作台显示语言；旧配置缺字段时由 defaultPreferences 回退 zh-CN。 */
  locale: LocaleId;
}
// defaultPreferences 追加 locale: DEFAULT_LOCALE

// ── preFix/i18n/messages.ts ── 单文件完整字典，见 §2.5 ───
// 唯一文案源；由 T01 一次性建全，T02/T03/T04 只读、不写入
export const LOCALE_LABELS: Record<LocaleId, string> = {
  'zh-CN': '简体中文', en: 'English'   // autonym：两种界面语言下显示一致，不参与翻译
};
export const zhCN = { /* 约 300 键 */ } as const satisfies Readonly<Record<string, string>>;
export type MessageKey = keyof typeof zhCN;
export const en = { /* 键与 zhCN 完全一致 */ } as const satisfies Readonly<Record<MessageKey, string>>;
export const DICTIONARIES = { 'zh-CN': zhCN, en } as const;

// ── preFix/i18n/translate.ts ────────────────────────────
type Names<S extends string> = S extends `${string}{${infer P}}${infer R}` ? P | Names<R> : never;
type Params<K extends MessageKey> = { [P in Names<typeof zhCN[K]>]: string | number };
type Args<K extends MessageKey> = keyof Params<K> extends never ? [] : [params: Params<K>];

export type Translate = <K extends MessageKey>(key: K, ...args: Args<K>) => string;
export type Message =
  | { kind: 'key'; key: MessageKey; params?: Record<string, string | number> }
  | { kind: 'raw'; text: string };

export function createTranslator(locale: LocaleId): Translate;  // 未知 locale → 回退 zhCN
export const zhT: Translate;                                     // = createTranslator('zh-CN')，仅测试用
export function format(template: string, params?: Record<string, string | number>): string;
export function msg<K extends MessageKey>(key: K, ...args: Args<K>): Message;
export function raw(text: string): Message;
export function resolve(message: Message, t: Translate): string;
export function tCount(t: Translate, base: string, count: number, extra?: Record<string, string | number>): string;

// ── preFix/i18n/I18nProvider.tsx ────────────────────────
export interface I18nContextValue { locale: LocaleId; t: Translate }
// 默认 { locale: 'zh-CN', t: zhT } —— 保证无 Provider 的单测仍渲染中文
export function I18nProvider(props: { locale: LocaleId; children: ReactNode }): JSX.Element;
export function useI18n(): I18nContextValue;
export function useT(): Translate;   // = useI18n().t，纯方便
```

**`I18nProvider` 的两个副作用（缺一不可）**：`useEffect` 内 `document.documentElement.lang = locale`、`document.title = t('app.title')`；`index.html` 的静态值仅作 bootstrap 首帧（`<html lang="zh-CN">` 保留不动，运行时覆盖）。

**`SettingsDialog` 新增控件**（复用现有样式，零 StyleX 改动）：

```tsx
<div {...stylex.props(styles.settingsField)}>
  <div {...stylex.props(styles.settingsFieldText)}>
    <label htmlFor="setting-locale" {...stylex.props(styles.settingsFieldTitle)}>
      {t('settings.displayLanguage')}
    </label>
    <span {...stylex.props(styles.settingsFieldHint)}>{t('settings.displayLanguageHint')}</span>
  </div>
  <select id="setting-locale" {...stylex.props(styles.settingsControl)}
    value={preferences.locale}
    onChange={(e) => onChange({ ...preferences, locale: e.target.value as LocaleId })}>
    {SUPPORTED_LOCALES.map((id) => <option key={id} value={id}>{LOCALE_LABELS[id]}</option>)}
  </select>
</div>
```

下拉放在通用设置**第一项**（对齐 Cursor/VS Code 把语言置于显眼位置），不新增页签、不新增组件文件、不加「跟随系统」选项（决策 ②）。

```mermaid
classDiagram
    class Preferences {
        +number fontSize
        +boolean wordWrap
        +boolean lineNumbers
        +TabSize tabSize
        +ThemeId theme
        +boolean gitBlameInline
        +AutoSaveMode autoSave
        +LocaleId locale
    }
    class LocaleConfig {
        <<module shared/protocol>>
        +SUPPORTED_LOCALES readonly LocaleId[]
        +DEFAULT_LOCALE LocaleId
        +isLocaleId(value) boolean
    }
    class PreferencesService {
        -string file
        +read() Promise~Preferences~
        +write(value) Promise~void~
    }
    class validatePreferences {
        <<module loadFix/ipc/validators>>
        +asserts value is Preferences
    }
    class messages {
        <<module preFix/i18n/messages 单文件>>
        +zhCN 完整字典
        +en 完整字典
        +DICTIONARIES
        +MessageKey type
        +LOCALE_LABELS
        +en satisfies Record~MessageKey,string~
        +唯一写者 T01
    }
    class translate {
        <<module preFix/i18n/translate>>
        +Translate type
        +Message type
        +createTranslator(locale) Translate
        +msg(key,params) Message
        +raw(text) Message
        +resolve(msg,t) string
        +tCount(t,base,count) string
        +zhT Translate
    }
    class I18nProvider {
        +LocaleId locale
        +ReactNode children
        +useEffect() set html lang + document.title
    }
    class useI18n {
        <<hook>>
        +I18nContextValue
    }
    class App {
        -Preferences preferences
        -Message notice
        -ToastMessage toast
        +updatePreferences(next) void
        +showToast(msg) void
    }
    class SettingsDialog {
        +Preferences preferences
        +onChange(next) void
    }
    class WorkbenchComponent {
        <<Toolbar / StatusBar / GitPanel / ...>>
        +render with t()
    }
    class PureModel {
        <<git-panel-model / diff-session / external-change / ...>>
        +fn(..., t: Translate) string
    }
    LocaleConfig <|.. Preferences : locale 类型
    Preferences <-- PreferencesService : 读写/归一
    Preferences --> validatePreferences : IPC 写入前校验
    messages <-- translate : 生成 Translate
    translate <-- I18nProvider : createTranslator(locale)
    I18nProvider --> useI18n : 提供 Context（默认 zh-CN）
    App --> I18nProvider : 包裹整棵树（locale=preferences.locale）
    App --> translate : createTranslator + msg/raw
    App --> SettingsDialog : preferences / onChange
    SettingsDialog --> useI18n : t()
    WorkbenchComponent --> useI18n : t()
    PureModel ..> translate : 由调用方显式传入 Translate
```

---

## 4. 程序调用流程

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户
    participant SD as SettingsDialog
    participant A as App
    participant API as editorAPI(preload)
    participant R as IpcRouter
    participant V as validatePreferences
    participant PS as PreferencesService
    participant P as I18nProvider
    participant C as 各组件 useI18n()
    participant D as document

    Note over A,PS: 启动路径
    A->>API: readPreferences()
    API->>R: invoke editor.readPreferences
    R->>PS: read()
    PS->>PS: {...defaultPreferences, ...file, locale: 归一}
    PS-->>A: Preferences(locale=zh-CN 或已存的 en)
    A->>A: setPreferences → 首帧即正确语言
    A->>P: <I18nProvider locale={preferences.locale}>
    P->>translate: createTranslator(locale)
    P->>D: html.lang=locale; document.title=t('app.title')
    C->>P: useI18n() → {locale,t}
    C-->>U: 渲染对应语言（无 reload / 无重启）

    Note over U,C: 切换路径
    U->>SD: 显示语言下拉选 English
    SD->>A: onChange({...preferences, locale:'en'})
    A->>A: setPreferences(next) 同步触发重渲染
    A->>API: writePreferences(next)（异步落盘，不阻塞 UI）
    API->>R: invoke editor.writePreferences
    R->>V: validatePreferences(payload)
    V-->>R: ok（locale ∈ SUPPORTED_LOCALES）
    R->>PS: write(payload) → userData/preferences.json
    A->>P: locale='en'（props 变更）
    P->>translate: useMemo(createTranslator('en'))
    P->>D: html.lang='en'; document.title=t('app.title')
    P-->>C: Context 值变更 → 全部订阅组件重渲染
    C-->>U: 全量英文（含正在显示的 Toast / ConfirmDialog，因其存 Message 描述符，立即重译）
    Note over A,U: 切换不弹 Toast（决策 ⑥）；重启后 read() 读回 locale:'en'；缺字段/非法值 → zh-CN
```

---

## 5. 文件清单

**新增（i18n 框架，全部纯 TS/TSX，不进 StyleX 编译链；无新增 npm 依赖）**：

| 文件 | 归属 | 职责 |
|---|---|---|
| `preFix/i18n/messages.ts` | T01（**唯一写者**） | **单文件完整字典**：已交付 421 键 `zhCN` + `en`、`LOCALE_LABELS`、`DICTIONARIES`、`MessageKey`；`en satisfies Record<MessageKey,string>` 保证键奇偶。**键名唯一权威** |
| `preFix/i18n/translate.ts` | T01 | `Translate`/`Message` 类型、`createTranslator`、`format`、`msg/raw/resolve`、`tCount`、`zhT` |
| `preFix/i18n/I18nProvider.tsx` | T01 | Context（默认 zh-CN）+ Provider + `useI18n/useT` + html/lang/title 副作用 |
| `tests/i18n-messages.test.ts` | T01 | 双向键集合相等、无重复键、占位符集合一致、插值、未知键/未知 locale 回退、`.one/.other` 成对 |
| `tests/i18n-coverage.test.ts` | T01 | **源码扫描**：`preFix/**/*.{ts,tsx}` 除 `preFix/i18n/**` 与显式白名单外，禁止出现含中文的字符串字面量 / JSX 文本（剥注释） |

> **`preFix/i18n/` 只有 3 个文件**（`messages.ts` / `translate.ts` / `I18nProvider.tsx`），无 `shards/`、无 `labels.ts`、无 `catalog/`、无空占位文件（决策 ⑨ / ⑩）。`messages.ts` 由 T01 一次建全；**T02/T03/T04 不写入任何 `preFix/i18n/**` 文件**，只读字典取键。

**修改（契约层，T01）**：`shared/protocol.ts`、`loadFix/ipc/validators.ts`、`loadFix/services/preferences-service.ts`、`tests/ipc-validators.test.ts`、`tests/preferences-service.test.ts`、`index.html`（仅保留 bootstrap 值，可选）。
**不改**：`loadFix/preload.ts`、`preFix/api/editor-api.ts`、`loadFix/ipc/router.ts`（`Preferences` 类型透传，加字段自动生效；决策 ⑧ 不向主进程同步 locale）——这是本方案「低冗余」的核心证据。

**修改（渲染层 P0 全量 49 文件，括号内为中文 UI 字面量数）**：

| 组 | 文件 |
|---|---|
| 应用外壳 / 全局 UI（T02） | `preFix/App.tsx`(67)、`workbench/SettingsDialog.tsx`(12)、`workbench/CommandPalette.tsx`(6)、`workbench/StatusBar.tsx`(10)、`workbench/Toolbar.tsx`(5)、`workbench/ActivityBar.tsx`(2)、`workbench/ContextMenu.tsx`(2)、`workbench/ConfirmDialog.tsx`(1)、`workbench/ConflictDialog.tsx`(3)、`workbench/RecoveryDialog.tsx`(2)、`workbench/ExtensionRequestDialog.tsx`(7)、`workbench/StatusToast.tsx`(1)、`workbench/Tabs.tsx`(2)、`workbench/SplitPane.tsx`(1)、`ui/radix-boundary.tsx`(1)、`index.html` |
| 主区 / 编辑器 / 差异 / 终端 / 调试（T03） | `workbench/TerminalPanel.tsx`(35)、`workbench/DiffWorkspace.tsx`(17)、`workbench/DiffOverviewRuler.tsx`(5)、`workbench/DiffPane.tsx`(4)、`workbench/DiffSidePane.tsx`(2)、`workbench/DiffSplitPane.tsx`(2)、`workbench/EditorPane.tsx`(3)、`workbench/DebugToolbar.tsx`(6)、`workbench/WebviewPanel.tsx`(2)、`workbench/editor-context-menu.ts`(8)、`workbench/diff-session.ts`(8)、`workbench/blame-inline.ts`(3)、`workbench/debug-model.ts`(1)、`workbench/use-debug-session.ts`(6) |
| 侧栏 / 市场 / Git / 数据模块（T04） | `workbench/GitPanel.tsx`(56)、`workbench/GitGraphPanel.tsx`(17)、`workbench/ExplorerPane.tsx`(20)、`workbench/ExtensionDetails.tsx`(20)、`workbench/ExtensionsPanel.tsx`(16)、`workbench/SearchPanel.tsx`(8)、`workbench/ExtensionViewsPanel.tsx`(6)、`workbench/ExtensionSettingsPane.tsx`(3)、`workbench/RenameDialog.tsx`(4)、`workbench/FileTree.tsx`(1)、`workbench/git-panel-model.ts`(13)、`workbench/git-graph-model.ts`(4)、`workbench/search-panel-model.ts`(4)、`workbench/external-change.ts`(2)、`extensions/market-catalog.ts`(10)、`extensions/use-extension-market.ts`(2)、`extensions/use-extension-settings.ts`(2)、`git/use-git.ts`(1)、`core/document-controller.ts`(4)、`core/document-registry.ts`(1) |

**需同步更新的既有单测**（纯模块签名变化，约 8 个）：`tests/search-panel-model.test.ts`、`tests/git-panel-model.test.ts`、`tests/git-graph-model.test.ts`、`tests/blame-inline.test.ts`、`tests/diff-session.test.ts`、`tests/external-change.test.ts`、`tests/editor-context-menu.test.ts`、`tests/status-toast.test.tsx`。
**渲染类单测无需改动**（`command-palette` / `context-menu` / `git-panel` / `extension-details` 等）——Context 默认 zh-CN。

---

## 6. 范围收敛与「零中英混排」验收方法

### P0（必须，本轮交付）

1. 通用设置中的「显示语言」下拉（简体中文 / English）+ 即时生效 + 持久化 + 旧配置回退 + validator 放行。
2. §5 中 **49 个文件的全部 418 处**渲染层自有文案：工具栏按钮、活动栏标签/`aria-label`/`title`、状态栏（含 `↑N/↓N` 的 tooltip）、页签/关闭按钮 aria、命令面板（标题/placeholder/空状态/`· 未激活`/`formatKeybinding`）、所有右键菜单（编辑器/资源管理器/设置菜单/主题子菜单）、全部对话框（确认/重命名/冲突/恢复/扩展请求/扩展消息）、底部面板页签（问题/输出/调试控制台/终端）、资源管理器、搜索、Git 面板与提交图、扩展市场/详情/设置/视图、差异工作区（改动前/后/加载/错误/二进制/截断）、行内 blame 与 hover、调试工具栏与调试控制台行、Toast 与 notice、`placeholder`、所有 `aria-label`。
3. `<html lang>` 与 `document.title` 联动。
4. 模块级「冻结」文案全部改造：`BUILTIN_COMMANDS`（改为 `builtinCommands(t)` + `useMemo`）、`DELETED_NOTICE/DIRTY_NOTICE`（改为 `t` 注入）、`demoExtensions`（改为 `demoCatalog(t)` 工厂）、`statusLabel`/`formatRelativeTime`/`describeOutcome`/`diff-session` 标题、`inlineBlameText/Hover`。

### P1（可延后，按决策 ③ 登记为「动态数据」）

- 扩展**贡献**的命令标题 / 视图名 / 配置项描述 / 状态栏项（来自 `package.nls*.json` 与扩展运行时）。
- 主进程 `error.message` 透出的错误文案（`git-service`/`file-service`/`codec`/validators）与 `router.ts` 的原生系统对话框按钮与说明文案。
- 扩展 Webview 内的 HTML 内容、远端市场返回的描述文本、文件名 / Git 提交信息 / 作者名等业务数据。

**决策 ③ 已明确：英文模式下上述内容出现中文，不算验收不通过，只需在验收报告中登记说明。** 这些是数据而非 UI chrome，英文模式保持原文本符合 Cursor/VS Code 行为（语言包只翻译产品自身文案）。本轮**不**做主进程错误码结构化、**不**同步 locale 到主进程（决策 ⑧）。

### P2（明确不做）

`contributes.localizations` 解析、语言包扩展、`nlsFilesForLocale()` 之类的适配函数（决策 ⑨）、`--locale` CLI、跟随系统语言（决策 ②）、Settings UI 之外的命令面板入口、第 3 种语言、翻译平台接入。

### 「怎么验收没有中英混排」（四道闸，缺一不可，边界按决策 ③）

1. **编译闸**：`npm run typecheck`。`messages.ts` 内 `en satisfies Record<MessageKey,string>` 保证键齐全；`t()` 的 key/插值参数类型安全；纯模块漏传 `t` 直接编译失败。反例验证：故意删 `en` 里一个键，必须报错。
2. **字典闸**（`tests/i18n-messages.test.ts`）：双向键集合相等；无重复键、无空值；中英占位符集合完全一致（防 `{count}` 漏写）；所有 `.one` 必有 `.other`；未知键（示意假键，测试内写 `t('unknown' as MessageKey)` 绕过编译期）运行时不崩溃且回退；非法 locale 回退 zh-CN。
3. **源码闸**（`tests/i18n-coverage.test.ts`，最关键）：遍历 `preFix/**/*.{ts,tsx}`，剥离注释后扫描字符串字面量与 `>中文<`，除 `preFix/i18n/**` 与白名单外**必须为 0**。这条同时保证「以后新增文案不会绕过字典」——是防漏改的长期机制，不是一次性检查。
4. **运行闸**（人工 + 单测）：`en` 下逐屏走查并截图：工具栏 / 活动栏 / 状态栏 / 四个侧栏 / 扩展市场与详情 / 设置对话框（含下拉选中态）/ 命令面板 / 两处右键菜单 / 全部对话框 / 终端与调试面板 / 差异工作区 / Toast / 提交图 hover / `aria-label`（DevTools Accessibility 树）/ `<html lang>` / 窗口标题。再切回 `zh-CN` 复核中文无缺失；`preferences.json` 检查 `locale`；重启复核保留。
   - 补充渲染单测：对 `Toolbar`、`StatusBar`、`CommandPalette`、`SettingsDialog`、`ConfirmDialog`、`StatusToast` 各加一条 `<I18nProvider locale="en">` 断言「输出不含 `[\u4e00-\u9fff]` 且含预期英文」。
   - 单独验证**决策 ⑦**：切换瞬间保持一个 Toast/notice 打开，断言其文本立即变为英文。

---

## 7. 有序任务列表（≤5 个任务，按依赖排序）

| ID | 任务 | 主要文件（相对路径） | 依赖 | 优先级 |
|---|---|---|---|---|
| **T01** | **项目基础设施：locale 契约 + 单文件完整字典 + i18n 框架 + 守护测试** | **新增** `preFix/i18n/messages.ts`（**一次性建全 49 文件 418 处文案对应的 zh-CN/en 完整键表**，已交付 421 键，为唯一权威）、`translate.ts`、`I18nProvider.tsx`、`tests/i18n-messages.test.ts`、`tests/i18n-coverage.test.ts`；**改** `shared/protocol.ts`、`loadFix/ipc/validators.ts`、`loadFix/services/preferences-service.ts`、`tests/ipc-validators.test.ts`、`tests/preferences-service.test.ts`、`index.html`。职责：定义 `LocaleId/SUPPORTED_LOCALES/isLocaleId`、给 `Preferences` 加 `locale`、validator 放行与 read 归一、实现 translator/Message/Provider、**建全字典且为唯一写者**、建立 3 道自动闸。**不改 preload / editor-api / router；`preFix/i18n/` 恰为 3 个文件** | — | P0 |
| **T02** | **应用外壳、全局 UI 与显示语言下拉** | `preFix/App.tsx`（`createTranslator` + `I18nProvider` 包裹 + notice/toast 改 Message + `BUILTIN_COMMANDS` 改工厂 + activityItems/settingsMenuItems/三个 ConfirmDialog/notice 对话框全部 `t()`）、`preFix/workbench/SettingsDialog.tsx`（**新增下拉** + 6 项文案）、`Toolbar.tsx`、`StatusBar.tsx`、`ActivityBar.tsx`、`Tabs.tsx`、`SplitPane.tsx`、`ContextMenu.tsx`、`CommandPalette.tsx`、`ConfirmDialog.tsx`、`ConflictDialog.tsx`、`RecoveryDialog.tsx`、`ExtensionRequestDialog.tsx`、`StatusToast.tsx`、`preFix/ui/radix-boundary.tsx`。**不改 `preFix/i18n/**`，只读字典；发现缺键不要自行追加，回报 team-lead 由 T01 统一补键** | T01 | P0 |
| **T03** | **主区 / 编辑器 / 差异 / 终端 / 调试文案外置** | `preFix/workbench/TerminalPanel.tsx`、`DiffWorkspace.tsx`、`DiffPane.tsx`、`DiffSidePane.tsx`、`DiffSplitPane.tsx`、`DiffOverviewRuler.tsx`、`EditorPane.tsx`、`DebugToolbar.tsx`、`WebviewPanel.tsx`、`editor-context-menu.ts`、`diff-session.ts`、`blame-inline.ts`、`debug-model.ts`、`use-debug-session.ts`；纯模块签名加 `t: Translate`（**不设默认值**）。**不改 `preFix/i18n/**`，只读字典；发现缺键不要自行追加，回报 team-lead 由 T01 统一补键** | T01 | P0 |
| **T04** | **侧栏 / 市场 / Git 面板与数据模块文案外置** | `preFix/workbench/GitPanel.tsx`、`GitGraphPanel.tsx`、`ExplorerPane.tsx`、`ExtensionDetails.tsx`、`ExtensionsPanel.tsx`、`ExtensionViewsPanel.tsx`、`ExtensionSettingsPane.tsx`、`SearchPanel.tsx`、`RenameDialog.tsx`、`FileTree.tsx`、`git-panel-model.ts`、`git-graph-model.ts`、`search-panel-model.ts`、`external-change.ts`、`preFix/extensions/market-catalog.ts`（`demoCatalog(t)`）、`use-extension-market.ts`、`use-extension-settings.ts`、`preFix/git/use-git.ts`、`preFix/core/document-controller.ts`、`document-registry.ts`。**不改 `preFix/i18n/**`，只读字典；发现缺键不要自行追加，回报 team-lead 由 T01 统一补键** | T01 | P0 |
| **T05** | **测试迁移、全量回归与双语验收** | `tests/` 下 ~8 个纯模块单测传 `zhT`；新增英文渲染断言与「切换瞬间 Toast 立即重译」断言；跑 `npm run typecheck` / `npm test` / `npm run build`；按 §6 运行闸双语走查并出结论（含决策 ③ 的 P1 登记说明）；确认 `preferences.json` 落盘与重启保留 | T02, T03, T04 | P0 |

> T02/T03/T04 **互不依赖、可并行**（源码文件集合完全不相交），共同只依赖 T01；T05 收口。
> **零共享写**：`preFix/i18n/messages.ts` 由 T01 独占写入，T02/T03/T04 完全不编辑 `preFix/i18n/**`，只从字典读键做 `t()` 替换，因此三条并行线之间不存在任何共享文件写冲突（这正是废弃分片方案的理由，见 §2.5）。若替换中发现字典缺键，**不要自行追加**，回报 team-lead 由 T01 统一补键。
> **键名以 `preFix/i18n/messages.ts` 的 `zhCN`（已交付 421 键）为唯一权威，按中文原文 grep 定位；本文档示例键名仅为示意、不构成契约（完整约定见 §3 醒目提示）。**
> **依赖图**：

```mermaid
graph LR
  T01[T01 基础设施/契约/单文件字典] --> T02[T02 外壳+设置下拉]
  T01 --> T03[T03 主区/编辑器/终端/调试]
  T01 --> T04[T04 侧栏/市场/Git]
  T02 --> T05[T05 回归与双语验收]
  T03 --> T05
  T04 --> T05
```

### ⚠️ 与并行工程师的冲突矩阵

并行工程师在改：`loadFix/extensions/manifest.ts`、`loadFix/extensions/extension-store.ts`、`preFix/extensions/declarative-host.ts`、`preFix/editor/monaco-adapter.ts`、`preFix/styles/workbench.stylex.ts`（main 网格）。**本轮跨成员协调一律经 team-lead 中转；本设计不要求并行工程师做任何配合改动**（决策 ⑨）。

| 本设计任务 | 直接文件冲突 | 间接风险 / 处理 |
|---|---|---|
| T01 | **无**（`shared/protocol.ts`/`validators.ts`/`preferences-service.ts` 不在其列表） | 工作树有 32 个已修改 + 大量未跟踪文件，**基于当前工作树改，勿 `git checkout` 回 HEAD**。`validators.ts` 按函数名合并 `validatePreferences`，勿整文件覆盖 |
| T02 | **无**。新增下拉复用 `styles.settingsField*`，**不编辑 `workbench.stylex.ts`**，与 main 网格零冲突 | 若对方重命名/删除 `settingsField/settingsControl` 等键，T02 会 typecheck 失败 → 交付前跑 `npm run typecheck` 即可发现 |
| T03 | **无**（对方改 `monaco-adapter.ts`，我们改 `EditorPane.tsx`；`monaco-adapter.ts` 的 35 处中文全是注释，本设计不动它） | 建议动手前经 team-lead 确认 `EditorPane.tsx` 当前无未提交改动 |
| T04 | **无**（对方改 `manifest.ts`/`extension-store.ts`/`declarative-host.ts`，我们改 `use-extension-market.ts`/`market-catalog.ts`） | 若对方调整 `DeclarativeBundle`/`ExtensionSummary` 字段，T04 的扩展面板可能需联动；本轮**不要求**对方为 locale/NLS 留任何接口 |
| T05 | 无 | 全量 `npm test` 会覆盖对方正在改的扩展测试，建议等对方改动落定后再跑最终回归 |

---

## 8. 验收标准（可勾选）

- [ ] 设置 → 通用设置首项出现「显示语言 / Display Language」下拉，选项 `简体中文` / `English`（**两种界面语言下都显示这两个自名**），当前项选中；无「跟随系统」选项。
- [ ] 选择 English 后**同一帧内**所有 P0 文案变英文：无 `location.reload()`、无窗口重启、无闪烁中文、不弹切换 Toast；切回 zh-CN 同理。
- [ ] 切换瞬间已打开的 notice / Toast / ConfirmDialog **立即重译**为当前语言（决策 ⑦）。
- [ ] `userData/preferences.json` 出现 `"locale":"en"`；重启应用后仍为英文；删除该字段或写入非法值（如 `"ja"`）后启动正常且回退 `zh-CN`，并能在设置里重新保存。
- [ ] `readPreferences`/`writePreferences` 的函数签名、IPC 通道、`preload.ts`/`editor-api.ts` **零改动**；原有 7 项偏好行为无回归；主进程无 locale 相关新增字段/IPC（决策 ⑧）。
- [ ] `npm run typecheck` 通过；反例：删除 `messages.ts` 中 `en` 的一个键 → 必须编译失败；`t('not.a.key')`（示意假键，非真实键）→ 必须编译失败；纯模块漏传 `t` → 必须编译失败。
- [ ] `npm test` 全绿；`tests/i18n-messages.test.ts`、`tests/i18n-coverage.test.ts` 通过（后者报告 `preFix` 内字典外中文 UI 字面量 = 0）。
- [ ] `npm run build` 通过（自定义 StyleX 编译链不受影响）。
- [ ] `<html lang>` 与 `document.title` 随语言变化；`aria-label`/`title`/`placeholder` 已覆盖（DevTools 抽查）。
- [ ] 按 §6 运行闸完成 `en` / `zh-CN` 双语逐屏走查并留截图；**P1 边界内的中文（扩展贡献文案、主进程错误文案、文件名/Git 提交信息/Webview 内容）在验收报告中登记说明，按决策 ③ 不算混排缺陷**。
- [ ] 无 `contributes.localizations` 解析代码、无 `nlsFilesForLocale()` 之类适配函数、无 `shards/` 目录或空占位字典文件；`preFix/i18n/` 恰为 3 个文件（决策 ⑨ / ⑩）。

---

## 9. 决策记录（team-lead 已拍板，无需再确认）

| # | 事项 | 定稿结论 |
|---|---|---|
| ① | 默认语言 | **`zh-CN`**（升级零感知） |
| ② | 「跟随系统」选项 | **不加**，下拉只有 2 项 |
| ③ | P1 动态数据边界 | 扩展贡献文案 / 主进程错误消息 / 业务数据在英文模式下出现中文**不算验收不通过**，登记说明即可 |
| ④ | locale 取值命名 | **BCP-47 `'zh-CN' \| 'en'`** |
| ⑤ | 英文单复数 | `.one/.other` **仅用于确有单复数差异处**（约 10 处），不引入 ICU / `Intl.PluralRules` |
| ⑥ | 切换时 Toast | **不弹** |
| ⑦ | 已打开的 notice/Toast | **Message 描述符方案，立即重译** |
| ⑧ | locale 同步主进程 | **不同步**（不新增 IPC / 主进程字段） |
| ⑨ | 语言包留口 | P2 **不做** `localizations` 解析；**不要求**并行工程师加 `nlsFilesForLocale()` 等任何适配函数；不为未来功能预留空壳 |
| ⑩ | 字典键表 | **单文件完整字典（修订版，对齐 T01 已开工规格）**：`preFix/i18n/messages.ts` 由 T01 一次性建全 421 键 `zhCN` + `en`（键名唯一权威），`en satisfies Record<MessageKey,string>`；`preFix/i18n/` 仅 3 个文件；T02/T03/T04 不碰字典，缺键回报 team-lead 由 T01 补。**废弃分片方案**（三条并行线同时写同一文件有改动丢失风险），理由与推翻条件见 §2.5 |

### 假设 / Anything UNCLEAR

- 假设「国际化」仅指**工作台 UI 文案**，不包含：编辑器内容、编码/换行/日期格式本地化、RTL 布局、辅助功能读屏语音、快捷键符号（⌘/Ctrl 保持平台化，不随语言变）。
- 假设只需 `简体中文` + `English` 两种；字典结构支持扩展，但本轮不实现第三种语言。
- 假设 `preferences.json` 是唯一配置存储，不要求与 VS Code/Cursor 的 `argv.json` 互通。
- 决策 ⑩ 已按 team-lead 后续指示由「分片骨架」修订为「单文件完整字典」；§2.5、§3（含类图）、§5、§6、§7（含任务表与依赖图标签）、§8、§9 均已同步。T01 为字典唯一写者，三条替换线零共享写。
- 未验证：打包后（`electron-builder` + 生产 CSP）`document.title` 与 `html.lang` 的运行时修改是否被 CSP 拦截——预期不受影响（非资源加载），但 T05 需在打包产物上抽验一次。
- 未验证：并行工程师 NLS 改动最终落地形态；本轮设计与其解耦，不依赖其任何接口。
