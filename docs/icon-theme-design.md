# 可插拔文件图标主题设计

## 1. 现状与目标

**现状**

- 文件树 `FileTree.tsx` 只渲染文本箭头：目录 `▾ `/`▸ `，文件是两个空格。`styles.treeButton` 是 `display: block` 的纯文本按钮，没有给图标留位置。
- 仓库里**已有**图标能力：`file-icon.ts`（扩展名 → 6 个类别）+ `FileTypeIcon.tsx`（16px 折角纸 SVG）。但只接在 `GitPanel.tsx` 与 `GitGraphPanel.tsx`，文件树与标签页都没接。
- 现有映射是「第一代」做法：同类文件外貌完全相同。`package.json` 和 `.gitignore` 都是黄色，`tsconfig.json` 和 `package-lock.json` 分不出来。

**目标**

建一套 VS Code 形态的图标主题体系：主题是**可插拔的数据**（JSON 清单 + SVG 资源），用户可切换、可自行投放；内置主题只是其中一个包，在代码里不享受任何特权路径。

风格目标：清单格式对齐 VS Code 的 `iconTheme` 可读子集，使 Material Icon Theme 这类现成主题无需改造即可投放。

## 2. 分层与职责

严格单向依赖，箭头方向即 import 方向：

```
shared/icon-theme.ts        契约与类型（无 I/O、无 React）
        ↑                    ↑
loadFix/icons/*             preFix/workbench/*
（发现 / 归一 / 供资源）      （解析 / 呈现）
```

| 模块 | 单一职责 |
| --- | --- |
| `shared/icon-theme.ts` | 类型与常量：`IconTheme`、`IconThemeSummary`、`IconQuery`、`DEFAULT_ICON_THEME_ID`。纯声明。 |
| `loadFix/icons/theme-loader.ts` | 发现主题目录、读取并**归一**清单（不可信 JSON → `IconTheme`）。主进程唯一的主题 I/O 入口。 |
| `loadFix/icons/icon-protocol.ts` | 注册 `icon://` 协议；`resolveThemeAssetPath()` 是纯函数，负责 URL → 磁盘路径的**越界拦截**，可单测。 |
| `preFix/workbench/icon-resolver.ts` | 纯函数 `(theme, query) => url \| undefined`，实现三级查找。零依赖，纯可测。 |
| `preFix/workbench/IconThemeProvider.tsx` | 唯一持有「当前主题」的 React 上下文；订阅偏好变化。 |
| `preFix/workbench/FileTypeIcon.tsx` | 呈现层：拿 `query` 解析出 URL 渲染 `<img>`；无解析结果时回落到内置矢量图标。 |

为什么把「解析」和「呈现」拆开：三级查找的边界条件（精确名优先于扩展名、大小写、展开态、多段扩展名）是最容易写错也最值得测的部分，把它做成纯函数才能低成本覆盖；组件只负责画。

## 3. 清单格式

对齐 VS Code `iconTheme` 的可读子集。沿用其字段名，是为了让现成主题能直接用，避免自创一套方言。

```jsonc
{
  "name": "内置图标",
  "iconDefinitions": {
    "ts":  { "iconPath": "./icons/typescript.svg" },
    "npm": { "iconPath": "./icons/npm.svg" }
  },
  "fileNames":      { "package.json": "npm", ".gitignore": "git" },
  "fileExtensions": { "ts": "ts", "tsx": "ts" },
  "languageIds":    { "typescript": "ts" },
  "folderNames":         { "node_modules": "node" },
  "folderNamesExpanded": { "node_modules": "node-open" },
  "file":            "file",
  "folder":          "folder",
  "folderExpanded":  "folder-open",
  "rootFolder":       "folder",
  "rootFolderExpanded": "folder-open"
}
```

**三级查找顺序（`file` 条目）**

1. `fileNames` —— 完整文件名精确匹配（`package.json`、`Dockerfile`、`.gitignore`）
2. `fileExtensions` —— 扩展名（取最后一段；`a.b.spec.ts` → `ts`）
3. `languageIds` —— 语言 id 兜底（复用现有 `languageFor()`）
4. 都没命中 → 清单的 `file` 默认图标 → 再没有就用内置矢量回退

**目录走独立两级**：`folderNamesExpanded` / `folderNames` 精确匹配 → 清单的 `folderExpanded` / `folder` 默认。

为什么必须区分展开态：`node_modules` 收起时是普通文件夹、展开时应有不同造型，否则完全看不出开合。这也是 VS Code 保留两组字段的唯一原因。

**缺失字段的处理**：清单可以只写 `file`/`folder` 两个默认图标而不写任何映射——这是合法的最小主题。归一化阶段补齐空对象，下游不必到处判 `undefined`。

## 4. 资源如何送进渲染层

这是整件事最关键的一处，CSP 与打包形态共同约束。

**约束**

1. `index.html` 的 CSP 是 `img-src 'self' data:` —— 磁盘任意路径的 `file://` 会被拦。要么扩 CSP，要么走自定义协议。
2. 用户主题在 `userData` 下，不在 `app.asar` 内，`app://` 的静态映射够不到。
3. 因此必须有一条**受控的**资源通道，且必须自己做路径越界拦截——否则渲染层能借图标 URL 读到任意文件。

**方案：`icon://` 自定义协议**

- `protocol.registerSchemesAsPrivileged` 注册为 `standard` + `secure`，与现有 `app://` 同一处理方式（`window.ts` 已有先例）。
- URL 形如 `icon://theme/<themeId>/<encoded 相对路径>`。
- `resolveThemeAssetPath(root, themeId, relativePath)` 纯函数：
  - `path.resolve(root, themeId, relative)` 后 `path.relative(root, resolved)` 必须以 `themeId` 开头且不含 `..`
  - 扩展名白名单：只放行 `.svg` / `.png`（图标只需要这两种），防止被当成通用文件读取器
  - 越界或扩展名不符 → `null` → 返回 404
- 单条主题的清单里所有 `iconPath` 在**加载归一阶段**就被拼成最终 `icon://` URL。渲染层拿到的已经是完整 URL，不需要知道磁盘结构——磁盘布局不外泄。

**为什么不直接把 SVG 内联进 IPC 回传**

内联（把 SVG 文本塞进 `IconTheme`）看起来省一次请求，但代价是：切换主题要把整包资源过一遍 IPC；几百个图标会让偏好载荷膨胀；渲染层还得自己处理 `dangerouslySetInnerHTML` 的 XSS 面。用协议按需取、只取当前可见的图标，是更干净的方向。且 `<img>` 加载 `icon://` 天然不会有脚本执行能力，安全边界比内联 SVG 更硬。

## 5. 主题从哪来

三级来源，优先级从高到低：

1. **用户目录**：`<userData>/icon-themes/<id>/` —— 用户自行投放，可覆盖同名内置主题
2. **内置**：`<appPath>/dist/renderer/icon-themes/<id>/` —— 随包发布
3. 都没有 → 内置矢量回退（`FileTypeIcon` 现状那套折角纸）

**内置主题怎么进包**：新建 `preFix/../public/icon-themes/`（Vite `publicDir` 默认即 `public/`，构建时原样复制到 `dist/renderer/`）。不改 `electron-builder.yml`——`files: dist/**` 已经覆盖。

用户目录与内置目录走**同一套 loader 与同一套协议**，只有 root 不同。这是「内置主题不享受特权」的落点：没有 if-else 分支，只有两个 root。

**主题发现**：读目录下的 `*/icon-theme.json`。清单里 `name` 缺失时用目录名兜底。单个主题解析失败只跳过它并记日志，不能拖垮其他主题。

## 6. 偏好与设置

- `Preferences` 新增 `iconTheme: string`（主题 id），默认 `DEFAULT_ICON_THEME_ID`。
- `preferences-service` 读取时归一：指向不存在的主题 → 回落默认（与 `defaultModelId` 的处理一致，那里已有先例）。
- 设置页「通用」下新增一行下拉，选项来自 `editorAPI.listIconThemes()`。
- 切换即时生效：`IconThemeProvider` 订阅偏好变化，重新解析 URL，`<img>` 自然换图，不需要重载窗口。

## 7. 渲染接入点

三处，都必须用同一个 `FileTypeIcon`，避免出现「Git 面板有图标、文件树没有」这种再次分裂：

| 位置 | 传入 |
| --- | --- |
| `FileTree.tsx` | `{ path: entry.uri, kind: 'file' \| 'folder', expanded }` |
| `Tabs.tsx` | `{ path: item.uri, kind: 'file' }` |
| `GitPanel.tsx` / `GitGraphPanel.tsx` | 已有调用，改为新签名（仓库相对路径也适用） |

`FileTree` 的布局改动：`treeButton` 由 `display: block` 改为 `flex` + `alignItems: center` + `gap`，箭头单独用一个固定宽度的 `<span>`（否则不同层级因图标宽度不同而错位），文件名外层加 `overflow: hidden` 保留现有的省略号行为。

## 8. 兼容与降级

| 情况 | 行为 |
| --- | --- |
| 旧配置文件无 `iconTheme` | 合并默认值，回落到内置主题 |
| `iconTheme` 指向已删除主题 | `preferences-service` 归一为默认 |
| 清单 JSON 损坏 | 跳过该主题并记日志；界面用其他可用主题 |
| 清单里 `iconPath` 指向不存在的文件 | `<img>` 加载失败，`onError` 回落到内置矢量 |
| 清单缺 `file`/`folder` 默认图标 | 归一化补空对象，解析不出时走内置矢量 |

最后两条是刻意设计：**图标永远不应因数据问题变成空白**，空白比没有图标更糟——用户会以为文件坏了。

## 9. 测试策略

纯函数优先，组件只测「有没有画」：

- `icon-resolver.test.ts`：三级顺序（精确名压过扩展名）、大小写、多段扩展名、展开态目录、缺失回退链
- `theme-loader.test.ts`：清单归一（缺字段补齐、非法值剔除）、`iconPath` 改写为协议 URL、坏 JSON 只跳过自己
- `icon-protocol.test.ts`：`..` 越界、绝对路径注入、扩展名白名单拒绝、正常路径放行
- `icon-theme-provider.test.tsx`：SSR 渲染一个 `<FileTypeIcon>`，断言有 `img` 且 `src` 命中协议；解析失败时回落到 `svg`

## 10. 代价与推翻条件

**代价**

- 新增 1 条自定义协议 + 1 个公共资源目录，`window.ts` 的注册逻辑又多一处（可抽公共 helper，但要小心别为两处调用过度抽象）
- 图标从「编译进 JS 的矢量」变成「运行时请求的资源」，首次打开大目录会有 N 次图片请求。收益是覆盖度与可插拔，代价是可测量的启动开销——若实测文件树首屏明显变慢，退回「只对可见行渲染 + 缓存」，而不是退回第一代方案
- 清单格式对齐 VS Code 只是**可读子集**。VS Code 还有 `fontCharacter`（图标字体）、`fileNames` 之外的多级继承、`light`/`highContrast` 变体，这些不支持。若将来要完整兼容，需要扩展归一器而不是推翻分层

**推翻条件**

1. 若实测单个大目录（>2000 项）图标请求导致明显卡顿，且懒加载 + 缓存无法压到可接受范围 → 需要重新评估「是否只在文件树启用、标签页用内联矢量」
2. 若将来要求图标主题支持 `fontCharacter`（图标字体）→ 协议之外还要引入 `@font-face` 注入，方案要重做资源层

## 11. 落地顺序

1. `shared/icon-theme.ts` + `loadFix/icons/*`（含协议与归一）+ 测试
2. `public/icon-themes/builtin/`（一套真实可用的 SVG，覆盖常见语言与目录）
3. `preFix/workbench/icon-resolver.ts` + `IconThemeProvider` + 改造 `FileTypeIcon` + 测试
4. 接入三处渲染点 + 样式改动
5. 偏好字段 + 设置页下拉 + `listIconThemes` 通道
6. `tsc` / `vitest` / 打包安装验证

## 12. 实施记录与偏差

实际实现与上文设计的差异，逐条记录以便回溯：

**1. 图标由生成脚本产出，不是手写**

新增 `scripts/generate-icon-theme.mjs`，一次生成 44 个定义（31 个类型 + 12 个目录 + 通用文件）。理由：图标必须风格严格统一，手写必然出现 0.5px 级漂移，且改风格要逐个返工。脚本让「形状」只有一个定义处。产物是静态资源，运行时不依赖脚本。

**2. CSP 必须改，且改在 `index.html` 而非构建脚本**

设计时预判到 `img-src 'self' data:` 会拦 `icon://`，实查确认了。最终在 `index.html` 的 CSP 里加 `icon:`，让开发与生产走同一份声明；`vite.config.ts` 的 `transformIndexHtml` 只做 `connect-src` 的差异替换，不必重复维护 `img-src`。

**3. 三处几何 bug 由实际渲染发现，不是设计能预见的**

- 文件夹展开态前板算到 x=14.4，超出 16×16 viewBox 被裁成一条色带
- 展开态背板只给淡填充、无描边，16px 下几乎隐形，整图只剩一块斜条
- `sql` 三字符字标溢出纸张轮廓

结论：**图标的 16px 可读性必须靠真实渲染验证**，代码审阅看不出这三类问题。验证方式是 headless Chrome 截图 + 逐轮放大比对。

**4. `languageIds` 兜底已实现但当前未接线**

`resolveIconUrl` 支持第三个参数 `languageId`，解析器测试也覆盖了；但 `FileTypeIcon` 调用时没有传——传入它需要把 `languageFor()` 引入组件，而当前 31 个类型图标已覆盖扩展名表，语言兜底的边际收益不足以抵消这层耦合。**这是一处已知的、有意的留空**，将来要补只需在调用处传参。

**5. `useIconThemeLoader` 用 ref 固定加载函数**

设计时写的是 `[themeId, load]` 依赖数组。实现时意识到：调用方一旦传入内联箭头函数，每次渲染都会生成新引用，导致每帧重发 IPC。改用 ref 固定函数引用，依赖数组只留 `themeId`。

**6. 偏好归一依赖注入，未硬编码主题名**

`PreferencesService` 构造时可选注入 `() => iconThemes.list()`，读取偏好时据此判断 `iconTheme` 是否仍存在。列表为空（首次启动资源还没解包）时保留用户选择而不是归一掉，否则一次时序问题会永久清掉用户设置。

**7. 验证结果**

- `tsc` 0 错
- 56 文件 / 499 用例全绿，其中图标相关新增 4 个文件：`icon-asset`(15) / `icon-theme-loader`(14) / `icon-resolver`(15) / `icon-theme-render`(4)
- `vite build` 确认 44 个图标复制进 `dist/renderer/icon-themes/builtin/`
- 生产 `index.html` 的 CSP 确认含 `icon:`
