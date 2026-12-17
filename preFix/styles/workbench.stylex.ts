import * as stylex from '@stylexjs/stylex';
import { tokens } from './tokens.stylex';

export const styles = stylex.create({
  root: {
    display: 'grid',
    // 工作区 + 状态栏两行；头部快捷工具栏已移除，不再保留空行。
    gridTemplateRows: 'minmax(0, 1fr) 24px',
    height: '100vh',
    minHeight: 0,
    // 未声明 color-scheme 时 UA 按浅色渲染原生控件与原生滚动条；声明后 UA 默认值整体转深色。
    colorScheme: 'dark',
    backgroundColor: tokens.background,
    color: tokens.text,
    fontFamily: 'system-ui, sans-serif'
  },
  // 亮色主题下原生控件与滚动条改用浅色渲染；深色主题沿用 root 里的 colorScheme: 'dark'。
  rootLight: { colorScheme: 'light' },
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
  // 替换动作是不可撤销的写盘：用实心 accent 与搜索选项开关区分开，
  // 让人一眼看出这是「执行」而不是「切换某种过滤条件」。
  searchReplaceAction: {
    backgroundColor: tokens.accent,
    color: tokens.background,
    borderColor: tokens.accent,
    fontWeight: 600,
    ':hover': { color: tokens.background }
  },
  searchToggleDisabled: {
    // 禁止交互时也压暗，避免用户以为还能点；鼠标改为禁止符号。
    opacity: 0.45,
    cursor: 'not-allowed',
    ':hover': { color: tokens.muted }
  },
  // 每个文件组的标题行：文件名占满剩余宽度，替换按钮贴在右端。
  searchGroupHeader: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing1,
    marginBottom: tokens.spacing1
  },
  // 组内的「替换此文件」只在展开替换行时出现，属于悬停级别的次级动作：
  // 用描边按钮而不是实心，避免一屏几十个文件时被一排实心按钮压过搜索结果。
  searchReplaceFileButton: {
    flexShrink: 0,
    boxSizing: 'border-box',
    height: '18px',
    paddingBlock: 0,
    paddingInline: tokens.spacing1,
    color: tokens.muted,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '3px',
    cursor: 'pointer',
    fontSize: '11px',
    lineHeight: '16px',
    ':hover': { color: tokens.text, borderColor: tokens.accent },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '1px' }
  },
  // 与 searchRow 同理：直接子项都要显式允许收缩到列宽。
  searchStatus: { minWidth: 0, margin: 0, color: tokens.muted, fontSize: '12px' },
  searchGroup: { minWidth: 0, marginTop: tokens.spacing1 },
  searchGroupTitle: {
    // 标题行已由 searchGroupHeader 承担间距，这里去掉自身 margin 避免双重留白。
    minWidth: 0,
    margin: 0,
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
  // 侧栏顶部的「资源管理器」标题栏：右侧「…」菜单控制各分区显隐。
  // 与编辑器页签行同为 36px，左右两栏的水平分界线对齐；吸顶后列表滚动仍可打开菜单。
  // 高度是下面 explorerHeader 的吸顶偏移，改这里必须同步改那一处 top。
  explorerTitle: {
    position: 'sticky',
    top: 0,
    zIndex: 2,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing1,
    boxSizing: 'border-box',
    height: '36px',
    paddingInline: tokens.spacing2,
    backgroundColor: tokens.panel,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    color: tokens.text
  },
  explorerTitleLabel: {
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.text,
    fontSize: '13px',
    fontWeight: 600
  },
  // 「…」视图菜单：右缘对齐按钮展开，勾选态表示该分区当前可见。
  explorerViewsMenu: {
    position: 'fixed',
    zIndex: 1000,
    minWidth: '176px',
    padding: '4px',
    backgroundColor: tokens.elevated,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '6px',
    boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)'
  },
  explorerViewsMenuItem: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing2,
    width: '100%',
    boxSizing: 'border-box',
    textAlign: 'left',
    paddingBlock: '6px',
    paddingInline: tokens.spacing2,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { backgroundColor: tokens.tab },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  // 勾选列固定宽度：未勾选的分区也留出同样缩进，菜单文字始终对齐在同一条线上。
  explorerViewsMenuCheck: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '14px',
    height: '14px',
    flexShrink: 0,
    color: tokens.accent
  },
  explorerViewsMenuLabel: { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  // 资源管理器「文件」分区的标题栏：标题即折叠开关，动作图标仅在展开态出现。
  // 侧栏是滚动容器，标题栏吸顶后列表滚动时仍可随时折叠分区或触发新建/刷新；
  // 必须带不透明底色，否则滚动上去的文件行会从标题文字下方透出来。
  // top 等于 explorerTitle 的高度，让两行吸顶时紧贴、不露出滚动内容。
  explorerHeader: {
    position: 'sticky',
    top: '36px',
    zIndex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacing1,
    paddingInline: tokens.spacing2,
    paddingBlock: '4px',
    backgroundColor: tokens.panel,
    color: tokens.text
  },
  explorerToggle: {
    display: 'flex',
    alignItems: 'center',
    gap: '4px',
    flexGrow: 1,
    minWidth: 0,
    paddingInline: '2px',
    paddingBlock: '4px',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.text,
    fontSize: '12px',
    letterSpacing: '0.04em',
    textTransform: 'uppercase',
    textAlign: 'left',
    cursor: 'pointer'
  },
  explorerChevron: {
    width: '10px',
    flexShrink: 0,
    color: tokens.muted,
    fontSize: '9px',
    lineHeight: 1,
    transitionProperty: 'transform',
    transitionDuration: '120ms'
  },
  explorerChevronCollapsed: { transform: 'rotate(-90deg)' },
  explorerActions: { display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 },
  explorerAction: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '22px',
    height: '22px',
    boxSizing: 'border-box',
    padding: 0,
    borderWidth: 0,
    borderRadius: '4px',
    backgroundColor: 'transparent',
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.tab }
  },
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
  // 资源管理器需要占满侧栏高度：内容较短时把底部工具条推到贴底，较长时由 sidebar 滚动。
  explorerPane: {
    display: 'flex',
    flexDirection: 'column',
    minHeight: '100%'
  },
  main: {
    minWidth: 0,
    minHeight: 0,
    display: 'grid',
    // 标签栏已经下放到每个编辑组内部，主区域不再需要独立的 36px 标签轨；
    // 内容区（EditorGroups / DiffWorkspace）独占 1fr，终端面板作为第二个子项落入隐式 auto 行。
    gridTemplateRows: 'minmax(0, 1fr)',
    backgroundColor: tokens.background
  },
  // 双栏 diff 没有公共 Tabs 行：首轨给工作区，第二轨仅容纳可选的底部面板。
  mainDiffWorkspace: { gridTemplateRows: 'minmax(0, 1fr) auto' },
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
  // 拆分按钮贴在标签栏右侧；不参与标签滚动内容，避免标签多时被挤掉。
  tabSplitButton: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginInlineStart: 'auto',
    paddingBlock: tokens.spacing2,
    paddingInline: tokens.spacing3,
    borderWidth: 0,
    backgroundColor: tokens.panel,
    color: tokens.muted,
    cursor: 'pointer',
    ':hover': { color: tokens.text, backgroundColor: tokens.elevated },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  // 多个编辑组横向排列；组间分隔条由 ResizableSplit 插入。
  editorSplitRoot: {
    display: 'flex',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden'
  },
  editorSplitPane: {
    display: 'flex',
    flexDirection: 'column',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden'
  },
  editorSplitDivider: {
    position: 'relative',
    flexShrink: 0,
    width: '6px',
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
  },
  editorGroup: {
    display: 'grid',
    // 与旧版主区域一致：标签栏固定 36px，剩余高度全部交给组内内容（编辑器/设置页/差异/空态）。
    // 用 grid 而不是 flex 列，内容子项默认 stretch，Monaco 宿主元素才能拿到确定的像素高度。
    gridTemplateRows: '36px minmax(0, 1fr)',
    flexGrow: 1,
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: tokens.background
  },
  // 多组时用 1px 内描边提示焦点归属；outline 不参与布局，不会引起抖动。
  // 单组不挂这个样式：主区域只有一个组时描边只会在左右两侧留下两条多余的蓝线。
  editorGroupActive: {
    outlineWidth: 1,
    outlineStyle: 'solid',
    outlineColor: tokens.accent,
    outlineOffset: -1
  },
  editorGroupEmpty: {
    flexGrow: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    color: tokens.muted,
    fontSize: '12px'
  },
  tree: { listStyle: 'none', padding: tokens.spacing2, margin: 0 },
  // 被剪切的条目降低不透明度，作为「已剪切」的可见反馈。
  treeRowCut: { opacity: 0.5 },
  // 当前定位到的条目：后续「新建」等动作以它为基准，高亮让基准可见。
  treeRowSelected: { backgroundColor: tokens.accentOverlay },
  // 行内新建输入行：上下留白与树行一致，缩进由内联 paddingLeft 叠加。
  treeDraftRow: { paddingBlock: '2px', paddingInlineEnd: tokens.spacing2 },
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
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.focusRing, outlineOffset: '1px' }
  },
  // 名称校验提示：错误文案贴在输入框下方，颜色沿用设置页错误提示的红色。
  nameValidation: {
    margin: '6px 0 0',
    color: '#f48771',
    fontSize: '12px',
    lineHeight: 1.5,
    overflowWrap: 'anywhere'
  },
  // 行内新建输入框 + 错误提示竖向排列；错误文案比对话框更小，避免撑高树行。
  inlineNameField: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
    minWidth: 0
  },
  inlineNameError: {
    margin: 0,
    color: '#f48771',
    fontSize: '11px',
    lineHeight: 1.4,
    overflowWrap: 'anywhere'
  },
  treeButton: {
    // flex 而非 block：一行现在是「箭头 + 图标 + 文件名」三段，
    // block 布局下图标无法垂直居中，也会把省略号挤到图标上。
    display: 'flex',
    alignItems: 'center',
    gap: '5px',
    width: '100%',
    textAlign: 'left',
    // 侧边栏已禁止横向滚动，长文件名必须自己以省略号收尾，否则会被直接切掉。
    overflow: 'hidden',
    whiteSpace: 'nowrap',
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
  // 箭头固定宽度：让每一层的文件名左边界对齐，展开/收起时文字不会左右跳动。
  treeArrow: {
    display: 'inline-block',
    width: '10px',
    flexShrink: 0,
    color: tokens.muted,
    fontSize: '10px',
    lineHeight: '16px',
    textAlign: 'center'
  },
  // 文件名独立一段，省略号只作用在这里，不会把图标一起吃掉。
  treeLabel: {
    overflow: 'hidden',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    minWidth: 0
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
  // 二进制文件占位：不挂载 Monaco，居中给出「不可预览」说明。
  binaryPlaceholder: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 0,
    minWidth: 0,
    padding: tokens.spacing3,
    color: tokens.muted,
    backgroundColor: tokens.background,
    fontSize: '13px',
    lineHeight: 1.6,
    textAlign: 'center'
  },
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
  // 弹窗说明文字：比正文小一号、用弱色，作为标题的补充而不是正文。
  dialogDescription: {
    marginBlock: 0,
    marginBottom: tokens.spacing3,
    color: tokens.muted,
    fontSize: '12px',
    lineHeight: 1.6
  },
  dialogActions: { display: 'flex', justifyContent: 'flex-end', gap: tokens.spacing2, marginTop: tokens.spacing3 },
  // 确认框正文：max-width 让长消息按行折开，而不是把弹窗撑宽。
  dialogMessage: { margin: 0, fontSize: '13px', lineHeight: 1.65, overflowWrap: 'anywhere' },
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
  // 设置页签：占据主区域第二行，左侧分类导航（独立面板）+ 右侧可滚动的设置内容。
  settingsPage: {
    display: 'grid',
    gridTemplateColumns: '220px minmax(0, 1fr)',
    minWidth: 0,
    minHeight: 0,
    overflow: 'hidden',
    backgroundColor: tokens.background
  },
  settingsNav: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
    paddingBlock: '20px',
    paddingInline: '12px',
    backgroundColor: tokens.panel,
    borderRightWidth: 1,
    borderRightStyle: 'solid',
    borderRightColor: tokens.border,
    overflowY: 'auto'
  },
  settingsNavTitle: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    margin: 0,
    marginBottom: '10px',
    paddingInline: '8px',
    fontSize: '13px',
    fontWeight: 600,
    color: tokens.text
  },
  // 左侧搜索框：只过滤当前设置项，做成嵌入导航栏的普通输入框（不是全局搜索入口）。
  settingsSearch: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    marginBottom: '10px',
    paddingBlock: '5px',
    paddingInline: '8px',
    color: tokens.muted,
    backgroundColor: tokens.background,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '6px'
  },
  settingsSearchInput: {
    flexGrow: 1,
    minWidth: 0,
    padding: 0,
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    fontSize: '12px',
    outline: 'none',
    '::placeholder': { color: tokens.muted }
  },
  settingsNavItem: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    textAlign: 'left',
    paddingBlock: '7px',
    paddingInline: '10px',
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderRadius: '5px',
    cursor: 'pointer',
    fontSize: '12.5px',
    // 图标与文字各自带一个过渡：悬停时整行底色 + 图标提亮，反馈不止一行背景色。
    transitionProperty: 'background-color, color, opacity',
    transitionDuration: '110ms',
    ':hover': { backgroundColor: tokens.tab },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  // 激活态：底色 + 左侧 2px 竖条。竖条是「当前在哪」的强信号，
  // 只用底色的话，和 hover 态几乎分不出来。
  settingsNavItemActive: {
    backgroundColor: tokens.tab,
    color: tokens.accent,
    boxShadow: `inset 2px 0 0 0 ${tokens.accent}`
  },
  settingsContent: {
    minWidth: 0,
    minHeight: 0,
    overflowY: 'auto',
    // 左右不等边：窗口很宽时内容列左对齐（见 settingsContentInner），
    // 左侧留 28px 与导航栏贴得近一点，右侧留 40px 让卡片不顶到滚动条。
    paddingBlock: '24px',
    paddingInlineStart: '28px',
    paddingInlineEnd: '40px'
  },
  // 内容列限宽但不居中：靠左对齐到导航栏，窗口再宽也只是右侧留白变多。
  // 之前用 marginInline:auto 居中，宽窗口下左侧空出近 300px，视线要从导航栏横跨半个屏幕才能落到标题上。
  settingsContentInner: {
    display: 'flex',
    flexDirection: 'column',
    gap: '22px',
    width: '100%',
    // 760px：设置行的「标题 + 一行说明」在这个宽度下不会被压成两行；
    // 再宽则控件离文字太远，扫读时视线要在两端来回跳。
    maxWidth: '760px'
  },
  // 表格类设置页（模型）需要更宽的列：600px 下五列会把模型名挤成「DeepS…」并裁掉右侧两列。
  settingsContentInnerWide: { maxWidth: '900px' },
  // 页面头部：标题 + 描述。描述让「这一页在管什么」不必靠猜，
  // 也是把内容列左对齐后填充左侧视觉重量的关键——只有一行标题会显得上方空。
  settingsHero: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: tokens.spacing3 },
  settingsHeroText: { minWidth: 0 },
  settingsHeroDesc: {
    margin: 0,
    marginTop: '7px',
    color: tokens.muted,
    fontSize: '12.5px',
    lineHeight: 1.65
  },
  settingsPageTitle: { margin: 0, fontSize: '20px', fontWeight: 600, color: tokens.text },
  settingsGroup: { display: 'flex', flexDirection: 'column', gap: '9px' },
  // 分组标题行：标题 + 一条延伸到右侧的细线。
  // 只有 13px 的小标题时，两组设置卡片之间的分界要靠留白去猜；加上线之后
  // 「这是新的一组」是显式的，扫读时不必逐字看标题。
  settingsGroupTitleRow: { display: 'flex', alignItems: 'center', gap: '10px' },
  settingsGroupTitle: {
    margin: 0,
    flexShrink: 0,
    color: tokens.text,
    fontSize: '12.5px',
    fontWeight: 600,
    letterSpacing: '0.01em'
  },
  settingsGroupRule: {
    flexGrow: 1,
    height: '1px',
    backgroundColor: tokens.border
  },
  // 卡片只画上/右/左边框：每行自带的底部分隔线同时充当卡片底边，避免最后一行出现双线。
  settingsGroupBody: {
    display: 'flex',
    flexDirection: 'column',
    backgroundColor: tokens.panel,
    borderTopWidth: 1,
    borderRightWidth: 1,
    borderLeftWidth: 1,
    borderTopStyle: 'solid',
    borderRightStyle: 'solid',
    borderLeftStyle: 'solid',
    borderTopColor: tokens.border,
    borderRightColor: tokens.border,
    borderLeftColor: tokens.border,
    borderTopLeftRadius: '8px',
    borderTopRightRadius: '8px',
    borderBottomLeftRadius: '8px',
    borderBottomRightRadius: '8px',
    overflow: 'hidden'
  },
  // 设置行：上下留白 13px，比之前的 12px 略松。行内有标题 + 说明两行文字，
  // 底部分隔线紧贴文字会让两行读起来像一整块，加一点呼吸才好逐行分开看。
  settingsField: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '20px',
    paddingBlock: '13px',
    paddingInline: '16px',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border
  },
  settingsFieldText: { display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 },
  settingsFieldTitle: { fontSize: '13px', color: tokens.text },
  settingsFieldHint: { color: tokens.muted, fontSize: '11.5px', lineHeight: 1.5 },
  // 控件列固定宽度、内容靠右对齐：下拉开框会按最长选项撑宽自己，
  // 不固定的话同一列里的 select 与 toggle 右边缘会各偏一点。
  // 宽度取 116px：容纳「简体中文」这类最长选项后仍有余量，也短于行内文字的可用宽度。
  settingsControlCell: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
    width: '116px'
  },
  // 开关单独占满控件列并居中：36px 的开关贴右边缘时，会与下拉开框右侧的
  // 下拉箭头留白形成 17px 的错觉性错位（截图里很明显）。
  // 居中对齐后，开关的视觉重心与下拉框的文字区中心一致，不再需要像素级对齐。
  settingsControlCellCentered: { justifyContent: 'center' },
  settingsControl: {
    width: '100%',
    // 必须显式声明：项目没有全局 box-sizing 重置，
    // 默认 content-box 下 width:100% 会与 padding/border 相加，把下拉开框顶出卡片右边缘。
    boxSizing: 'border-box',
    paddingBlock: '4px',
    paddingInline: '8px',
    color: tokens.text,
    backgroundColor: tokens.tab,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '5px',
    fontSize: '12px',
    accentColor: tokens.accent,
    // 不保留 UA 的聚焦环：它在深色下是橙黄色，与面板配色冲突。
    outline: 'none',
    ':hover': { borderColor: tokens.muted },
    ':focus-visible': { borderColor: tokens.accent }
  },
  settingsEmpty: { margin: 0, fontSize: '12px', color: tokens.muted },
  // 导航分组标题：分类多起来之后需要视觉分层，否则一列并排的按钮读不出主次。
  settingsNavGroup: { display: 'flex', flexDirection: 'column', gap: '2px' },
  settingsNavGroupLabel: {
    margin: 0,
    paddingInline: '10px',
    paddingBlock: '10px 4px',
    color: tokens.muted,
    fontSize: '11px',
    fontWeight: 600,
    letterSpacing: '0.06em'
  },
  settingsHeaderActions: { display: 'flex', alignItems: 'center', gap: tokens.spacing2, flexShrink: 0 },
  // 概览条：三个等宽单元格，用竖线分隔而不是三张卡片——少一层边框，和下面的表格同族。
  settingsStatStrip: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
    backgroundColor: tokens.panel,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '8px',
    overflow: 'hidden'
  },
  settingsStat: {
    display: 'flex',
    flexDirection: 'column',
    gap: '3px',
    paddingBlock: '12px',
    paddingInline: '16px',
    minWidth: 0,
    ':not(:first-child)': { borderLeftWidth: 1, borderLeftStyle: 'solid', borderLeftColor: tokens.border }
  },
  settingsStatLabel: { color: tokens.muted, fontSize: '11px' },
  settingsStatValue: { color: tokens.text, fontSize: '19px', fontWeight: 600, lineHeight: 1.2 },
  settingsStatInline: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, minHeight: '23px' },
  settingsStatName: {
    color: tokens.text,
    fontSize: '13px',
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  // 分组头（内置 / 自定义的分界）。不能写 width:100%：项目没有全局 box-sizing:border-box，
  // 100% 会与 paddingInline 相加把内容顶出卡片右边界（右侧补充说明被裁掉一半）。
  // div 默认就是块级铺满，无需显式宽度。
  settingsGroupHead: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    paddingBlock: '9px',
    paddingInline: '16px',
    color: tokens.text,
    backgroundColor: tokens.background,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    fontSize: '12px',
    fontWeight: 600
  },
  settingsGroupCount: {
    flexShrink: 0,
    color: tokens.muted,
    fontSize: '11px',
    fontWeight: 400,
    fontVariantNumeric: 'tabular-nums'
  },
  // 右对齐的补充说明：flex 子项默认 min-width:auto 会让它顶出卡片右边界（文字被裁掉），
  // 显式允许收缩并在真放不下时省略，宁可少几个字也不要溢出。
  settingsGroupMeta: {
    marginLeft: 'auto',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    color: tokens.muted,
    fontSize: '11px',
    fontWeight: 400
  },
  // 模型表格：表头用弱底色 + 小号字，与正文行拉开层级。
  settingsTableHead: {
    display: 'grid',
    alignItems: 'center',
    paddingBlock: '8px',
    paddingInline: '16px',
    color: tokens.muted,
    backgroundColor: tokens.background,
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    fontSize: '11px',
    fontWeight: 600
  },
  // 行高比通用设置行更矮：表格是扫描型内容，太高会牺牲一屏可见条目。
  settingsTableRow: {
    display: 'grid',
    alignItems: 'center',
    gap: '12px',
    paddingBlock: '8px',
    paddingInline: '16px',
    borderBottomWidth: 1,
    borderBottomStyle: 'solid',
    borderBottomColor: tokens.border,
    ':hover': { backgroundColor: tokens.elevated }
  },
  settingsTableRowLast: { borderBottomWidth: 0 },
  settingsCellModel: { display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 },
  settingsModelName: {
    color: tokens.text,
    fontSize: '12.5px',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap'
  },
  // 默认标记：小胶囊。用 accent 描边 + 透明底，比实心色块安静，不抢模型名。
  settingsDefaultPill: {
    display: 'inline-flex',
    alignItems: 'center',
    flexShrink: 0,
    paddingInline: '6px',
    paddingBlock: '1px',
    color: tokens.accent,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.accentOverlay,
    borderRadius: '999px',
    fontSize: '10px',
    lineHeight: 1.5
  },
  settingsChips: { display: 'flex', gap: '4px', overflow: 'hidden', flexWrap: 'nowrap' },
  settingsChip: {
    flexShrink: 0,
    paddingInline: '5px',
    paddingBlock: '1px',
    color: tokens.muted,
    backgroundColor: tokens.tab,
    borderRadius: '3px',
    fontSize: '10.5px',
    lineHeight: 1.5,
    whiteSpace: 'nowrap'
  },
  settingsContextText: { color: tokens.muted, fontSize: '11.5px', fontVariantNumeric: 'tabular-nums' },
  settingsVendorText: { color: tokens.muted, fontSize: '11.5px', whiteSpace: 'nowrap' },
  settingsRowActions: { position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '2px' },
  // 行内图标按钮：只在悬停/聚焦时显出底色，静止时与表格融为一体。
  settingsIconButton: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    padding: 0,
    color: tokens.muted,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: '4px',
    cursor: 'pointer',
    ':hover': { backgroundColor: tokens.border, color: tokens.text },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '-2px' }
  },
  settingsIconButtonStarred: { color: tokens.accent },
  // 空态：虚线框 + 居中文案，表达「这一组暂时是空的，但可以往里加」。
  settingsEmptyBlock: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '8px',
    paddingBlock: '24px',
    paddingInline: '16px',
    color: tokens.muted,
    fontSize: '12px',
    lineHeight: 1.6,
    textAlign: 'center'
  },
  settingsEmptyTitle: { color: tokens.text, fontSize: '12.5px', fontWeight: 600 },
  // 主按钮：强调色实心，一屏只有一处（添加模型），不复用到次要动作上。
  settingsPrimaryButton: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    flexShrink: 0,
    paddingBlock: '6px',
    paddingInline: '10px',
    color: '#ffffff',
    backgroundColor: tokens.accent,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.accent,
    borderRadius: '5px',
    cursor: 'pointer',
    fontSize: '12px',
    fontWeight: 500,
    ':hover': { filter: 'brightness(1.08)' },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '2px' }
  },
  // 添加模型对话框内的字段：标签 + 控件 + 提示，三段式垂直排布。
  settingsField2: { display: 'flex', flexDirection: 'column', gap: '6px' },
  settingsFieldLabel: { color: tokens.text, fontSize: '12px', fontWeight: 500 },
  settingsFieldHintText: { margin: 0, color: tokens.muted, fontSize: '11px', lineHeight: 1.55 },
  settingsInput: {
    width: '100%',
    // 同 settingsControl：没有全局 box-sizing 重置，不写会把输入框顶出容器。
    boxSizing: 'border-box',
    paddingBlock: '6px',
    paddingInline: '8px',
    color: tokens.text,
    backgroundColor: tokens.background,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '5px',
    fontSize: '12.5px',
    outline: 'none',
    ':hover': { borderColor: tokens.muted },
    ':focus': { borderColor: tokens.accent }
  },
  settingsInputWrap: { position: 'relative', display: 'flex', alignItems: 'center' },
  settingsInputWithButton: { paddingRight: '32px' },
  settingsInputButton: {
    position: 'absolute',
    right: '3px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    width: '24px',
    height: '24px',
    padding: 0,
    color: tokens.muted,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: '3px',
    cursor: 'pointer',
    ':hover': { color: tokens.text }
  },
  settingsErrorText: { margin: 0, color: '#f48771', fontSize: '11.5px', lineHeight: 1.5 },
  // 服务商选择：2×2 网格的方块按钮，选中时描边 + 淡底。
  settingsProviderGrid: { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' },
  settingsProviderButton: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '5px',
    paddingBlock: '9px',
    paddingInline: '4px',
    color: tokens.muted,
    backgroundColor: tokens.background,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '11px',
    ':hover': { color: tokens.text, borderColor: tokens.muted },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '1px' }
  },
  settingsProviderButtonActive: { color: tokens.text, borderColor: tokens.accent, backgroundColor: tokens.accentOverlay },
  // 能力多选：胶囊开关式按钮，选中用 accent 描边。
  settingsCapabilityRow: { display: 'flex', gap: '5px', flexWrap: 'wrap' },
  settingsCapabilityButton: {
    paddingBlock: '3px',
    paddingInline: '9px',
    color: tokens.muted,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '999px',
    cursor: 'pointer',
    fontSize: '11.5px',
    ':hover': { color: tokens.text },
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '1px' }
  },
  settingsCapabilityButtonActive: { color: tokens.text, borderColor: tokens.accent, backgroundColor: tokens.accentOverlay },
  // 对话框正文：字段之间固定 14px，比 dialogContent 的默认流式排列更紧凑一致。
  settingsDialogBody: { display: 'flex', flexDirection: 'column', gap: '14px' },
  // 表格列宽：模型名自适应，其余四列固定，保证不同宽度窗口下表头与内容不漂移。
  // 能力列按「三个中文标签」的最宽情况留 132px，再宽也只是把空白留在中间。
  settingsTableColumns: { gridTemplateColumns: 'minmax(160px, 1fr) 132px 64px 96px 62px', columnGap: '10px' },
  settingsTableActionHead: { textAlign: 'right' },
  // 行内「删除」确认菜单：绝对定位在按钮下方，属于 table 行内的临时浮层。
  settingsRowMenu: {
    position: 'absolute',
    top: 'calc(100% + 4px)',
    right: 0,
    zIndex: 20,
    minWidth: '128px',
    padding: '4px',
    backgroundColor: tokens.elevated,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: tokens.border,
    borderRadius: '4px',
    boxShadow: '0 8px 20px rgba(0, 0, 0, 0.4)'
  },
  settingsRowMenuItem: {
    display: 'block',
    width: '100%',
    paddingBlock: '5px',
    paddingInline: '8px',
    color: tokens.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: '3px',
    cursor: 'pointer',
    fontSize: '12px',
    textAlign: 'left',
    ':hover': { backgroundColor: tokens.tab }
  },
  // 胶囊开关：轨道 + 白色滑块；开启时轨道用强调色、滑块右移。尺寸固定，避免不同主题下抖动。
  toggle: {
    position: 'relative',
    flexShrink: 0,
    width: '36px',
    height: '20px',
    padding: 0,
    backgroundColor: tokens.border,
    borderWidth: 0,
    borderStyle: 'solid',
    borderColor: 'transparent',
    borderRadius: '10px',
    cursor: 'pointer',
    transitionProperty: 'background-color',
    transitionDuration: '150ms',
    ':focus-visible': { outlineWidth: '2px', outlineStyle: 'solid', outlineColor: tokens.accent, outlineOffset: '2px' }
  },
  toggleOn: { backgroundColor: tokens.accent },
  toggleThumb: {
    position: 'absolute',
    top: '2px',
    left: '2px',
    width: '16px',
    height: '16px',
    borderRadius: '8px',
    backgroundColor: '#ffffff',
    transitionProperty: 'transform',
    transitionDuration: '150ms'
  },
  toggleThumbOn: { transform: 'translateX(16px)' },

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
  // 侧栏通用文字链接：源代码管理里的行内入口与侧栏底部的终端入口共用。
  sidebarLinkButton: {
    alignSelf: 'flex-start',
    padding: '2px 6px',
    borderWidth: 0,
    backgroundColor: 'transparent',
    color: tokens.accent,
    cursor: 'pointer',
    fontSize: '12px',
    ':hover': { textDecoration: 'underline' }
  },
  // 底部工具条里的终端入口靠右，与左侧附加选项拉开距离。
  sidebarTerminalLink: { marginInlineStart: 'auto' },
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
  // 侧栏底部工具条：吸底显示，长列表滚动时终端入口仍然随手可达。
  sidebarFooter: {
    position: 'sticky',
    bottom: 0,
    zIndex: 1,
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacing1,
    marginTop: 'auto',
    paddingInline: tokens.spacing2,
    paddingBlock: '6px',
    borderTopWidth: 1,
    borderTopStyle: 'solid',
    borderTopColor: tokens.border,
    backgroundColor: tokens.panel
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
