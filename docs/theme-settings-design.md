# 主题系统与设置标签页设计

## 1. 现状与目标

- 现状：扩展系统移除后，仓库里没有任何 `monaco.editor.setTheme` 调用；所有编辑器在 create 时都省略 `theme` 以继承全局主题，Monaco 因此回落到默认浅色 `vs`（白底），与外壳的深色 tokens 割裂。`Preferences.theme` 固定为 `'default'` 且无人消费；设置是弹窗（`SettingsDialog`），由活动栏齿轮的弹出菜单打开。
- 目标：
  1. 按方案 B 建立「共享色板 → 外壳 StyleX 主题类 + Monaco 自定义主题」的单一来源主题体系，支持 暗色 / 深蓝 / 亮色 / 跟随系统。
  2. 点击活动栏设置按钮后，在主区域右侧打开一个「设置」标签页（与文件标签同栏），左侧分类导航、右侧设置内容；「通用」下承载主题设置与全部现有通用设置。
  3. 保持代码简单、职责单一、无冗余，注释解释「为什么」。

## 2. 主题系统

### 2.1 分层与职责

| 模块 | 职责 |
| --- | --- |
| `shared/protocol.ts` | `ThemeId = 'dark' \| 'midnight' \| 'light' \| 'system'`、`ResolvedThemeId`、`THEME_IDS`、`DEFAULT_THEME`、`isThemeId`、`resolveThemeId`；偏好跨进程共享 |
| `loadFix/services/preferences-service.ts` | 读取旧配置时 `resolveThemeId` 归一（旧 `'default'` → `'dark'`） |
| `loadFix/ipc/validators.ts` | 写入偏好时用 `isThemeId` 白名单校验 |
| `preFix/styles/themes.stylex.ts` | `THEME_PALETTES`（唯一色板来源）+ 三套 `stylex.createTheme` 主题类 |
| `preFix/styles/tokens.stylex.ts` | StyleX 变量声明；默认值对应 dark，仅作无主题类时兜底 |
| `preFix/theme/current-theme.ts` | 当前生效主题的模块级状态 + 订阅，供懒加载的 Monaco 读取/监听 |
| `preFix/theme/use-theme.ts` | React hook：解析 `'system'`（matchMedia 监听），返回实际主题并写入 current-theme；不直接 import Monaco |
| `preFix/editor/monaco-theme-definition.ts` | 纯函数：色板 → Monaco `IStandaloneThemeData`（可单测） |
| `preFix/editor/monaco-theme.ts` | `applyMonacoTheme(monaco, theme)`：注册（按名去重）并 `setTheme` |
| `preFix/editor/monaco-runtime.ts` | Monaco 唯一懒加载入口：加载时按 `getCurrentTheme()` 应用主题，并 `subscribeTheme` 跟随后续切换 |
| `preFix/styles/global.css` | `[data-theme='light']` 下覆盖写死在全局 CSS 的少量颜色（blame 注入文本、原生滚动条） |

### 2.2 数据流

```
Preferences.theme ──useTheme──► resolvedTheme ──┬─► App 根元素: themeClasses[resolved] + data-theme + rootLight
                                               └─► setCurrentTheme(resolved)
                                                      ├─ Monaco 未加载：加载时 getCurrentTheme() 读取最新值
                                                      └─ Monaco 已加载：subscribeTheme 回调即时 setTheme
```

- 外壳：根元素挂 `themeClasses[resolvedTheme]`（`stylex.createTheme` 覆盖 tokens 的 CSS 变量），所有引用 tokens 的样式自动换色；亮色时叠加 `styles.rootLight` 把 `color-scheme` 切为 `light`（原生 select/checkbox/滚动条）。同时 App 的 effect 把同一主题类、`data-theme`、`color-scheme` 同步到 `<html>`：Radix Dialog 通过 Portal 渲染在 `body` 下，只挂应用根 div 时弹窗读不到覆盖后的变量，会回退成默认深色。
- Monaco：`monaco-theme-definition.ts` 只覆盖界面颜色（背景/前景/光标/选区/行号/浮层/输入框），语法着色交给 `inherit` 继承 `vs-dark` / `vs`；不另造几十条 tokenColors。
- 懒加载约束：Monaco 只在首次打开文件时加载；主题状态用模块级 `current-theme` 桥接，避免 App 启动时为同步主题而提前拉起 Monaco。

### 2.3 色板（`THEME_PALETTES`）

| 变量 | dark（VS Code Dark+） | midnight（深蓝） | light（VS Code Light+） |
| --- | --- | --- | --- |
| background | `#1e1e1e` | `#0f172a` | `#ffffff` |
| panel | `#252526` | `#131c31` | `#f3f3f3` |
| elevated | `#333333` | `#1e2a44` | `#e8e8e8` |
| tab | `#2d2d2d` | `#18233a` | `#ececec` |
| text | `#d4d4d4` | `#dbe4f5` | `#333333` |
| muted | `#858585` | `#7c8db0` | `#6e6e6e` |
| border | `#3b3b3b` | `#2a3a5c` | `#d4d4d4` |
| accent | `#3794ff` | `#60a5fa` | `#0066bf` |
| accentOverlay | `rgba(55,148,255,.25)` | `rgba(96,165,250,.25)` | `rgba(0,102,191,.18)` |
| status | `#007acc` | `#1d4ed8` | `#007acc` |
| overlay | `rgba(0,0,0,.5)` | `rgba(2,6,23,.6)` | `rgba(0,0,0,.35)` |

### 2.4 关键约束与取舍

- **StyleX 静态求值**：`stylex.createTheme` / `defineVars` 只接受同文件静态可求值，跨文件 import 常量会编译失败；`createTheme` 必须绑定顶层裸变量。因此 `THEME_PALETTES` 与 `themeClasses` 必须同处 `themes.stylex.ts`；`tokens.stylex.ts` 的默认值（dark）与之重复一次，仅作兜底，由注释与测试（dark 色值断言）约束。
- **为什么不用自研 tokenColors**：成本高、易漏项；`inherit: true` 继承内置语法色已足够，界面色与外壳同源即可消除割裂。
- **旧偏好兼容**：`resolveThemeId('default')` → `'dark'`；`validatePreferences` 拒绝旧值（renderer 只写新值）。

## 3. 设置标签页

### 3.1 标签模型

- `preFix/workbench/tab-uris.ts`：`SETTINGS_URI = 'settings://page'`（虚拟 uri，不进入文档注册表，避免被保存/监视逻辑当成真实文件）。
- `buildTabs(documents, session, t, settingsOpen = false)`：末尾追加 `{ uri: SETTINGS_URI, title: t('settings.title') }`；旧调用不传 `settingsOpen` 保持兼容。
- App 状态：`settingsOpen` 控制页签是否在标签栏；`activeUri === SETTINGS_URI` 表示当前显示设置页。
  - `openSettingsTab()`：`setSettingsOpen(true)` + 关闭单文件差异浮层 + `activateUri(SETTINGS_URI)`（自动收起双栏 diff 工作区）。重复点击只激活已有页签，不重复创建。
  - `closeSettingsTab()`：隐藏页签；若正激活，回退到最后一个文档 → 差异会话 → 空编辑区。
  - `requestCloseTab` 对 `SETTINGS_URI` 特判，不走文档未保存检查与关闭流程。
  - 活动栏齿轮：`active: activeUri === SETTINGS_URI`，点击直接打开/激活设置页签；原弹出菜单（设置 / 主题子菜单）移除，主题入口统一收敛到设置页，避免两个入口。

### 3.2 组件拆分（`preFix/workbench/SettingsPage.tsx`）

- 布局（参考桌面端设置页）：左侧 220px 独立导航面板（`tokens.panel` 底色 + 右分隔线）——顶部「⚙ 设置」标题、设置项搜索框（输入关键词按标题/说明过滤右侧设置项，无匹配时显示空态）、分类菜单（带图标，当前选中项高亮）；右侧可滚动内容区——窄列（`maxWidth: 600px` 居中）、大标题「通用」+ 分组卡片（圆角 8px、行分隔线、每行「标题 + 说明 / 右侧控件」）。
- 设置项数据化：`buildSettingItems(t, preferences, onChange)` 返回一张表（id / 分组 / 已翻译标题与说明 / 控件），渲染与搜索过滤共用同一份数据；`GeneralSettings` 按 `SETTING_GROUPS` 分组 map 渲染，新增设置只需追加一项。组件只收集用户输入并上报整份偏好，不发 IPC、不存状态。
- 控件：下拉框沿用 `settingsControl`；布尔项改用 `preFix/workbench/Toggle.tsx` 的胶囊开关（`button role="switch"` + `<label htmlFor>` 关联，读屏与键盘可达），替换原生 checkbox。
- 分组与行：`SettingsGroup`（标题 + 卡片容器，卡片只画上/右/左边框，每行底部分隔线兼作卡片底边）与 `SettingRow`（统一行结构），避免重复布局。
- 移除：`SettingsDialog.tsx`、`AccessibleDialog` 的 `wide` 变体与 `dialogContentWide` 样式、`menu.theme` / `menu.defaultThemeCurrent` 文案键。
- 不虚构「账号 / 积分 / 套餐」等本项目不存在的菜单；左侧导航保留分类数组结构以便后续扩展。

## 4. 测试与验证

- 新增 `tests/theme.test.ts`：主题标识白名单与旧值归一、三套色板字段齐全非空、dark 与 tokens 默认值一致、Monaco 主题 base/inherit 与关键颜色同源。
- 新增 `tests/settings-page.test.tsx`：分类导航与两个分组、四个主题选项、7 个现有设置项保留。
- 更新 `tests/diff-session.test.ts`（设置页签追加/关闭）、`tests/preferences-service.test.ts`（旧 `'default'` 与未知值归一）、`tests/ipc-validators.test.ts`（主题白名单）、`tests/monaco-options.test.ts`。
- 校验：`tsc --noEmit`、`vitest run`、`npm run build`（确认 monaco-theme 并入懒加载 chunk、主题 CSS 规则产出）、`npm run ship:mac` 安装启动并核对 asar 哈希。
