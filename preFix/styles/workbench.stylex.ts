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
  }
});
