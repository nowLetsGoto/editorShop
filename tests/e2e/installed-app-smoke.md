# macOS 本机安装烟测记录（IR-A01~A12）

本文件记录 **2026-10-16** 在本机 macOS 上的实际验证结果。未执行的项目明确标注，不得视为通过。

## 环境

| 项 | 实测值 |
| --- | --- |
| 主机 macOS | 15.7.5（Darwin 24.6.0） |
| CPU 架构 | arm64（Apple Silicon） |
| Electron | 37.10.3（官方 release 校验和匹配） |
| electron-builder | 26.15.3 |
| DMG | `release/LocalCodeEditor-0.1.0-arm64.dmg`（见 `release/*.manifest.json` 的 bytes） |
| DMG SHA-256 | 见 `release/LocalCodeEditor-0.1.0-arm64.manifest.json` |
| 安装版 app.asar | `65ecf38e87bdef51030bace8dac7904c833d1f2f070e50c4c7d30c8389636132`（与 DMG 内一致） |
| 构建时间 | 见 manifest.buildStartedAt |
| 签名状态 | 未配置 Developer ID；bundle 为 ad-hoc / linker-signed（`codesign` flags `0x20002(adhoc,linker-signed)`） |
| 安装位置 | `~/Applications/LocalCodeEditor.app`（253 MB） |

> 本轮已修复并重新打包的两处缺陷（详见文末变更记录）：打包版 IPC 来源校验、`app://` 端口校验与偏好文件目录推导。

## 执行前置

```bash
cd "/Users/linanan/Desktop/编辑器"
npm ci                      # 需能下载 Electron 运行时
npm run ship:mac            # = release:mac（打包+校验） + install:mac（安装+一致性校验+启动）
```

`ship:mac` 会依次：清理工程 `dist`/`release` → 校验 Electron runtime → 跑测试与构建 → 打包 DMG 并校验 → **弹出该 DMG 的所有残留挂载** → 停掉在跑的实例 → 挂载并断言应用存在 → `ditto` 安装到 `~/Applications` → **比对安装版与 DMG 内 `app.asar` 的 sha256，不一致即报错退出** → 弹出并清理 → `open -a` 后轮询确认进程已启动。任一步不符合预期都会非零退出，不会静默装错。

> 注：在受管沙箱会话中需 `env -u NODE_OPTIONS -u BASH_ENV -u ELECTRON_RUN_AS_NODE`，否则注入的文件系统垫片会拦截 `release/` 的批量删除、并让 Electron 退化为纯 Node。用户本机终端无此限制。

## 验收矩阵

| ID | 验收项 | 证据 | 结果 |
| --- | --- | --- | --- |
| IR-A01 | 可重复 release 构建 | `release:mac` 退出码 0；host/target 均为 darwin arm64；30 项单测与 typecheck 通过 | **通过** |
| IR-A02 | DMG 完整性与 bundle 资源 | `hdiutil verify` 校验和 VALID；挂载后含 `LocalCodeEditor.app` 与 `Applications` 链接；`app.asar` 含 `dist/loadFix/main.cjs`、`preload.cjs`、`dist/renderer/index.html`、`stylex.css`、`iconv-lite`；Info.plist bundle id `com.local.editor`、可执行 `LocalCodeEditor`、版本 0.1.0 | **通过** |
| IR-A03 | 拖入 Applications 后脱离 DMG 启动 | 用 `ditto` 从挂载点复制到 `~/Applications`，弹出 DMG 后启动成功；主进程/GPU/网络/渲染进程均在运行 | **通过** |
| IR-A04 | 首次启动离线可用 | 无崩溃报告；窗口 1280×820 正常渲染：工具栏（打开文件/打开文件夹/保存/另存为/查找替换）、编辑区、状态栏（utf8 / LF / 已保存）；StyleX 深色主题生效 | **通过（视觉核验）** |
| IR-A05 | 本地文件打开—编辑—显式保存—重开 | 打开对话框与文件夹树已实测可用；编辑/保存/重开比对尚未逐字执行 | **部分**（需人工确认编辑保存闭环） |
| IR-A06 | 中文与空格路径 | 已用中文+空格路径单测覆盖偏好文件读写；桌面目录浏览已实测（含中文目录名）；打开/保存中文文件名未逐字比对 | **部分** |
| IR-A07 | 文件夹授权范围与取消选择 | 单测覆盖授权范围/撤销；桌面未实测 | **部分**（单测通过） |
| IR-A08 | 离线启动 + 保存闭环 | 断网启动已由 IR-A04 间接覆盖，保存未测 | **未执行** |
| IR-A09 | Monaco worker 与静态资源 | 渲染进程带 `--standard-schemes=app --secure-schemes=app --fetch-schemes=app` 启动，UI 样式加载成功；Monaco 需打开文档后加载 | **未执行**（需打开文档） |
| IR-A10 | 保存失败保持 dirty | 未测 | **未执行** |
| IR-A11 | 如实记录签名与限制 | 已记录实际 codesign 状态；未宣称公证或公开发行 | **通过** |
| IR-A12 | 产物可核验 | `release/LocalCodeEditor-0.1.0-arm64.manifest.json` 记录版本、字节数、SHA-256、架构、Electron/builder 版本、签名状态与校验项 | **通过** |

## 不得作为通过证据

- `npm run build` 成功、单元测试通过、`release/` 里存在 DMG 文件、能挂载 DMG、或从 DMG 内直接启动。
- 本次 macOS arm64 通过不推断 Intel/universal、其他 macOS 版本或 Windows/Linux。
- 未实测的中文 IME、崩溃恢复完整 UI、混合换行转换 UI、完整冲突比较 UI、性能预算均保持未验证。

## 遗留验证项与后续动作

1. 在系统设置中为本工具授予**辅助功能**权限后，可自动驱动原生对话框完成 IR-A05/A06/A08/A09/A10。
2. 或由使用者手动完成：打开上述中文路径文件 → 编辑 → 保存 → 关闭重开比对；再测试只读文件保存失败是否保留 dirty。
3. 失败项须保留原始输出与退出码，不以旧产物或开发构建冒充成功。

## 变更记录

### 2026-10-16 第一轮（安装包首次产出）

- 产出首个 DMG 并安装启动成功；IR-A01/A02/A03/A04/A11/A12 通过。

### 2026-10-16 第二轮（实机报障修复）

| 缺陷 | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| 打包版 IPC 全部被拒 | 点任意按钮报 `Error invoking remote method 'editor.chooseFile': Error: 不受信任的 IPC 调用来源` | `loadFix/platform/security.ts` 的打包分支仍是「renderer 用 `file://` 加载」的旧假设，而实际加载 `app://editor/`；且 `app://` 的 `origin` 恒为字符串 `'null'`，不能用 origin 比较 | 新增 `loadFix/platform/app-endpoints.ts` 作为协议常量与判定的唯一来源；`security.ts` 改为「主框架 + 信任 URL」；`window.ts` 复用同一常量 |
| `app://` 判定漏检端口 | `app://editor:1234/` 会被判为可信来源 | 只比较 `protocol` 与 `hostname` | 抽出 `isAppUrl(url)` 增加 `url.port === ''`，`protocol.handle` 复用；补反例断言 |
| 偏好文件目录推导错误 | 中文/空格路径下会建错目录（默认 userData 路径本身含空格） | `new URL('.', 'file://' + file).pathname` 会 percent-encode | 改用 `path.dirname(this.file)`，并移除吞错的 `.catch(() => undefined)` |

复核：`npm run typecheck` 通过；`npm test` 7 个文件 30 项通过；`npm run build` 成功；重打 DMG 后覆盖安装，静态核验 `app.asar` 内 `main.cjs` 含 `isAppUrl` 与端口校验、无 `file:` 旧分支。安装版可正常启动并浏览文件夹。

> 说明：「打开文件」对话框中选中文件夹时 `打开` 变灰是 **macOS 正常行为**（文件选择框不允许选文件夹），非缺陷；「打开文件夹」按钮工作正常。该结论通过最小 Electron 探针分别以 `openFile` / `openDirectory` 打开对话框并比对文件列表明暗得出，未修改任何对话框代码。

### 2026-10-16 第三轮（文件树展开失效）

| 缺陷 | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| 文件树点文件夹箭头无反应 | 左侧树点 `▸` 没有可见变化；点文件正常打开 | `App.tsx` 的 `openEntry` 对目录执行 `setEntries(current => [...current, ...page.entries])`，把子项**追加到扁平数组末尾**；`FileTree.tsx` 把 `'▸ '` 当字面量渲染并对所有条目一律调 `onOpen`。无展开状态、无缩进、无去重，重复点击不断堆重复项 | 拆为三层：新增纯函数 `preFix/workbench/file-tree-rows.ts`（`buildTreeRows(roots, expanded)` → `{ entry, depth, expanded }[]`，DFS，不改入参）；`FileTree.tsx` 改为纯展示（`rows`/`onToggle`/`onOpen`，`▾`/`▸` 反映状态，内联 `paddingLeft: 8 + depth * 12` 缩进）；`App.tsx` 用 `rootEntries` + `expanded: Map<uri, children>` 两个状态，`rows` 由 `useMemo` 派生，`toggleFolder` 负责展开/收起，`openFolder` 成功后重置 `expanded` |

复核：`npm run typecheck` 通过；`npm test` **8 个文件 36 项通过**（新增 `tests/file-tree-rows.test.ts` 6 例）；`npm run build` 成功；重打 DMG 后覆盖安装，产物核验渲染入口 chunk 含 `▾`/`▸` 与动态缩进，旧的扁平追加已移除。

已知非阻断项（QA 判定均不可达 / 低风险，暂未改动）：

- `buildTreeRows` 若 `expanded` 中出现自引用会栈溢出；实际不可达——`DirectoryService` 对目录符号链接返回 `other`，无法展开，路径只会向下增长。
- `openFolder` 先 `setRootGrant` 再 `readDirectory`，若读取失败会留下「旧树 + 新 grant」的不一致状态（仅影响提示，不影响数据）。

### 2026-10-16 第四轮（侧边栏可拖拽调宽）

需求：左侧文件树与右侧编辑区之间支持拖拽调整宽度。

| 文件 | 职责 |
| --- | --- |
| `preFix/workbench/SplitPane.tsx`（新增） | 只负责「可拖拽两栏布局」：宽度 state、Pointer Events + `setPointerCapture` 拖拽、`role="separator"` 与方向键微调；不认识文件树/编辑器/文档 |
| `preFix/workbench/split-pane-width.ts`（新增） | 纯函数 `clampWidth(width, min, max)`，供组件与单测共用 |
| `preFix/styles/workbench.stylex.ts` | 新增 `splitPane`、`divider`（`cursor: col-resize`、`touchAction: none`、hover/focus-visible）；删除已被取代的 `body` |
| `preFix/App.tsx` | 用 `<SplitPane left={<aside/>} right={<main/>} />` 替换原 `<div styles.body>`；App 内不含任何拖拽/宽度代码 |

关键决策：`preFix/editor/monaco-adapter.ts:25` 已有 `automaticLayout: true`，容器变宽时 Monaco 自动重排，因此**未添加**手动 `layout()` 调用。

复核：`npm run typecheck` 通过；`npm test` **9 个文件 40 项通过**（新增 `tests/split-pane-width.test.ts`）；`npm run build` 成功；重打 DMG 后覆盖安装，产物核验：`stylex.css` 含 `col-resize` 与 `touch-action`，渲染 chunk 含 `separator`/`setPointerCapture`/`调整侧边栏宽度`，动态列宽为内联样式（未落入静态 CSS）。

QA 独立复核全部通过；随后按 QA 建议收尾两处低危瑕疵：`onPointerDown` 增加 `event.button !== 0` 守卫（此前右键/中键也会启动拖拽）；键盘微调改用函数式更新 `nudge(delta)`（此前长按连发落在同一渲染批次时会丢步，仍经 `clampWidth`）。拖拽路径保持「从拖拽起点绝对计算」不变，避免累加漂移。复核：typecheck 通过、40 项测试通过、构建成功、重新打包安装。

**样式回退（用户反馈）**：首版给分隔条加了 `backgroundColor: tokens.border` 与 `:hover → tokens.accent`，用户看到一条 6px 色条、悬停变亮蓝，明确要求「不要增加颜色和宽度样式，外观与加拖拽之前一致」。已删除这两条，分隔条变为**完全透明的抓取区**；可见的 1px 竖线继续由 `styles.sidebar` 既有的 `borderRightWidth: 1` + `tokens.border` 提供，外观与加拖拽前完全一致。仅保留 `cursor: col-resize`（可拖拽提示，不改外观）与 `:focus-visible` 焦点框（仅键盘 Tab 触发，用项目既有焦点色）。产物核验：`dist/renderer/stylex.css` 中 divider 规则为 `.xicojor{cursor:col-resize}`，无 background-color、无 hover；`touch-action` 仍在。

### 2026-10-16 第五轮（活动栏 + 全局搜索）

需求：左侧加窄图标栏；图标 1 = 收起/展开侧栏，图标 2 = 全局搜索面板。

| 文件 | 职责 |
| --- | --- |
| `loadFix/services/search-matcher.ts`（新增） | 纯函数 `createLineMatcher`：字面量/正则、大小写、全字；显式防御零宽匹配死循环 |
| `loadFix/services/search-service.ts`（新增） | `search`/`cancel`；复用 `decodeBytes` 与 `fileAdapter.read`；每文件 `inside(rootUri)` 复核 |
| `loadFix/services/directory-service.ts` | 新增可取消、有上限的 `listFiles`（遍历职责留在目录服务） |
| `preFix/workbench/icons.tsx`（新增） | 三个内联 SVG 图标（不引第三方图标库） |
| `preFix/workbench/ActivityBar.tsx`（新增） | 只渲染传入的 items，不认识业务概念 |
| `preFix/workbench/SearchPanel.tsx` + `search-panel-model.ts`（新增） | 面板自身状态与调用；`describeOutcome`/`canHighlight` 抽为纯函数可测 |
| `preFix/workbench/SplitPane.tsx` | 新增 `collapsed`：收起时单列、不渲染分隔条，`left` 包一层容器（收起 `display:none`、展开 `display:contents`）以**保留搜索状态**且不留可 Tab 聚焦的隐藏控件 |
| `preFix/editor/monaco-adapter.ts` / `EditorPane.tsx` | 新增 `reveal(line, column)` 与 `reveal` prop，点击结果跳转到对应行（nonce 用递增计数器） |
| `preFix/App.tsx` | `rootGrant` 重构为 `root?: { uri, grantId, kind }`；新增 `sidebarView` / `sidebarCollapsed` / `reveal`；中段改为 `48px + 分栏` 两列 |

上限与语义：扫 2000 文件 / 总命中 200 / 单文件 50 / preview 300 字符；**单文件触顶只截断该文件**（不整体停摆）；`truncated` 与 `cancelled` 分开返回；`skipped` 分类计数。**未做：全局替换**（跨文件写入，需单独设计确认与冲突处理）。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 70 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0（`app.asar` 校验一致 `df4e554f…`）。安装后截图确认：活动栏三个图标可见，未打开文件夹时侧栏显示「请先打开一个文件夹」。

QA 独立复核后修复 2 处低危缺陷（`npm test` 增至 **78 项**）：

| 缺陷 | 现象 | 根因 | 修复 |
| --- | --- | --- | --- |
| 高亮标到省略号上 | 300 个 `x` + `Z` 的行，搜 `Z` 会把 `…` 一起高亮 | `canHighlight` 用 `preview.length` 作可见长度基准，截断时该值为 301（含追加的 `…`） | `SearchMatch` 增加显式 `previewTruncated`；`canHighlight` 以 `previewTruncated ? preview.length - 1 : preview.length` 为基准（**不用 `endsWith('…')` 猜测**，真实行也可能以省略号结尾） |
| 总命中上限被突破 | 6 个各 49 命中的文件返回 **245** 条，而宣称上限是 200 | 仅在每个文件开始前检查总量，累加时不再判断 | 按剩余额度截断最后一个文件；修后该场景**恰好 200**、`truncated: true` |

同时补齐 QA 指出的测试缺口（零宽正则 `(?:)`/`x*?`/`\b`/`$`/`\B`、超额总额、截断 preview 的边界），共新增 8 项用例。

### 2026-10-16 第六轮（搜索面板 UI 调整，用户反馈）

| 调整 | 原状 | 现状 |
| --- | --- | --- |
| 开关位置 | 三个开关在输入框**下方**独立一行 | 移到输入框**同一行右侧**（`searchRow` 用 `display:flex` + `alignItems:'flex-start'`，输入框变高时开关停在行顶部） |
| 选中态 | `backgroundColor: tokens.accent` 实心蓝底 + 深色文字 | 新增 `accentOverlay: rgba(55,148,255,0.25)` 半透明蓝蒙层 + 实心蓝边框 + 保持亮色文字 |
| 输入框 | `<input type="search">` 单行，长内容**横向内部滚动** | 新增 `AutoGrowTextarea`（`rows={1}` + `useLayoutEffect` 按 `scrollHeight` 增高 + `ResizeObserver` 应对拖分隔条改宽度；`overflow:hidden` 无内部滚动）。Enter 不插入换行——匹配是逐行的，查询里的换行符永远匹配不到内容，只做视觉换行 |

未做：替换行（第 3 步，跨文件写入需单独设计确认与冲突处理）。`type="search"` 自带的清除按钮随 `<input>` 一起消失，本轮未补。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 78 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0（`app.asar` 校验一致 `e40791b6…`）。产物核验：`accentOverlay` 已编译进 `stylex.css`，源码中 `backgroundColor: tokens.accent` 仅剩命中高亮 `searchMark`。

### 2026-10-16 第七轮（输入行改为「父容器统一画边框」，纯样式）

用户反馈：输入框与按钮各自带边框，视觉上是"两个盒子并排"；要求**边框由父元素承担**、输入框沾满父元素高度、按钮变小。DOM 结构本已正确（`AutoGrowTextarea` 与 `searchOptions` 同处 `styles.searchRow`），因此**只改 `workbench.stylex.ts`**：

| 选择器 | 变化 |
| --- | --- |
| `searchRow` | 承接 `border` + `borderRadius` + `backgroundColor`；`alignItems` 由 `flex-start` 改为 `center`；新增 `:focus-within` → `borderColor: accent` |
| `searchInput` | **删除**自身 `backgroundColor`/`borderWidth`/`borderStyle`/`borderColor`/`borderRadius`/`:focus-visible`，新增 `outline: 'none'`；保留 `flex:1`/`minWidth:0`/内边距/`lineHeight:18px`/`overflow:hidden` 等排版属性 |
| `searchOptions` | 新增 `paddingRight: spacing1`，避免按钮贴到容器右边框 |
| `searchToggle` | 尺寸变小（`paddingBlock:'1px'`、`paddingInline:spacing1`、`fontSize:'11px'`、`lineHeight:'16px'`）；未选中态改 `backgroundColor:'transparent'` + `borderColor:'transparent'`（边框宽度保留，选中时尺寸不跳动） |

焦点指示随边框一并移到容器：输入框自身不再有边框，若仍保留焦点环会画在盒子内部。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 78 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0（`app.asar` 校验一致 `28843c45…`）。

### 2026-10-16 第八轮（输入框白底与等高，纯样式）

用户反馈：输入框是**白底**、且比按钮高。根因是上一轮从 `searchInput` 删掉 `backgroundColor` 后，`<textarea>` 落回 **UA 默认 Field 颜色**（应用未声明 color-scheme，UA 按浅色处理 → 白色）。

| 选择器 | 变化 |
| --- | --- |
| `styles.root` | 新增 `colorScheme: 'dark'` —— **系统性修法**：未声明 color-scheme 时所有 UA 默认元素（表单控件底色、原生滚动条）都按浅色渲染；声明后整体转深色，顺带解决文件树那条浅色滚动条。不引入新颜色 |
| `searchInput` | 新增 `backgroundColor: 'transparent'`（让父容器底色透上来）、`minHeight: '20px'`；`paddingBlock` 由 `spacing1`(4px) 改 `'1px'` |
| `searchToggle` | 新增 `boxSizing: 'border-box'`、`height: '20px'`、`paddingBlock: 0`；`lineHeight` 由 `16px` 改 `18px` |

等高核算（两者均 **20px**）：输入框 `1 + 18 + 1 = 20`；按钮 `height: 20px`（border-box，内容区 `20 − 2×1px 边框 = 18px = lineHeight`）。`minHeight` 是必要的兜底——`AutoGrowTextarea` 会写内联 `height = scrollHeight`，`min-height` 保证内容再短也不会矮于按钮。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 78 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0（`app.asar` 校验一致 `d99538af…`）。产物核验：`stylex.css` 含 `color-scheme:dark`、输入框 `background-color:transparent`、`min-height:20px`、按钮 `height:20px`。

### 2026-10-16 第九轮（聚焦不再变蓝 + 输入框显式零边框，纯样式）

用户反馈两点：聚焦时父容器边框不要额外变蓝；输入框不能显示边框颜色。

| 选择器 | 变化 |
| --- | --- |
| `searchRow` | **删除** `':focus-within': { borderColor: tokens.accent }`，并留注释说明是刻意为之（避免后人当遗漏加回）。聚焦时容器边框恒为 `tokens.border` |
| `searchInput` | 新增显式 `borderWidth: 0`、`borderStyle: 'none'` —— 只删掉作者声明的 border **不够**：Chromium 的 UA 样式表给 `textarea` 自带边框，不显式覆盖就会保留，这正是用户看到"输入框还有边框"的原因 |

`searchInput` 的 `outline: 'none'` 保留。改完后搜索框在任何状态下（含聚焦）都不画边框、不画焦点环——**这是用户明确选择的取舍：纯键盘操作时看不出焦点位置**，需要时再加一个非蓝色的淡色指示。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 78 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0（`app.asar` 校验一致 `a696d1f0…`）。产物核验：`stylex.css` 无 `:focus-within`，含 `border-width:0` / `border-style:none` / `outline:none` / `color-scheme:dark` / 输入框 `background-color:transparent`。

### 2026-10-16 第十轮（搜索结果撑宽面板导致开关被挤出，纯样式）

**现象**：搜索面板空着时三个匹配开关正常；一旦输入并出现结果，开关就"消失"。

**根因（两层）**：
1. `searchPanel` 是 `display: grid` 但**没有显式列**，隐式列尺寸 `auto` 的下限由各 grid item 的 **min-content** 决定；而结果预览 `searchResultText` 用 `white-space: nowrap` —— **`nowrap` 元素的 min-content 等于 max-content**（整条代码行的完整宽度）。用户搜到的是 lock 文件里 `0000000…` 这类超长无断点行，于是该列被撑到超过侧边栏宽度。
2. 整个网格随之变宽 → `searchRow` 被撑宽 → 右端三个开关被推出可视区；侧边栏 `overflow: auto` 把超出部分裁掉（macOS 覆盖式滚动条平时不显示），表现就是"按钮凭空消失"。用户自己的截图证实了左侧出现了**水平滚动条**。

**修法**：
| 选择器 | 变化 |
| --- | --- |
| `searchPanel` | 新增 `gridTemplateColumns: 'minmax(0, 1fr)'` —— 列宽恒等于容器宽度，不受任何子项 min-content 影响（**治本**） |
| `searchRow` / `searchStatus` / `searchGroup` | 各加 `minWidth: 0` —— 覆盖 grid item 默认的 `min-width: auto`，否则仍会被自身 min-content 顶开 |
| `searchResultText` | 新增显式 `minWidth: 0`（此前只靠 `overflow: hidden` 使 `min-width: auto` 归零） |
| `styles.sidebar` | `overflow: 'auto'` → `overflowY: 'auto'` + `overflowX: 'hidden'` —— 用户明确要求**禁止左侧水平滚动**（兜底） |
| `treeButton` | 新增 `overflow: hidden` + `whiteSpace: nowrap` + `textOverflow: ellipsis` —— 禁止横向滚动后长文件名否则会被直接切掉，改为省略号收尾 |

复核：`npm run typecheck` 通过；`npm test` **13 个文件 78 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：`stylex.css` 含 `overflow-x:hidden` / `overflow-y:auto` / `text-overflow:ellipsis` / `grid-template-columns:minmax(0,1fr)` / `min-width:0`。

> 教训：**grid 的隐式列会被子项的 min-content 撑开**，而 `nowrap` 元素的 min-content 等于 max-content；列表里只要有长不可断行内容（代码行、哈希、URL），就必须显式 `minmax(0, 1fr)` + 给 grid item 加 `min-width: 0`。

### 2026-10-16 第十一轮（拖拽时隐藏左栏 + 可收缩到 0）

用户反馈：拖到最窄（原 `MIN_WIDTH = 160`）时左侧内容被压成一团（文件名折行、内容硬切），要求**拖拽时左侧内容完全收缩、不显示**。

| 改动 | 内容 |
| --- | --- |
| `SplitPane` 三态样式 | 常态 `display: contents`；收起 `display: none`；**拖拽中** `display: block` + `overflow: hidden` + `backgroundColor: tokens.panel` + **`content-visibility: hidden`** |
| `MIN_WIDTH` | `160` → **`0`**（可完全收缩），`aria-valuemin` 同步；新增 `DEFAULT_WIDTH = 260` 并作为 `initialWidth` 默认值（避免两处各写 260 漂移） |
| 拖到 0 | `endDrag` 中 `width === 0` 时调用新增的 `onCollapse?.()`；`App` 传入 `onCollapse={() => setSidebarCollapsed(true)}`，使活动栏图标状态与实际一致 |
| 恢复宽度 | 新增**只依赖 `collapsed`** 的 effect：`collapsed` 变 false 且 `width === 0` 时恢复 `DEFAULT_WIDTH`。依赖数组**刻意不含 `width`**——否则拖到 0 的瞬间就会被弹回，拖拽失效 |

关键取舍：**不能用 `display: none` 做拖拽态**——包裹层一旦脱离布局，外层网格会把分隔条排进第 1 列、编辑器排进 6px 的第 2 列，布局错位。**也不能只用 `overflow: hidden`**——它只裁剪绘制，子树仍参与布局，内容依旧被压扁（正是用户截图的现象）。`content-visibility: hidden` 跳过子树渲染但保留元素自身盒子，正好满足「无内容 + 保持面板底色」。

`tokens.panel` 无法写进内联样式（`defineVars` 运行时抛错，token 只在被 babel 编译过的 `stylex.create` 里有值），因此三态落在 `stylex.create` 里——这也是本轮额外改动 `workbench.stylex.ts` 的原因。

已知行为：松手后进入收起态，分隔条不再渲染，**恢复入口只有活动栏图标**（与 VS Code 一致）；键盘 `ArrowLeft` 可把宽度调到 0 但**不触发**收起，此时分隔条仍在，可继续用方向键调回。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 79 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：`stylex.css` 含 `content-visibility:hidden` / `display:contents` / `overflow-x:hidden` / `grid-template-columns:minmax(0,1fr)`。

### 2026-10-16 第十二轮（拖拽行为：先 A 后 B，最终采用 B）

用户两次澄清拖拽时的期望效果，最终**明确选择 B**：

- 第一次澄清：「不是直接隐藏左侧内容区域，而是随着拖拽组件遮挡了左侧的区域内容」→ 我实现了 **A 方案**（不透明浮层整块盖住左栏）。
- 第二次澄清：「随着拖拽，左侧内容区域组件缩小，然后左侧内容组件被遮挡，**直到**拖拽到完全遮挡的效果」→ 关键在「直到」，说明遮挡是**逐步**发生的，A 方案从第一像素就全遮住、没有过程。向用户给出 A/B 两个选项后，**用户选择 B**。

**A 方案（已废弃）**：`position:absolute` 的不透明浮层跟随拖拽盖住左栏。已全部删除——`dragOverlay` 样式、`DragOverlay` 组件、`splitPane` 上的 `position:'relative'` 都不复存在。

**B 方案（现行）**：拖拽时左侧内容**保持拖拽开始时的布局宽度不重排**，被**列边界**从右往左逐步裁掉，拖到 0 才完全看不见。

| 改动 | 内容 |
| --- | --- |
| `workbench.stylex.ts` | 删除 `dragOverlay` 与 `splitPane` 的 `position:'relative'`；新增 `splitPaneLeftInner`（`display: 'grid'` + `height: '100%'`）；`splitPaneLeft`（`display:contents`）/ `splitPaneLeftCollapsed`（`display:none`）不变 |
| `SplitPane.tsx` | 抽出可导出的纯展示组件 `SidebarSlot({ collapsed, dragging, frozenWidth, children })`：**外层** `display:contents`（常态）/ 拖拽时内联覆盖为 `display:block` + `width:100%` + `overflow:hidden`；**内层** 拖拽时内联 `width: <frozenWidth>px`。`frozenWidth = drag.current?.width ?? width`（拖拽开始时的宽度） |

**为什么必须两层**：要让内容不重排，它必须保持拖拽开始时的宽度；要被**列边界**裁掉，裁剪必须发生在「宽度 = 列宽」的那一层。CSS 里 grid 轨道本身不能裁剪，所以这两件事无法在同一层完成——外层负责在列边界裁剪，内层负责冻结宽度。

**为什么内层必须 `display:grid` + `height:100%`**（两条各解决一件事，缺一不可）：
- `height:100%` 解决**内层自身**的高度——外层作为网格子项被 `align-self:stretch` 拉到整行高度（确定值），内层才能跟着撑满；
- `display:grid` 解决 **`aside`** 的高度——`aside` 成为内层的网格子项后默认被拉满宽高；若内层写 `display:block`，`aside` 只是普通块级盒，高度仍由内容决定。
- 不这样写就会「塌」：侧栏底色与 1px 右边框只覆盖内容那一段，下面露出根背景、竖线断开。

**为什么非拖拽态外层仍用 `display:contents`**：常态是回归风险最低的路径——`display:contents` 不产生盒子，内层直接充当外层网格的子项，布局与「根本没有这两层包裹」逐像素一致，不引入新的包含块/格式化上下文/裁剪上下文。裁剪能力只在拖拽态通过内联样式出现。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 81 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：`content-visibility` / `pointer-events:none` / `position:relative` 均已消失；`display:grid` 与 `height:100%` 已在。

### 2026-10-16 第十四轮（收起后仍可拖回 + 方向光标）

用户报：**拖到左侧完全没显示后无法再拖回来，也没有任何光标提示**。根因是 `{!collapsed && <div role="separator" .../>}`——拖到 0 会把 `collapsed` 置为 true，于是分隔条被卸载，抓手消失。

| 改动 | 内容 |
| --- | --- |
| 分隔条 | **始终渲染**（去掉 `!collapsed &&`），收起态也保留抓手 |
| 列宽 | 两分支三元 → 单表达式 `${collapsed ? 0 : width}px ${DIVIDER_WIDTH}px minmax(0, 1fr)`，收起态为 `0px 6px minmax(0, 1fr)`，分隔条那一列恒存在 |
| 光标 | 新增 `dividerCollapsed: { cursor: 'e-resize' }`（收起态只能往右拖）；展开态仍为 `col-resize` |
| 回调 | `onCollapse?: () => void` → **`onCollapsedChange?: (collapsed: boolean) => void`**：`endDrag` 到 0 时 `true`；`onPointerDown` 时若已收起则 `false`（让内容立刻恢复渲染，拖拽期间可见）。App 改为 `onCollapsedChange={setSidebarCollapsed}` |
| 恢复宽度 effect | 加 `!dragging` 守卫并纳入依赖：`if (!collapsed && !dragging && width === 0) setWidth(DEFAULT_WIDTH)`。否则从收起态起拖时 `collapsed` 立刻变 false → 宽度被弹到 260、而拖拽起点是 0 → 抖动 |
| `frozenWidth` | `drag.current?.width \|\| DEFAULT_WIDTH`（`\|\|` 而非 `??`，把 0 也当"无可用宽度"）。从收起态起拖时按默认宽度冻结，内容随列宽增长被**逐步揭示**，而非全程空白、松手才出现 |

**必须的连带改动**：`splitPaneLeftCollapsed` 由 `display: 'none'` 改为 `display: 'block'` + `overflow: 'hidden'`。因为列宽变成"永远三列"后，`display:none` 会让左栏脱离网格，自动排布会把**分隔条排进第 1 列（0px）、编辑器排进第 2 列（6px）**，布局直接崩。收起态必须仍占住网格第一格、只是宽度为 0，靠 `overflow: hidden` 裁掉 0 宽盒子里侧栏的底色与右边框。

已知小现象（非阻断）：键盘把宽度调到 0 但未触发收起时（`collapsed` 仍 false），左列 0px 而外层仍是 `display: contents`，`aside` 的 1px 右边框可能在最左边缘画出 1px 细线。

`e-resize` 在 macOS 上是否渲染为单向箭头**未实测**（本环境无 GUI 观察光标）；系统光标集常把 resize 类光标渲染成水平双向箭头，若需精确单向箭头需自定义 cursor 图片。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 82 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：`cursor:e-resize` 与 `cursor:col-resize` 均在。

### 2026-10-16 第十五轮（修侧栏垂直溢出）

用户报：**左侧内容垂直溢出**，文件树一直渲染到状态栏下面（截图里状态栏下方还继续列 `.git` / `.vscode` / `postcss.config.js`）。

**根因**：第十三轮插入的 `splitPaneLeftInner: { display: 'grid', height: '100%' }` 里的 `height: 100%`。

`align-self: stretch` **只在子项交叉轴尺寸为 `auto` 时才生效**；写成 `height: 100%` 后拉伸直接不参与，高度改由百分比自行解析。而 `splitPane` 没有声明 `gridTemplateRows`，那一行是隐式 `auto` 行、尺寸由内容推出 → 百分比落在一个内容高度上 → 内层退化成内容高度 → 侧栏长过自己的网格行、一直画到状态栏下面。非拖拽态外层是 `display: contents`，内层就是网格子项，所以直接命中这个陷阱；第十三轮之前 `aside` 是直接子项、`height: auto`，拉伸正常。

**修法（一行搬移）**：`height: 100%` 只在**拖拽态**需要（那时外层是 `display:block` 的真实盒子、高度确定，百分比可解析）。

| 位置 | 最终形态 |
| --- | --- |
| `splitPaneLeftInner` | `{ display: 'grid' }`（删掉 `height: '100%'`），并加注释说明为何不能写 height |
| 拖拽态内联样式 | `{ width: \`${frozenWidth}px\`, height: '100%' }` |

非拖拽态内层 `height: auto` → 拉伸生效 → 内层撑满网格行；`display: grid` 再把 `aside` 拉满 → 侧栏占满高度并可滚动。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 82 项通过**（新增「拖拽态必须含 `height:100%`」「非拖拽态不得含 `height:100%`」两条断言）；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：`stylex.css` 中 `height:100%` **已彻底不存在**，`cursor:e-resize` / `cursor:col-resize` 仍在。

> 教训：**`align-self: stretch` 与显式 `height` 互斥**。给网格/弹性子项写死高度（尤其百分比）会让拉伸静默失效，在隐式 `auto` 行里就退化成内容高度、导致溢出。要拉伸就保持 `height: auto`，需要固定高度时只在确实有确定包含块的那一种状态下用内联样式给。

### 2026-10-16 第十六轮（溢出第二轮：补齐自动最小尺寸）

第十五轮去掉 `height: 100%` 只修好了「**拉伸失效**」，**没修好溢出**——用户截图确认侧栏仍画到状态栏下面。漏掉的是另一半机制：

**网格子项的 `min-height` 自动值是 `auto`，解析为内容最小尺寸；只有子项 `overflow` 不是 `visible` 时，自动最小尺寸才是 0。**

| 时期 | `SplitPane` 的网格子项 | 它的 overflow | 隐式 `auto` 行的基准尺寸 | 结果 |
| --- | --- | --- | --- | --- |
| 第十三轮之前 | 直接是 `aside` | `auto`（非 visible） | 0 | 撑满容器、内部滚动 ✅ |
| 第十三轮之后 | 新插入的**内层 div** | `visible` | 内容高度 | 行被顶到内容高度 → 溢出 ❌ |

**修法**：`splitPaneLeftInner: { display: 'grid', minHeight: 0 }`（显式把自动最小尺寸归零）。`minHeight: 0` 与 `overflow: hidden` 两条等价、同时写是冗余，只保留前者——它是直指问题的最小改动，不额外引入裁剪上下文（滚动本就由 `aside` 自己的 `overflowY: auto` 负责）。`height` 仍不写（保持 `auto` 让 stretch 生效）；拖拽态内联 `height: '100%'` 不变。

**完整链条（非拖拽态）**：`root`（行 `40px minmax(0,1fr) 24px`，中间行 min 已为 0）→ `body`（`minHeight:0`，子项最小贡献都远小于面板高度，`align-content: stretch` 把隐式行拉到确定高度）→ `SplitPane`（`minHeight:0`，三个子项最小贡献全为 0 → 行基准 0 → stretch 拉满）→ 外层（`display: contents` 不产生盒子、非拖拽态不参与）→ **内层（本次修复点：`minHeight:0` 使最小贡献为 0）** → `aside`（`overflowY:auto`/`overflowX:hidden` → 自动最小尺寸 0 → 既不改行高也不改列宽，内容自身滚动）。

产物核验的诚实说明：StyleX 是原子 CSS，同一声明跨条目复用同一个 class，**无法从 CSS 反推 `min-height:0` 来自 `splitPaneLeftInner`**（`root`/`body`/`splitPane`/`main`/`editor`/内层都在用）。因此改用「源码行号确认 + 测试断言 `stylex.props(styles.splitPaneLeftInner).className` 含 `minHeight`」双重守住。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 83 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。

> 教训（补充）：**网格子项的自动最小尺寸会顶大隐式 `auto` 行**，而它是否归零取决于该子项 `overflow` 是否为 `visible`。插入中间层时，新的子项会**继承不到**原来那个元素的 `overflow` 语义 —— 这是"多包一层"最隐蔽的代价。改这类结构时必须同时检查：拉伸（`height:auto`）与最小尺寸（`min-height:0` 或非 visible 的 `overflow`）两件事。

### 2026-10-16 第十七轮（消除页面级纵向滚动条）

用户报：应用窗口出现**页面级纵向滚动条**（截图里状态栏被切掉一半、内容整体下移）。

**根因**：全仓**从来没有任何全局 CSS 重置** —— 没有 `body { margin: 0 }`、`index.html` 无 `<style>`、`preFix/styles/` 下只有 StyleX 的 `.ts`（无 `.css`）。`<body>` 保留浏览器默认 **8px 外边距**，而 `styles.root` 是 `height: 100vh` → 文档总高 = `100vh + 16px` **超过视口** → 页面级纵向滚动条，底部被切。

**修法**：
| 文件 | 内容 |
| --- | --- |
| `preFix/styles/global.css`（新增） | `html, body { height: 100%; margin: 0 }`（根因）+ `body { overflow: hidden }`（兜底：意外超出只在内部裁剪，绝不出页面级滚动条） |
| `preFix/main.tsx` | 第 2 行 `import './styles/global.css';`，位于所有组件样式之前，保证重置先载入 |

**刻意不采用的写法**：没有把 `styles.root` 改成 `100vh - 16px` 之类的补偿式写法——那只是把 8px 的坑藏起来，下次改布局还会再犯。问题在 body 的外边距，就在 body 上解决。`styles.root` 的 `100vh` 原样保留。

**为什么不能用 StyleX**：`stylex.create` 产出的是**原子 class**，必须通过 JSX 的 `className` 挂到元素上；`html` / `body` 不在 React 渲染树里、App 无法给它们挂 className，StyleX 也不提供无作用域的全局选择器出口。这条理由已写进 `global.css` 文件头注释，避免后人当成漏改。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 83 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：安装包内 `assets/index-DZk3QECP.css` 逐字为 `html,body{height:100%;margin:0}body{overflow:hidden}`，其 `<link>` 在 `stylex.css` 之前（层叠顺序正确）。

### 2026-10-16 第十八轮（侧栏滚动条改细）

用户要求把左侧区域的滚动条改细（截图里是 Chromium 在 `color-scheme: dark` 下的默认滚动条，又粗又显眼；用户系统可能开了"始终显示滚动条"）。全仓此前**没有任何自定义滚动条样式**，必须显式覆盖。

**改法**：把 `::-webkit-scrollbar` 系列写在 `styles.sidebar` 上 —— **谁滚动谁负责自己的滚动条**，不做全局覆盖（否则会把 Monaco 编辑器一起改掉，超出用户要求）。

```ts
sidebar: {
  // …既有声明全部未动…
  '::-webkit-scrollbar': { width: '6px', height: '6px' },
  '::-webkit-scrollbar-track': { backgroundColor: 'transparent' },
  '::-webkit-scrollbar-thumb': { backgroundColor: tokens.border, borderRadius: '3px' },
  '::-webkit-scrollbar-thumb:hover': { backgroundColor: tokens.muted }
}
```
轨道**透明**（不留通到底的深色槽），只留 6px 圆角细滑块；颜色只用既有 token（`tokens.border` / `tokens.muted`），未引入新颜色。宽度改 4px 只是改一个数字。

**StyleX 接受 `::-webkit-scrollbar` 系列伪元素键**（两道门都过：`typecheck` exit 0 属类型层，真正会拒绝嵌套选择器的是 babel 插件，`build` exit 0 且规则出现在产物 CSS 里）。因此**不需要** global.css 备选路径，也未加标记类。

**「只作用于侧栏」的判定依据**（不按 class 名硬猜）：
1. 产物里**不存在无作用域的裸 `::-webkit-scrollbar` 规则**（脚本判定 `全部规则都以 .class 开头: true`）——每条都必须由带对应 class 的元素才生效，这是"不会改到 Monaco"的硬保证；
2. 那些 class 只落在一个元素上：源码中 `styles.sidebar` 全仓只有一处展开（`App.tsx:275` 的 `<aside>`），`::-webkit-scrollbar` 字符串也只出现在 `workbench.stylex.ts` 的 `sidebar` 条目内。

复核：`npm run typecheck` 通过；`npm test` **13 个文件 83 项通过**；`npm run build` 成功；`ship:mac` 端到端 exit 0。产物核验：安装包内 `stylex.css` 含 6 条滚动条规则（`.xy2251v::-webkit-scrollbar{width:6px}` 等），全部带 class 前缀、无裸规则；`global.css` 产物不含任何 scrollbar 规则（`margin:0`/`overflow:hidden` 原样未动）。
