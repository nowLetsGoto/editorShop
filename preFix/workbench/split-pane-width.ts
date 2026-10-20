// 侧边栏宽度的钳制规则，独立成纯函数以便测试；SplitPane 只负责渲染与指针处理。
export function clampWidth(width: number, min: number, max: number): number {
  return Math.min(Math.max(width, min), max);
}
