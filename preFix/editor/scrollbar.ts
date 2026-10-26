import type * as monacoTypes from 'monaco-editor/esm/vs/editor/editor.api.js';

// Monaco 的滚动条是它自己用 DOM 画的（.monaco-scrollable-element > .scrollbar），
// 不是浏览器原生滚动条，所以 global.css 里的 ::-webkit-scrollbar 规则对它完全无效，
// 只能走编辑器选项。
//
// 这里的数值刻意与 global.css 的原生滚动条逐项对齐：
//   轨道 10px、可见滑块 6px（原生那条用 2px 透明边框 + padding-box 裁剪出来的效果）、
//   常态 #424242、悬停 #565656。
// Monaco 默认是 verticalScrollbarSize = verticalSliderSize = 14，滑块占满整个轨道，
// 在 10px 的侧栏滚动条旁边会显得粗一倍——这正是要修的地方。
//
// 只改尺寸、不改配色：vs-dark 的 scrollbarSlider.background 是 #79797966（40% 不透明度），
// 叠在 #1e1e1e 上合成出来正好是 #424242，与左侧完全一致，没必要再定义主题色。
//
// 注意：差异视图的改动概览标尺（styles.diffOverview）现在是编辑器右侧的独立一列，
// 不再用 right 偏移去让滚动条，所以两边没有硬耦合；只有它的 paddingBottom: 10
// 仍然跟着下面的 horizontalScrollbarSize 走（让开水平滚动条，轨道高度才对得上）。
export const MONACO_SCROLLBAR: monacoTypes.editor.IEditorScrollbarOptions = {
  verticalScrollbarSize: 10,
  horizontalScrollbarSize: 10,
  verticalSliderSize: 6,
  horizontalSliderSize: 6,
  // 关掉滚动时轨道顶部那条内阴影：左侧原生滚动条没有，留着会在编辑器里多一道黑边。
  useShadows: false
};
