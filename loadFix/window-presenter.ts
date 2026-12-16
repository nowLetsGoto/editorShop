import { app, type BrowserWindow } from 'electron';

/**
 * 把窗口送到用户眼前。单一职责：只做「显示 + 置前」，不碰任何业务状态。
 *
 * 为什么单独存在：系统事件（Dock 拖放、Finder「打开方式」、再次激活应用）到达时，
 * 应用可能正被 Cmd+H 隐藏、已最小化、或被别的窗口压住。文件其实已经打开，
 * 但界面没跟上来，用户会以为「什么都没发生」，只能再去点一次 Dock 图标。
 * 把「怎么把窗口抬起来」集中在这里，调用方一句 presentWindow 就够，不必各自重复这串状态判断。
 */
export function presentWindow(window: BrowserWindow): void {
  // 应用级隐藏（Cmd+H）时窗口自身仍是「可见」状态，只有 app.show() 能解除，所以必须先做。
  if (process.platform === 'darwin') app.show();
  // 最小化时 show() 不会还原，必须显式 restore。
  if (window.isMinimized()) window.restore();
  // 已显示的窗口调用 show() 是空操作，因此不必先判断 isVisible。
  window.show();
  window.focus();
  // macOS 的「活跃应用」独立于窗口焦点：只 focus 窗口而不激活应用，界面仍会躲在别的应用后面。
  // steal 表示即使别的应用正处于活跃状态也要抢过来——这正是「用户刚把文件拖给我」的语义要求。
  if (process.platform === 'darwin') app.focus({ steal: true });
}
