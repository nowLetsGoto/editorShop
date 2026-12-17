# AICodingEditor

首版桌面工作台采用 Electron + Monaco + React + TypeScript + StyleX + Radix UI。代码位于 `preFix`（渲染进程）、`loadFix`（主进程/预加载/本地服务）和 `shared`（跨层契约）。macOS 优先；Windows/Linux 适配边界已分开，但当前未在这两种系统上运行验证。

## 开发与构建

- `npm ci`：按 `package-lock.json` 安装依赖，并运行 Electron 安装步骤下载与当前平台匹配的运行时。
- `npm run typecheck`：TypeScript 检查。
- `npm test`：运行单元测试。
- `npm run dev`：启动 Vite 和 Electron 开发版。
- `npm run build`：检查类型并生成 renderer、main 和 preload 构建；这不是安装包。
- `npm run check:electron-runtime`：检查本机Electron运行时是否已下载。
- `npm run release:mac`：仅在 macOS 本机清理工程构建输出、运行测试和构建、生成DMG并写出校验清单；失败会停止且不会上传发布。

## macOS 本机安装包

首次安装依赖请运行 `npm ci`。Electron运行时下载失败时不要继续使用旧构建产物，请先解决当前网络/代理阻塞。生成的DMG位于 `release/`，其中应用可拖入 `/Applications`；当前发行未配置Developer ID签名或公证，macOS可能显示Gatekeeper提醒，不能视为公开发行包。`release/*.manifest.json`记录本机架构、产物大小及SHA-256。只有从DMG复制安装、弹出DMG后实际启动，并完成离线打开—编辑—保存—重开测试，才算本机安装闭环验收通过。

## 当前已落地

- Electron 安全窗口、受限 preload API、IPC 来源/参数/文件授权校验。
- React + StyleX 静态样式工作台、Radix 无障碍对话框边界、Monaco 延迟加载和编辑 worker。
- 打开文件/文件夹、分页目录读取、标签、dirty、undo/redo、显式保存/另存及外部变化通知。
- UTF-8 BOM、UTF-16、显式 GB18030 解码、LF/CRLF 写出；无效编码拒绝静默替换，混合换行只读保护。
- 文件授权范围、原子替换、磁盘基线冲突检查和原权限保留。
- macOS、Windows、Linux 独立平台适配入口。
- 自动化测试覆盖文档状态、撤销、保存基线、编码、权限授权、原子替换和平台路径配置。

## 未完成与已知阻塞

- 首次在本机的 Electron 安装脚本未完成，当前 `node_modules/electron/dist` 不存在；`npm run dev` 因 Electron 二进制缺失无法启动窗口。恢复网络代理后，在此目录执行 `npm ci`，再运行 `npm run dev`。
- 尚未实测真实 Electron GUI、中文 IME、崩溃恢复、Windows/Linux 运行或签名发行。
- 尚未完成混合换行转换 UI、恢复流程 UI、完整冲突比较 UI、设置持久化及性能基准。
- 当前 Monaco 首次激活压缩后约 592 KB；构建有 >500 KB chunk 警告。Monaco 编辑器通过首次打开文档时懒加载；仍需按批准基准做 release 性能评估。
- 首版不包含 AI、Git、终端、LSP、扩展、远程、项目脚本执行、网络索引或 Rust。

这些限制意味着当前是可类型检查、可构建 renderer/main 的开发骨架，不是已完成 P0 验收或可发行的稳定产品。
