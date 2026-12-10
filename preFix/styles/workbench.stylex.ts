import * as stylex from '@stylexjs/stylex';
import { tokens } from './tokens.stylex';

export const styles = stylex.create({
  root: {
    display: 'grid',
    gridTemplateRows: '40px minmax(0, 1fr) 24px',
    height: '100vh',
    minHeight: 0,
    // 未声明 color-scheme 时 UA 按浅色渲染原生控件与原生滚动条；声明后 UA 默认值整体转深色。
    colorScheme: 'dark',
    backgroundColor: tokens.background,
    color: tokens.text,
    fontFamily: 'system-ui, sans-serif'
  },
  splitPane: {
    display: 'grid',
    minHeight: 0
  },
  // 左栏只有一层包裹：常态 display:contents 不产生盒子、aside 直接充当网格子项；
  // 收起态必须是真实盒子（不能 display:none，否则自动排布会把分隔条排进 0px 列、编辑器排进 6px 列），
  // overflow:hidden 负责把 0 宽列里的侧栏底色/右边框裁掉，拖拽展开时又随列宽露出内容。
  splitPaneLeft: { display: 'contents' },
  splitPaneLeftCollapsed: { display: 'block', overflow: 'hidden' },
  divider: {
    // 分隔条本体保持透明：可见的 1px 竖线由 styles.sidebar 的 borderRight 提供，
    // 此处只负责抓取光标、指针独占与键盘焦点指示。
    cursor: 'col-resize',
    // 触摸滚动会抢走指针事件，拖拽期间必须由元素独占指针。
    touchAction: 'none',
    ':focus-visible': {
      outlineWidth: '2px',
      outlineStyle: 'solid',
      outlineColor: tokens.accent,
      outlineOffset: '-2px'
    }
  },
  // 工作台中段：左侧固定活动栏 + 右侧分栏容器。
  body: {
    display: 'grid',
    gridTemplateColumns: '48px minmax(0, 1fr)',
    minHeight: 0
  },
  activityBar: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: tokens.spacing1,
    paddingBlock: tokens.spacing2,
    backgroundColor: tokens.panel,
    borderRightWidth: 1,
    borderRightStyle: 'solid',
    borderRightColor: tokens.border
  },
  // 把 footerItems（设置入口）推到活动栏最底部。
  activityBarSpacer: { flexGrow: 1 },
  activityButton: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: 36,
    height: 36,
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  activityButtonActive: {
    color: tokens.accent,
    backgroundColor: tokens.elevated
  },
  searchPanel: {
    display: 'grid',
    // 显式把列宽钉在容器宽度上：隐式 auto 列的尺寸下限是各子项的 min-content，
    // 会被结果里 nowrap 的长代码行撑开，进而把 searchRow 右端的开关挤出可视区。
    gridTemplateColumns: 'minmax(0, 1fr)',
    gap: tokens.spacing2,
    padding: tokens.spacing2,
    alignContent: 'start'
  },
  searchRow: {
    // grid item 的 min-width 默认是 auto，仍会被自身 min-content 顶开，必须显式允许收缩。
    minWidth: 0,
    display: 'flex',
    // 输入框按内容变高时，按钮在垂直方向居中，而不是被拉高或贴顶。
    alignItems: 'center',
    gap: tokens.spacing1,
    // 边框、圆角与背景统一由父容器承担，输入框与按钮不再各自画盒子。
    backgroundColor: tokens.tab,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px'
    // 刻意不设 :focus-within —— 用户要求聚焦时容器边框保持 tokens.border，不做任何视觉变化。
  },
  searchInput: {
    // minWidth:0 是 flex 子项能收缩到内容宽度以下的前提，否则长查询会把开关挤出面板。
    flex: 1,
    minWidth: 0,
    boxSizing: 'border-box',
    // 自然高度 = paddingBlock(1) + lineHeight(18) + paddingBlock(1) = 20px，与 searchToggle 的 height 一致。
    paddingBlock: '1px',
    paddingInline: tokens.spacing2,
    // textarea 无显式背景时会落回 UA 的 Field 底色（浅色白），必须显式透明让父容器底色透上来。
    backgroundColor: 'transparent',
    // 边框只由 searchRow 提供；这里显式写死宽度与样式，杜绝 UA 默认边框或聚焦边框冒出来。
    borderWidth: 0,
    borderStyle: 'none',
    color: tokens.text,
    // 多行文本框按内容增高，不允许内部滚动；行高固定，scrollHeight 量出来的高度才稳定。
    resize: 'none',
    overflow: 'hidden',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    lineHeight: '18px',
    // AutoGrowTextarea 会用内联 height 覆盖高度，min-height 保证内容再短也不低于按钮高度。
    minHeight: '20px',
    // textarea 不继承页面字体，显式对齐面板的排版。
    fontFamily: 'inherit',
    fontSize: '12px',
    // 外观与焦点环都归 searchRow，这里必须去掉自身 outline，否则会画在容器内部。
    outline: 'none'
  },
  searchOptions: {
    display: 'flex',
    gap: tokens.spacing1,
    flexShrink: 0,
    paddingRight: tokens.spacing1
  },
  searchToggle: {
    // 边框计入高度（border-box），未选中态边框虽透明也不影响尺寸，与输入框严格等高。
    boxSizing: 'border-box',
    // 固定 20px：border-box 下内容区 = 20 - 2×1px 边框 = 18px = lineHeight。
    height: '20px',
    paddingBlock: 0,
    paddingInline: tokens.spacing1,
    color: tokens.muted,
    // 容器底色已是 tokens.tab，未选中态再画同色背景与边框会在容器里留下多余小方框。
    // 边框只把颜色设为透明，宽度保留，选中时按钮不会因边框出现而改变尺寸跳动。
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderRadius: '3px',
    cursor: 'pointer',
    fontSize: '11px',
    lineHeight: '18px',
    ':hover': { color: tokens.text },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '1px' }
  },
  searchToggleActive: {
    // 半透明蓝蒙层透出面板底色；边框用实心 accent，文字保持亮色。
    backgroundColor: tokens.accentOverlay,
    borderColor: tokens.accent,
    color: tokens.text
  },
  // 与 searchRow 同理：直接子项都要显式允许收缩到列宽。
  searchStatus: { minWidth: 0, margin: 0, color: tokens.muted, fontSize: '12px' },
  searchGroup: { minWidth: 0, marginTop: tokens.spacing1 },
  searchGroupTitle: {
    margin: 0,
    marginBottom: tokens.spacing1,
    color: tokens.text,
    fontSize: '12px',
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  searchResults: { listStyle: 'none', margin: 0, padding: 0 },
  searchResultButton: {
    display: 'flex',
    gap: tokens.spacing2,
    width: '100%',
    textAlign: 'left',
    paddingBlock: tokens.spacing1,
    paddingInline: tokens.spacing1,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { backgroundColor: tokens.elevated },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  searchResultLine: { flexShrink: 0, color: tokens.muted, minWidth: '24px', textAlign: 'right' },
  // flex 子项；overflow:hidden 已使 min-width:auto 归零，这里再显式写一次，表明它必须被压缩。
  searchResultText: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // <mark> 默认是亮黄底，在深色面板上不可读；用既有 tokens 覆盖，不引入新颜色。
  searchMark: { color: tokens.background, backgroundColor: tokens.accent },
  extensionsPanel: { minWidth: 0, display: 'flex', flexDirection: 'column', gap: tokens.spacing2, padding: tokens.spacing2 },
  extensionsHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: tokens.text, fontSize: '13px' },
  extensionsCount: { color: tokens.muted, fontSize: '11px' },
  extensionsSearchRow: { display: 'flex', gap: tokens.spacing1 },
  // 聚焦时不改变边框颜色、不显示浏览器默认外圈，也不出现原生清除按钮。
  extensionsSearch: { flexGrow: 1, minWidth: 0, paddingBlock: '5px', paddingInline: tokens.spacing2, color: tokens.text, backgroundColor: tokens.tab, borderWidth: 1, borderStyle: 'solid', borderColor: tokens.border, borderRadius: '3px', ':focus-visible': { outlineWidth: 0, borderColor: tokens.border }, '::-webkit-search-cancel-button': { display: 'none' } },
  extensionsFilter: { paddingInline: tokens.spacing1, color: tokens.muted, backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'solid', borderColor: tokens.border, borderRadius: '3px', cursor: 'pointer' },
  extensionsList: { display: 'flex', flexDirection: 'column', gap: tokens.spacing1 },
  extensionCard: { display: 'flex', gap: tokens.spacing2, padding: tokens.spacing1, backgroundColor: tokens.background, borderWidth: 1, borderStyle: 'solid', borderColor: tokens.border, borderRadius: '4px' },
  extensionIcon: { width: '30px', height: '30px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '6px', color: tokens.text, fontSize: '15px', fontWeight: 600 },
  extensionIconBlue: { backgroundColor: '#185fa5' },
  extensionIconOrange: { backgroundColor: '#ba7517' },
  extensionIconPurple: { backgroundColor: '#534ab7' },
  extensionIconImage: { width: '30px', height: '30px', flexShrink: 0, borderRadius: '6px', objectFit: 'cover' },
  extensionCardSelected: { borderColor: tokens.accent },
  // 需要扩展宿主的插件用弱化标签标出，避免用户误以为装完就能用。
  // 已安装项的「管理」入口：小图标，不抢安装按钮的视觉重量。
  extensionManage: { flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '2px', color: tokens.muted, backgroundColor: 'transparent', borderWidth: 0, cursor: 'pointer', ':hover': { color: tokens.text } },
  extensionBadge: { flexShrink: 0, paddingInline: tokens.spacing1, borderRadius: '3px', backgroundColor: tokens.tab, color: tokens.muted, fontSize: '10px' },
  // 右侧详情页：作为标签栏里的一个页签内容，占满标签栏下的那一行并自己滚动。
  extensionDetailsPane: { minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', flexGrow: 1, padding: tokens.spacing3, gap: tokens.spacing2, overflowY: 'auto' },
  extensionDetailsHeader: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: tokens.spacing3 },
  extensionDetailsIdentity: { display: 'flex', alignItems: 'center', gap: tokens.spacing2, minWidth: 0 },
  extensionDetailsIcon: { width: '48px', height: '48px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '10px', color: tokens.text, fontSize: '22px', fontWeight: 600 },
  extensionDetailsIconImage: { width: '48px', height: '48px', flexShrink: 0, borderRadius: '10px', objectFit: 'cover' },
  extensionDetailsTitleBlock: { minWidth: 0 },
  extensionDetailsTitle: { margin: 0, fontSize: '18px', fontWeight: 600, color: tokens.text, overflowWrap: 'anywhere' },
  extensionDetailsMeta: { margin: '4px 0 0', fontSize: '12px', color: tokens.muted },
  extensionDetailsActions: { display: 'flex', alignItems: 'center', gap: tokens.spacing1, flexShrink: 0 },
  extensionPrimaryAction: { paddingBlock: '4px', paddingInline: tokens.spacing3, color: tokens.background, backgroundColor: tokens.accent, borderWidth: 0, borderRadius: '3px', cursor: 'pointer', fontSize: '12px' },
  extensionDetailsBody: { display: 'flex', flexDirection: 'column', gap: tokens.spacing1, maxWidth: '720px' },
  extensionDetailsSectionTitle: { margin: `${tokens.spacing2} 0 0`, fontSize: '13px', color: tokens.text },
  extensionDetailsText: { margin: 0, fontSize: '12px', lineHeight: 1.7, color: tokens.muted, overflowWrap: 'anywhere' },
  extensionCardBody: { minWidth: 0, flexGrow: 1 },
  extensionTitleRow: { display: 'flex', gap: tokens.spacing1, justifyContent: 'space-between', alignItems: 'center', color: tokens.text, fontSize: '12px' },
  extensionTitle: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  extensionAction: { flexShrink: 0, paddingInline: tokens.spacing1, color: tokens.accent, backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'solid', borderColor: tokens.accent, borderRadius: '3px', cursor: 'pointer' },
  extensionCardBodyP: { margin: '3px 0', color: tokens.muted, fontSize: '11px', lineHeight: 1.4 },
  extensionCardBodySmall: { color: tokens.muted, fontSize: '10px' },
  extensionDetail: { display: 'flex', flexDirection: 'column', gap: tokens.spacing2, color: tokens.text, fontSize: '12px' },
  extensionsBack: { alignSelf: 'flex-start', padding: 0, color: tokens.accent, backgroundColor: 'transparent', borderWidth: 0, cursor: 'pointer' },
  extensionDetailHeading: { display: 'flex', alignItems: 'center', gap: tokens.spacing2 },
  extensionDetailHeadingH3: { margin: 0, fontSize: '14px' },
  extensionCapability: { display: 'flex', flexDirection: 'column', gap: '2px', padding: tokens.spacing1, backgroundColor: tokens.tab, borderRadius: '3px' },
  extensionPlaceholder: { margin: 0, color: tokens.muted, fontSize: '11px' },
  // 扩展市场面板将内部内容控制在侧栏宽度内，避免列表卡片推出横向滚动。
  sidebarHint: { margin: 0, padding: tokens.spacing3, color: tokens.muted, fontSize: '12px' },
  // 收起时只能往右拖回来，因此换成方向性光标；展开态左右都能拖，用 col-resize。
  dividerCollapsed: { cursor: 'e-resize' },
  sidebar: {
    minWidth: 0,
    backgroundColor: tokens.panel,
    borderRightWidth: 1,
    borderRightStyle: 'solid',
    borderRightColor: tokens.border,
    // 禁止横向滚动：子元素万一超出也只被裁掉，不会出现横向滚动条把内容推走。
    overflowY: 'auto',
    overflowX: 'hidden',
    // 滚动条属于滚动容器自身，因此只写在 sidebar 上，不做全局覆盖（免得连 Monaco 一起改掉）。
    '::-webkit-scrollbar': { width: '6px', height: '6px' },
    '::-webkit-scrollbar-track': { backgroundColor: 'transparent' },
    '::-webkit-scrollbar-thumb': {
      backgroundColor: tokens.border,
      borderRadius: '3px'
    },
    '::-webkit-scrollbar-thumb:hover': { backgroundColor: tokens.muted }
  },
  main: {
    minWidth: 0,
    minHeight: 0,
    display: 'grid',
    gridTemplateRows: '36px minmax(0, 1fr)',
    backgroundColor: tokens.background
  },
  // Webview 是主区唯一内容：没有 Tabs 行，把整块高度都给它，
  // 否则面板会被塞进 36px 的首轨，iframe 只剩约 150px 高、正文被裁成一条白条。
  mainWebview: { gridTemplateRows: 'minmax(0, 1fr)' },
  // 双栏 diff 没有公共 Tabs 行：首轨给工作区，第二轨仅容纳可选的底部面板。
  mainDiffWorkspace: { gridTemplateRows: 'minmax(0, 1fr) auto' },
  // 有调试会话时多出一条紧凑工具栏：标签栏 / 工具栏 / 编辑器 / 底部面板。
  mainDebug: { gridTemplateRows: '36px auto minmax(0, 1fr)' },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing2,
    paddingInline: tokens.spacing3,
    backgroundColor: tokens.elevated
  },
  button: {
    color: tokens.text,
    backgroundColor: tokens.tab,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px',
    paddingBlock: tokens.spacing1,
    paddingInline: tokens.spacing2,
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.elevated },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '2px' }
  },
  tabs: {
    display: 'flex',
    minWidth: 0,
    overflowX: 'auto',
    backgroundColor: tokens.panel
  },
  tab: {
    // 标签现在是「文字 + 关闭按钮」的容器，用 flex 让两者垂直居中并留出间距。
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing1,
    paddingBlock: tokens.spacing2,
    paddingInline: tokens.spacing3,
    color: tokens.text,
    backgroundColor: tokens.tab,
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    cursor: 'pointer'
  },
  tabLabel: {
    // 长文件名必须自己省略，否则会把关闭按钮挤出标签。
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '220px'
  },
  tabClose: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    borderRadius: '3px',
    ':hover': { color: tokens.text, backgroundColor: tokens.elevated },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  activeTab: {
    backgroundColor: tokens.background,
    borderTopWidth: 2,
    borderTopStyle: 'solid',
    borderTopColor: tokens.accent
  },
  tree: { listStyle: 'none', padding: tokens.spacing2, margin: 0 },
  // 被剪切的条目降低不透明度，作为「已剪切」的可见反馈。
  treeRowCut: { opacity: 0.5 },
  contextMenu: {
    position: 'fixed',
    zIndex: 1000,
    minWidth: '160px',
    paddingBlock: tokens.spacing1,
    backgroundColor: tokens.elevated,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    // 与 dialogContent 同一套投影，让浮层从平面里浮起来。
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)'
  },
  contextMenuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing2,
    width: '100%',
    textAlign: 'left',
    paddingBlock: tokens.spacing1,
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { backgroundColor: tokens.tab },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  // 标签占满剩余宽度，子菜单指示器才会被推到最右侧。
  contextMenuLabel: { flexGrow: 1, textAlign: 'left' },
  // 快捷键提示贴右，与标签同基线、颜色弱化，不抢主文案。
  contextMenuShortcut: { marginInlineStart: tokens.spacing3, color: tokens.muted, fontSize: '12px' },
  contextMenuSeparator: { height: '1px', marginBlock: tokens.spacing1, backgroundColor: tokens.border },
  contextSubmenu: {
    position: 'absolute',
    left: '100%',
    zIndex: 1000,
    minWidth: '140px',
    paddingBlock: tokens.spacing1,
    backgroundColor: tokens.elevated,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)'
  },
  contextMenuItemDisabled: {
    color: tokens.muted,
    cursor: 'default',
    ':hover': { backgroundColor: 'transparent' }
  },
  // 重命名输入框：沿用搜索输入框的观感，但边框归自己（不在 searchRow 那种容器里）。
  renameInput: {
    width: '100%',
    boxSizing: 'border-box',
    paddingBlock: '1px',
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: tokens.tab,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px',
    lineHeight: '18px',
    fontFamily: 'inherit',
    fontSize: '12px',
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '1px' }
  },
  treeButton: {
    display: 'block',
    width: '100%',
    textAlign: 'left',
    // 侧边栏已禁止横向滚动，长文件名必须自己以省略号收尾，否则会被直接切掉。
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    paddingBlock: tokens.spacing1,
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.elevated }
  },
  status: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    paddingInline: tokens.spacing3,
    color: tokens.text,
    backgroundColor: tokens.status,
    fontSize: '12px',
    overflow: 'hidden'
  },
  editor: { minHeight: 0, minWidth: 0 },
  // 状态栏右端固定放「命令面板」入口，给 ⌘⇧P 一个可发现的落点。
  statusCommands: {
    marginLeft: 'auto',
    paddingBlock: '1px',
    paddingInline: tokens.spacing1,
    color: tokens.muted,
    backgroundColor: 'transparent',
    borderWidth: 0,
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { color: tokens.text }
  },
  // 非阻塞提示条：固定定位，既不占根网格的轨道，也不拦点击。
  toast: {
    position: 'fixed',
    right: tokens.spacing3,
    bottom: '32px',
    zIndex: 20,
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacing2,
    maxWidth: '420px',
    paddingBlock: tokens.spacing2,
    paddingInlineStart: tokens.spacing3,
    paddingInlineEnd: tokens.spacing2,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    backgroundColor: tokens.elevated,
    color: tokens.text,
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)'
  },
  toastText: { minWidth: 0, fontSize: '12px', lineHeight: '18px' },
  toastClose: {
    flexShrink: 0,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.muted,
    fontSize: '14px',
    lineHeight: '16px',
    cursor: 'pointer'
  },
  // Nested worktree diff editors are flex children; grow only when that route opts in.
  editorFillAvailableSpace: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  dialogOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: tokens.overlay
  },
  dialogContent: {
    position: 'fixed',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 'min(480px, calc(100vw - 32px))',
    padding: '20px',
    color: tokens.text,
    backgroundColor: tokens.panel,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '6px',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)'
  },
  dialogTitle: { marginBlock: 0, marginBottom: tokens.spacing2, fontSize: '18px' },
  dialogActions: { display: 'flex', justifyContent: 'flex-end', gap: tokens.spacing2, marginTop: tokens.spacing3 },
  // 设置页需要左右两栏，比默认对话框宽得多；只覆盖尺寸，不复制整份外观。
  dialogContentWide: {
    width: 'min(760px, calc(100vw - 32px))',
    height: 'min(520px, calc(100vh - 64px))',
    display: 'flex',
    flexDirection: 'column'
  },
  // 命令面板贴着上方出现，和居中的确认框不是同一种弹层。
  commandPaletteContent: {
    position: 'fixed',
    top: '12vh',
    left: '50%',
    transform: 'translateX(-50%)',
    width: 'min(560px, calc(100vw - 32px))',
    maxHeight: '60vh',
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2,
    padding: tokens.spacing2,
    color: tokens.text,
    backgroundColor: tokens.panel,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '6px',
    boxShadow: '0 12px 32px rgba(0, 0, 0, 0.35)'
  },
  commandPaletteInput: {
    width: '100%',
    paddingBlock: '6px',
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: tokens.background,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    fontSize: '13px',
    outline: 'none'
  },
  commandPaletteList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    margin: 0,
    padding: 0,
    overflowY: 'auto',
    listStyle: 'none'
  },
  commandPaletteItem: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing2,
    width: '100%',
    paddingBlock: '5px',
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: '3px',
    textAlign: 'left',
    cursor: 'pointer',
    fontSize: '12px'
  },
  commandPaletteItemActive: { backgroundColor: tokens.elevated },
  commandPaletteHint: { color: tokens.muted, fontSize: '11px' },
  // 扩展视图：活动栏容器 → 侧栏分区 → 树行，三层各司其职。
  extensionViews: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2,
    padding: tokens.spacing2,
    overflowY: 'auto',
    minHeight: 0
  },
  extensionViewSection: { display: 'flex', flexDirection: 'column', gap: '1px' },
  extensionViewHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing1 },
  extensionViewAction: {
    paddingInline: tokens.spacing1,
    color: tokens.muted,
    backgroundColor: 'transparent',
    borderWidth: 0,
    cursor: 'pointer',
    fontSize: '11px',
    ':hover': { color: tokens.text }
  },
  extensionViewTitle: {
    margin: 0,
    paddingBlock: '2px',
    color: tokens.muted,
    fontSize: '11px',
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: '0.04em'
  },
  extensionTreeRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    width: '100%',
    paddingBlock: '2px',
    paddingRight: tokens.spacing2,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    textAlign: 'left',
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { backgroundColor: tokens.elevated }
  },
  extensionTreeIcon: { flexShrink: 0, width: '10px', color: tokens.muted, fontSize: '10px' },
  extensionTreeHint: { flexShrink: 0, marginLeft: 'auto', color: tokens.muted, fontSize: '11px' },
  // Webview 占满主区：标题栏 + 沙箱 iframe。
  webviewPanel: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    minHeight: 0,
    backgroundColor: tokens.background
  },
  webviewHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing2,
    paddingBlock: tokens.spacing2,
    paddingInline: tokens.spacing3,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border
  },
  webviewFrame: {
    flexGrow: 1,
    width: '100%',
    borderWidth: 0,
    backgroundColor: '#ffffff'
  },
  settingsBody: {
    display: 'grid',
    gridTemplateColumns: '160px minmax(0, 1fr)',
    gap: tokens.spacing3,
    minHeight: 0,
    flexGrow: 1
  },
  settingsNav: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing1,
    paddingRight: tokens.spacing2,
    borderRightWidth: 1,
    borderRightStyle: 'solid',
    borderRightColor: tokens.border
  },
  settingsNavItem: {
    textAlign: 'left',
    paddingBlock: tokens.spacing1,
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderRadius: '3px',
    cursor: 'pointer',
    fontSize: '13px'
  },
  settingsNavItemActive: { backgroundColor: tokens.tab, color: tokens.accent },
  settingsContent: { minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: tokens.spacing3 },
  settingsField: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacing3 },
  settingsFieldText: { display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 },
  settingsFieldTitle: { fontSize: '13px', color: tokens.text },
  settingsFieldHint: { fontSize: '11px', color: tokens.muted },
  settingsControl: {
    paddingBlock: '1px',
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: tokens.tab,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px',
    fontSize: '12px',
    accentColor: tokens.accent,
    // 不保留 UA 的聚焦环：它在深色下是橙黄色，与面板配色冲突。
    outline: 'none'
  },
  // 原生 checkbox 在深色主题下由 color-scheme 处理，这里只统一强调色与尺寸。
  settingsCheckbox: { width: '16px', height: '16px', cursor: 'pointer', accentColor: tokens.accent },
  // 扩展设置：一个扩展一段，段内字段行直接复用通用设置那一套。
  settingsSection: { display: 'flex', flexDirection: 'column', gap: tokens.spacing2 },
  settingsSectionTitle: { margin: 0, fontSize: '13px', fontWeight: 600, color: tokens.text },
  settingsEmpty: { margin: 0, fontSize: '12px', color: tokens.muted },

  // 集成终端：固定在编辑器下方的面板，自身不滚动（滚动交给 xterm）。
  terminalPanel: {
    display: 'flex',
    flexDirection: 'column',
    height: '240px',
    flexShrink: 0,
    minHeight: 0,
    backgroundColor: tokens.background
  },
  // 只有这一条可见的上边框，同时是高度拖拽的命中区。
  terminalResizeHandle: {
    flexShrink: 0,
    height: '6px',
    cursor: 'row-resize',
    touchAction: 'none',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border,
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  // 面板视图切换（问题 / 输出 / 调试控制台 / 终端）与右侧动作区。
  panelHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing2,
    paddingInline: tokens.spacing2,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border
  },
  // 页签间距刻意大于 token 的 8px：四个中文页签字面很宽，8px 会连成一片、
  // 看不出「哪个是可点的独立页签」。20px 与 VS Code 的观感接近。
  panelTabs: { display: 'flex', alignItems: 'center', gap: '20px' },
  panelTab: {
    paddingBlock: tokens.spacing1,
    paddingInline: 0,
    borderWidth: 0,
    borderBottomWidth: 2,
    borderBottomStyle: 'solid',
    borderBottomColor: 'transparent',
    backgroundColor: 'transparent',
    color: tokens.muted,
    fontSize: '12px',
    cursor: 'pointer',
    ':hover': { color: tokens.text }
  },
  panelTabActive: { color: tokens.text, borderBottomColor: tokens.accent },
  panelActions: { display: 'flex', alignItems: 'center', gap: tokens.spacing1 },
  // 三个动作（新建 / 更多 / 关闭）用同一个 20×20 的居中盒子：
  // 图标本身尺寸不同（14 / 12），靠固定盒 + flex 居中保证行内水平、垂直都对齐。
  panelAction: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '20px',
    height: '20px',
    boxSizing: 'border-box',
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text }
  },
  // 其余视图暂无数据源，给出诚实的空态而不是假内容。
  panelEmpty: { margin: 0, padding: tokens.spacing3, color: tokens.muted, fontSize: '12px' },
  // 调试控制台：等宽字体 + 保留换行，长输出自己滚动。
  panelOutput: {
    margin: 0,
    padding: tokens.spacing3,
    flexGrow: 1,
    minHeight: 0,
    overflow: 'auto',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: '12px',
    lineHeight: 1.5,
    whiteSpace: 'pre-wrap',
    color: tokens.text
  },
  // 调试工具栏：夹在标签栏与编辑器之间的一条紧凑横条（约 32px）。
  debugToolbar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing2,
    height: '32px',
    boxSizing: 'border-box',
    paddingInline: tokens.spacing3,
    backgroundColor: tokens.panel,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border
  },
  debugToolbarStatus: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    fontSize: '12px',
    color: tokens.muted
  },
  debugToolbarActions: { display: 'flex', alignItems: 'center', gap: tokens.spacing1, flexShrink: 0 },
  // 与工具栏同高的小按钮：复用 styles.button 的配色，只把内边距和字号收紧。
  debugToolbarButton: {
    paddingBlock: '2px',
    paddingInline: tokens.spacing2,
    fontSize: '12px',
    ':disabled': { opacity: 0.45, cursor: 'default', backgroundColor: tokens.tab }
  },
  // 底部面板的「调试」页：调用栈 + 变量，整块自己滚动。
  debugBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing1,
    flexGrow: 1,
    minHeight: 0,
    overflow: 'auto',
    padding: tokens.spacing3,
    fontSize: '12px'
  },
  debugSectionTitle: { margin: `${tokens.spacing1} 0 0`, fontSize: '11px', fontWeight: 600, color: tokens.muted },
  debugFrames: { display: 'flex', flexDirection: 'column' },
  debugFrame: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing2,
    width: '100%',
    paddingBlock: '2px',
    paddingInline: tokens.spacing2,
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '12px',
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.tab },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  debugFrameActive: { backgroundColor: tokens.accentOverlay },
  debugFrameName: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  debugFrameSource: { marginInlineStart: 'auto', flexShrink: 0, color: tokens.muted, fontSize: '11px' },
  debugScope: { display: 'flex', flexDirection: 'column', marginBottom: tokens.spacing1 },
  debugScopeName: { margin: 0, fontSize: '11px', color: tokens.text },
  debugVariable: {
    display: 'flex',
    alignItems: 'baseline',
    gap: tokens.spacing2,
    paddingInline: tokens.spacing2,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
  },
  debugVariableName: { flexShrink: 0, color: tokens.accent },
  debugVariableValue: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.text
  },
  // 面板区域 = 终端区 + 右侧终端列表（列表只在多终端时出现）。
  terminalBody: { display: 'flex', flexGrow: 1, minHeight: 0, overflow: 'hidden' },
  // 分屏时用 1px 间隙透出分隔线，避免再引入额外元素。
  terminalPanes: {
    display: 'flex',
    gap: '1px',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: tokens.border
  },
  // 终端列表：贴在面板右侧竖排，不占用标题栏。
  terminalSidebar: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    width: '200px',
    boxSizing: 'border-box',
    flexShrink: 0,
    paddingBlock: tokens.spacing1,
    // 右侧留出间距：否则悬停的图标会贴到面板边缘、看起来像被切掉。
    paddingInline: tokens.spacing2,
    overflowY: 'auto',
    overflowX: 'hidden'
  },
  // 终端区与列表之间的竖线：可见线只有 1px，命中区 6px，可左右拖拽调整列表宽度。
  terminalSidebarHandle: {
    flexShrink: 0,
    width: '6px',
    cursor: 'col-resize',
    touchAction: 'none',
    borderLeftWidth: 1,
    borderLeftStyle: 'solid',
    borderLeftColor: tokens.border,
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  terminalSidebarItem: {
    display: 'flex',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: tokens.spacing1,
    // 不设 width:100%：列 flex 容器已会 stretch 子项；100% 再叠 padding 会溢出内容区，
    // 被 sidebar 的 overflowX:hidden 裁切，正好把末尾删除图标挤到面板边缘。
    boxSizing: 'border-box',
    paddingBlock: '5px',
    paddingInlineStart: tokens.spacing2,
    paddingInlineEnd: tokens.spacing3,
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '13px',
    textAlign: 'left',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    ':hover': { backgroundColor: tokens.tab }
  },
  // 选中行用半透明 accent 蒙层（与文件树选中态一致），切换时一眼可辨。
  terminalSidebarItemActive: { backgroundColor: tokens.accentOverlay },
  terminalSidebarLabel: {
    flexGrow: 1,
    minWidth: 0,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '13px',
    textAlign: 'left',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  },
  // 行内图标与悬停时出现的动作按钮共用这套观感。
  terminalSidebarIcon: { display: 'flex', alignItems: 'center', flexShrink: 0, color: tokens.muted },
  terminalSidebarAction: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text }
  },
  terminalSidebarActionHidden: { visibility: 'hidden', pointerEvents: 'none' },
  // 拆分与关闭之间只靠 flex 的 4px 太挤（墨迹仅隔约 8px），看不出是两个独立动作；
  // 给后一个动作再补 4px，盒间距 8px、墨迹间距约 12px。
  terminalSidebarActionGap: {
    marginInlineStart: tokens.spacing1
  },
  terminalView: {
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 0,
    padding: tokens.spacing1,
    backgroundColor: tokens.background
  },
  // 源代码管理面板：分支、变更分组、提交框、文件历史。
  gitPanel: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    height: '100%',
    minHeight: 0,
    overflowY: 'auto'
  },
  gitHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing1,
    paddingInline: tokens.spacing2,
    paddingBlock: '6px',
    color: tokens.text,
    fontSize: '12px',
    letterSpacing: '0.04em',
    textTransform: 'uppercase'
  },
  gitIconButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    boxSizing: 'border-box',
    padding: 0,
    borderWidth: 0,
    borderRadius: '4px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.tab },
    ':disabled': { opacity: 0.5, cursor: 'default' }
  },
  gitBranchRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    paddingInline: tokens.spacing2,
    paddingBlock: '4px',
    color: tokens.text,
    fontSize: '12px',
    minWidth: 0
  },
  gitBranchIcon: { display: 'flex', color: tokens.accent, flexShrink: 0 },
  gitBranchName: {
    flexGrow: 1,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  gitBranchDelta: { color: tokens.muted, flexShrink: 0 },
  gitIdentityCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    marginInline: tokens.spacing2,
    marginBlock: '6px',
    padding: tokens.spacing2,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    backgroundColor: tokens.tab
  },
  gitIdentityTitle: { color: tokens.text, fontSize: '12px' },
  gitIdentityText: { margin: 0, color: tokens.muted, fontSize: '12px', lineHeight: 1.5 },
  // 身份一行常驻：随时能看到「当前全局 git 身份是谁」，不必等缺配置时才出现。
  gitIdentityRow: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing1,
    paddingInline: tokens.spacing2,
    paddingBlock: '2px',
    color: tokens.muted,
    fontSize: '11px'
  },
  gitIdentityValue: {
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  gitCommandRow: { display: 'flex', alignItems: 'center', gap: '4px' },
  gitCommandText: { flexGrow: 1, minWidth: 0 },
  gitCopyButton: {
    flexShrink: 0,
    padding: '2px 6px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    fontSize: '11px',
    ':hover': { color: tokens.text, borderColor: tokens.accent }
  },
  gitCommand: {
    display: 'block',
    padding: '4px 6px',
    borderRadius: '3px',
    backgroundColor: tokens.background,
    color: tokens.text,
    fontSize: '11px',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    whiteSpace: 'nowrap',
    overflowX: 'auto'
  },
  gitCommandInline: {
    padding: '1px 4px',
    borderRadius: '3px',
    backgroundColor: tokens.background,
    fontSize: '11px'
  },
  gitLinkButton: {
    alignSelf: 'flex-start',
    padding: '2px 6px',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.accent,
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { textDecoration: 'underline' }
  },
  gitCommitBox: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    paddingInline: tokens.spacing2,
    paddingBlock: '6px'
  },
  gitCommitInput: {
    width: '100%',
    boxSizing: 'border-box',
    resize: 'vertical',
    minHeight: '46px',
    padding: '6px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px',
    backgroundColor: tokens.background,
    color: tokens.text,
    fontSize: '12px',
    fontFamily: 'inherit',
    ':focus-visible': { outlineWidth: 0, borderColor: tokens.accent }
  },
  gitCommitRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing1
  },
  gitCommitHint: { color: tokens.muted, fontSize: '11px' },
  // 满宽主按钮：面板里只允许有这一个主要动作，避免「先暂存再提交」两个同等权重的按钮。
  gitCommitButton: {
    width: '100%',
    paddingBlock: '6px',
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: tokens.accent,
    color: '#ffffff',
    fontSize: '12px',
    fontWeight: 500,
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.accent },
    ':disabled': { opacity: 0.45, cursor: 'default' }
  },
  // 上边框把两组列表彼此、以及与上方提交框分开：两个列表必须一眼看出是两段，不是一整条。
  gitSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
    paddingBlock: '2px',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border
  },
  gitSectionTitle: {
    paddingInline: tokens.spacing2,
    paddingBlock: '4px',
    color: tokens.muted,
    fontSize: '11px',
    letterSpacing: '0.04em',
    textTransform: 'uppercase'
  },
  gitSectionHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    paddingInline: tokens.spacing1
  },
  // 折叠开关本身就是标题行：字号与颜色写在这里，省掉一层只负责排版的 span。
  // 占满标题侧剩余宽度，点标题任意位置都能收起/展开。
  gitSectionToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    flexGrow: 1,
    minWidth: 0,
    paddingInline: '2px',
    paddingBlock: '4px',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.muted,
    fontSize: '11px',
    letterSpacing: '0.04em',
    cursor: 'pointer',
    textAlign: 'left',
    ':hover': { color: tokens.text }
  },
  // 侧栏可拖窄：标题过长时省略，而不是把「全部暂存」挤成两行。
  gitSectionLabel: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // 展开时朝下，收起时转 -90° 朝右：只用一个字形，方向交给 transform。
  gitChevron: {
    width: '10px',
    flexShrink: 0,
    color: tokens.muted,
    fontSize: '9px',
    lineHeight: 1,
    transitionProperty: 'transform',
    transitionDuration: '120ms'
  },
  gitChevronCollapsed: { transform: 'rotate(-90deg)' },
  // 计数徽标：跟 Trae 一致放在整行最右端，与右侧动作按钮区分开。
  gitSectionCount: {
    flexShrink: 0,
    minWidth: '16px',
    paddingInline: '4px',
    borderRadius: '8px',
    backgroundColor: tokens.tab,
    color: tokens.muted,
    fontSize: '10px',
    lineHeight: '16px',
    textAlign: 'center'
  },
  // 分组级主操作（全部暂存 / 全部取消暂存）：图标 + 计数徽标。  // 徽标嵌在按钮里，跟 Trae 一致——数量就是「这个动作会作用于多少个文件」。
  gitSectionAction: {
    display: 'flex',
    alignItems: 'center',
    gap: '3px',
    flexShrink: 0,
    paddingInline: '4px',
    paddingBlock: '3px',
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.tab },
    ':disabled': { opacity: 0.4, cursor: 'default' }
  },
  gitSectionBadge: {
    minWidth: '14px',
    paddingInline: '3px',
    borderRadius: '7px',
    backgroundColor: tokens.tab,
    color: 'inherit',
    fontSize: '10px',
    lineHeight: '14px',
    textAlign: 'center'
  },
  // 提交图：自己一段，顶边框与两个文件分组分开，高度由底部拖拽把手调节。
  gitGraph: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    paddingBlock: '2px',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border
  },
  gitGraphHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    paddingInline: tokens.spacing1,
    // 标题行兼作高度拖拽把手：拖的时候别顺手选中文字。
    userSelect: 'none',
    cursor: 'row-resize'
  },
  gitGraphHeaderDragging: { backgroundColor: tokens.tab },
  gitGraphScroll: {
    overflowY: 'auto',
    overflowX: 'hidden',
    paddingInline: tokens.spacing1
  },
  gitGraphRow: { display: 'flex', flexDirection: 'column' },
  gitGraphRowMain: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    minWidth: 0,
    paddingInline: '2px',
    borderRadius: '4px',
    ':hover': { backgroundColor: tokens.tab }
  },
  // 连线图跟着行高走：SVG 的 stroke 用 currentColor，颜色在外层行上统一给。
  gitGraphSvg: { flexShrink: 0, color: tokens.muted },
  gitGraphButton: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '4px',
    flexGrow: 1,
    minWidth: 0,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '11px',
    textAlign: 'left',
    cursor: 'pointer'
  },
  gitGraphSubject: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  gitGraphMeta: { flexShrink: 0, color: tokens.muted, fontSize: '10px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
  gitGraphRefs: {
    flexShrink: 0,
    maxWidth: '72px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    paddingInline: '4px',
    borderRadius: '7px',
    backgroundColor: tokens.accentOverlay,
    color: tokens.accent,
    fontSize: '10px'
  },
  gitGraphCopy: {
    flexShrink: 0,
    padding: '1px 4px',
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    fontSize: '10px',
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.elevated },
    ':disabled': { opacity: 0.5, cursor: 'default' }
  },
  gitGraphFiles: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
    marginBottom: '2px'
  },
  // 展开区的说明文字：内边距与文件行一致，文字才和提交标题对齐。
  gitGraphHint: {
    margin: 0,
    paddingInline: '4px',
    paddingBlock: '2px',
    color: tokens.muted,
    fontSize: '11px'
  },
  gitGraphFile: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    width: '100%',
    padding: '2px 4px',
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '11px',
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.tab }
  },
  // 这里是「修改 / 新增」这样的词，不能复用只放一个字母的 gitFileLetter（13px 宽会竖排）。
  gitGraphFileKind: {
    flexShrink: 0,
    color: tokens.muted,
    fontSize: '10px',
    whiteSpace: 'nowrap'
  },
  // 提交图高度的拖拽把手：一条可见的细线，指针进来自动加粗，摸得到。
  // 用元素自身的上边框画线（而不是 ::after）：StyleX 里同权重的 ::after 与 :hover::after
  // 顺序不确定，hover 变色会时灵时不灵。
  gitGraphResize: {
    height: '8px',
    marginInline: tokens.spacing1,
    boxSizing: 'border-box',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border,
    backgroundColor: 'transparent',
    cursor: 'row-resize',
    touchAction: 'none',
    ':hover': { backgroundColor: tokens.tab }
  },
  gitGraphResizeActive: {
    borderTopColor: tokens.accent,
    backgroundColor: tokens.accentOverlay
  },
  // 悬停详情：可交互、可选中复制，因此用 React 渲染而不是 pointer-events:none 的浮层。
  gitGraphTip: {
    position: 'fixed',
    zIndex: 40,
    boxSizing: 'border-box',
    padding: '8px 10px',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    backgroundColor: tokens.elevated,
    color: tokens.text,
    fontSize: '11px',
    lineHeight: '16px',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.4)',
    userSelect: 'text',
    cursor: 'text'
  },
  gitGraphTipBody: { display: 'flex', flexDirection: 'column', gap: '4px' },
  gitGraphTipMerge: { color: tokens.accent, fontWeight: 600 },
  gitGraphTipMessage: { color: tokens.text, wordBreak: 'break-word' },
  gitGraphTipList: {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0, 1fr)',
    columnGap: '8px',
    rowGap: '2px',
    margin: 0,
    color: tokens.muted
  },
  // 提交 id 单独一行等宽显示：整段选中就是完整哈希，直接拿去 revert。
  gitGraphTipHash: {
    paddingTop: '4px',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border,
    color: tokens.text,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    wordBreak: 'break-all',
    userSelect: 'text'
  },
  // 行本身承载悬停底色：动作按钮浮在行内，若底色挂在 fileButton 上，
  // 鼠标移到按钮区域时底色会消失，露出一块空白。
  gitFileRow: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    paddingInline: tokens.spacing1,
    borderRadius: '4px',
    boxSizing: 'border-box'
  },
  gitFileRowHover: { backgroundColor: tokens.tab },
  // 行高按「可点区域」定：14px 文字 + 上下各 7px = 32px，接近 VS Code 的行高但更好点。
  // 之前 4px 内距只有 24px，密集列表里容易点错相邻文件。
  gitFileButton: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    flexGrow: 1,
    minWidth: 0,
    minHeight: '32px',
    boxSizing: 'border-box',
    padding: '7px 8px',
    borderWidth: 0,
    borderRadius: '4px',
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '14px',
    textAlign: 'left',
    cursor: 'pointer'
  },
  // 图标与文字用 center 对齐：SVG 没有基线，baseline 对齐会把图标顶到文字上方。
  gitFileIcon: { display: 'flex', alignItems: 'center', flexShrink: 0 },
  // 名字 + 目录的容器：minWidth:0 让它能被压缩，overflow:hidden 兜住超长名字。
  gitFileText: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden'
  },
  gitFileLetter: {
    width: '13px',
    flexShrink: 0,
    textAlign: 'center',
    color: tokens.muted,
    fontSize: '13px',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
  },
  // 文件名优先于目录：空间不足时先让目录消失，而不是把文件名压成「.opense…」。
  // flexShrink:0 + maxWidth:100% —— 只有名字本身超过整行宽度时，才在名字上省略。
  gitFileName: {
    flexShrink: 0,
    maxWidth: '100%',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  gitFileDir: {
    color: tokens.muted,
    fontSize: '12px',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    flexShrink: 1
  },
  // 悬停时目录整段让位给动作图标：被图标硬切一半的文字比直接隐藏更脏。
  gitFileDirHidden: { visibility: 'hidden' },
  // 悬停动作条：绝对定位浮在目录文字之上，不占行宽（否则窄侧栏里文件名会被压没）。
  // right 让开最右侧的状态字母；底色与行悬停底色一致，遮住下面的目录文字。
  gitFileActions: {
    position: 'absolute',
    top: '50%',
    right: '22px',
    transform: 'translateY(-50%)',
    display: 'flex',
    alignItems: 'center',
    gap: '2px',
    paddingInline: '4px',
    borderRadius: '4px',
    backgroundColor: tokens.tab
  },
  gitFileActionHidden: { visibility: 'hidden' },
  // 逐文件动作（打开改动 / 撤回 / 暂存）：24×24 盒子、15px 描边图标。
  // hover 底色用 elevated 而不是 tab —— 行的 hover 底色就是 tab，同色会看不出按钮边界。
  gitFileAction: {
    width: '24px',
    height: '24px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxSizing: 'border-box',
    borderWidth: 0,
    borderRadius: '4px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.elevated },
    ':disabled': { opacity: 0.35, cursor: 'default' }
  },
  gitHistory: {
    display: 'flex',
    flexDirection: 'column',
    gap: '1px',
    marginTop: tokens.spacing1,
    paddingTop: tokens.spacing1,
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border
  },
  gitHistoryRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    paddingInline: tokens.spacing2,
    paddingBlock: '5px',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.text,
    textAlign: 'left',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.tab }
  },
  gitHistorySubject: { fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  gitHistoryMeta: { color: tokens.muted, fontSize: '11px' },
  gitFooter: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing1,
    marginTop: 'auto',
    paddingInline: tokens.spacing2,
    paddingBlock: '6px',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border
  },
  gitToggle: { display: 'flex', alignItems: 'center', gap: '6px', color: tokens.muted, fontSize: '12px', cursor: 'pointer' },
  activityBadge: {
    position: 'absolute',
    top: '2px',
    right: '2px',
    minWidth: '14px',
    height: '14px',
    paddingInline: '3px',
    borderRadius: '7px',
    backgroundColor: tokens.accent,
    color: '#ffffff',
    fontSize: '10px',
    lineHeight: '14px',
    textAlign: 'center'
  },
  // 活动栏插件入口：内置图标是 24px SVG，首字母块略小以对齐视觉重量。
  activityMonogram: {
    width: '20px',
    height: '20px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: '5px',
    color: '#ffffff',
    fontSize: '11px',
    fontWeight: 600,
    lineHeight: 1
  },
  // 与市场占位块同一套颜色：同一插件在列表与活动栏看起来是一只。
  activityMonogramBlue: { backgroundColor: '#185fa5' },
  activityMonogramOrange: { backgroundColor: '#ba7517' },
  activityMonogramPurple: { backgroundColor: '#534ab7' },
  // 插件配置抽屉：与市场面板同样的内边距，内容超高时自己滚动。
  extensionConfigPanel: {
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacing2,
    padding: tokens.spacing2,
    overflowY: 'auto'
  },
  statusGit: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    marginInlineStart: 'auto',
    padding: '2px 6px',
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: 'inherit',
    fontSize: '12px',
    cursor: 'pointer',
    ':hover': { backgroundColor: 'rgba(255, 255, 255, 0.16)' }
  },
  diffPane: { display: 'flex', flexDirection: 'column', flexGrow: 1, minHeight: 0 },
  diffHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing2,
    paddingInline: tokens.spacing2,
    paddingBlock: '5px',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    backgroundColor: tokens.tab
  },
  diffTitle: { color: tokens.text, fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  diffSubtitle: { color: tokens.muted, fontSize: '11px', flexShrink: 0 },
  diffClose: {
    marginInlineStart: 'auto',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '2px',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text }
  },
  diffBody: { flexGrow: 1, minHeight: 0 },
  // 截断/二进制的说明条：只解释为什么内容不完整，不占正文空间。
  diffNotice: {
    margin: 0,
    paddingInline: tokens.spacing2,
    paddingBlock: '4px',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    backgroundColor: tokens.tab,
    color: tokens.muted,
    fontSize: '11px'
  },
  diffWorkspace: { display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, height: '100%' },
  diffSplitRoot: { display: 'grid', gridTemplateRows: 'minmax(0, 1fr)', flexGrow: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
  diffGroup: { display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, overflow: 'hidden' },
  // The editor group is the single flex child of .diffGroup; without flex-basis 0 it collapses to its header height.
  diffEditorGroup: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: tokens.background
  },
  diffGroupHeader: {
    display: 'flex',
    alignItems: 'center',
    minWidth: 0,
    minHeight: '34px',
    flexShrink: 0,
    gap: tokens.spacing1,
    paddingInline: tokens.spacing2,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    backgroundColor: tokens.panel
  },
  diffGroupTabs: { display: 'flex', flexGrow: 1, minWidth: 0, overflow: 'hidden' },
  diffGroupTab: {
    display: 'flex',
    alignItems: 'center',
    minWidth: 0,
    maxWidth: '100%',
    paddingInline: tokens.spacing1,
    paddingBlock: tokens.spacing1,
    borderWidth: 0,
    borderTopWidth: 2,
    borderTopStyle: 'solid',
    borderTopColor: tokens.accent,
    backgroundColor: tokens.background,
    color: tokens.text,
    fontSize: '12px',
    textAlign: 'left'
  },
  diffGroupTabLabel: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  diffModeLabel: { flexShrink: 0, color: tokens.muted, fontSize: '10px' },
  diffGroupClose: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    width: '22px',
    height: '22px',
    padding: 0,
    borderWidth: 0,
    borderRadius: '3px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.elevated },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  diffGroupContent: { position: 'relative', display: 'flex', flexDirection: 'column', flexGrow: 1, minWidth: 0, minHeight: 0, overflow: 'hidden' },
  // 编辑器与标尺并排的一行：标尺是独立的一列，不压在代码上。
  // 之前标尺是绝对定位盖在编辑器右缘的，会遮住最后几十像素的代码，点它还会把光标落到正文里。
  diffGroupBody: {
    display: 'flex',
    flexDirection: 'row',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden'
  },
  // 编辑器槽位：占满除标尺以外的宽度。minWidth: 0 必须给，否则长行会把标尺挤出可视区。
  diffPaneSlot: {
    display: 'flex',
    flexDirection: 'column',
    flexGrow: 1,
    flexBasis: 0,
    minWidth: 0,
    minHeight: 0
  },
  // 改动概览标尺：独立一列，占 40px（两条车道各 20px）。
  // 编辑器自己的滚动条因此落在这一列的左侧，标尺既不会被滚动条压住，也不会遮住代码。
  // paddingBottom 的 10 让开 Monaco 的水平滚动条：竖向轨道在有水平滚动条时会自己缩掉这 10px
  // （ScrollbarState 里减去 oppositeScrollbarSize），标尺跟着缩，块的高度比例才和正文对得上。
  diffOverview: {
    position: 'relative',
    flexShrink: 0,
    width: 40,
    display: 'flex',
    paddingBottom: 10,
    backgroundColor: tokens.background,
    borderLeftWidth: 1,
    borderLeftStyle: 'solid',
    borderLeftColor: tokens.border,
    zIndex: 6
  },
  diffOverviewLane: { position: 'relative', flexGrow: 1, flexBasis: 0, minWidth: 0 },
  // 块本身就是按钮。这里用「上下透明边框 + padding-box 裁剪」把点击热区和视觉色块分开：
  //   内容盒 = 真实改动高度（按比例算，常常只有一两像素）
  //   盒子总高 = 内容盒上下各多 8px，共 16px 的额外热区
  // 不这么做的话，2000 行的文件里「改了一行」的块高不到 0.5px，鼠标几乎点不中——
  // 用户反馈的「点了没反应」就是它。透明边框不参与绘制，视觉上仍是那条细块。
  // 只加左右边框会把色块挤窄 16px（border 会吃掉宽度），所以左右边框宽度必须为 0。
  // box-sizing 显式写 content-box：height 只表达视觉高度，热区由上下边框自己撑出来。
  diffOverviewMark: {
    position: 'absolute',
    left: 0,
    right: 0,
    minHeight: 3,
    padding: 0,
    borderTopWidth: 8,
    borderBottomWidth: 8,
    borderLeftWidth: 0,
    borderRightWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    boxSizing: 'content-box',
    backgroundClip: 'padding-box',
    cursor: 'pointer',
    pointerEvents: 'auto',
    opacity: 0.8,
    ':hover': { opacity: 1 }
  },
  diffOverviewRemoved: { backgroundColor: '#f85149' },
  diffOverviewAdded: { backgroundColor: '#3fb950' },
  diffStatusMessage: {
    position: 'absolute',
    inset: 0,
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    margin: 0,
    padding: tokens.spacing3,
    color: tokens.muted,
    backgroundColor: tokens.background,
    fontSize: '12px',
    lineHeight: 1.6,
    textAlign: 'center',
    overflowWrap: 'anywhere',
    pointerEvents: 'none'
  },
  diffDivider: {
    position: 'relative',
    display: 'block',
    backgroundColor: tokens.background,
    cursor: 'col-resize',
    touchAction: 'none',
    '::before': {
      content: '""',
      position: 'absolute',
      top: 0,
      bottom: 0,
      left: '50%',
      width: '1px',
      transform: 'translateX(-50%)',
      backgroundColor: tokens.border
    },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  }
});
