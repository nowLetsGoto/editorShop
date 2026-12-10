import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
import type { DebugSessionState } from './debug-model';

// 调试工具栏：只在有会话时出现，运行中与暂停时启用的按钮互斥。
// 状态文字与按钮都从 state 推导，组件自身不持有任何状态。
export function DebugToolbar({ state, onResume, onStepOver, onStepIn, onStepOut, onPause, onStop }: {
  state: DebugSessionState;
  onResume: () => void;
  onStepOver: () => void;
  onStepIn: () => void;
  onStepOut: () => void;
  onPause: () => void;
  onStop: () => void;
}): JSX.Element | null {
  const session = state.session;
  if (!session) return null;

  const paused = state.status === 'stopped';
  const running = state.status === 'running';
  const statusText = paused
    ? `已暂停（${state.reason ?? '未知原因'}）`
    : running ? '运行中' : '已停止';

  return (
    <div role="toolbar" aria-label="调试控制" {...stylex.props(styles.debugToolbar)}>
      <span {...stylex.props(styles.debugToolbarStatus)}>{`调试：${session.name} · ${statusText}`}</span>
      <div {...stylex.props(styles.debugToolbarActions)}>
        {/* 面板可以被用户关掉：这里留一个固定的重开入口，落到「调试」页。 */}
        <button
          type="button"
          title="显示调试面板"
          {...stylex.props(styles.button, styles.debugToolbarButton)}
          onClick={() => window.dispatchEvent(new Event('debug.showPanel'))}
        >
          面板
        </button>
        <button type="button" {...stylex.props(styles.button, styles.debugToolbarButton)} disabled={!paused} onClick={onResume}>
          继续
        </button>
        <button type="button" {...stylex.props(styles.button, styles.debugToolbarButton)} disabled={!paused} onClick={onStepOver}>
          单步跳过
        </button>
        <button type="button" {...stylex.props(styles.button, styles.debugToolbarButton)} disabled={!paused} onClick={onStepIn}>
          单步进入
        </button>
        <button type="button" {...stylex.props(styles.button, styles.debugToolbarButton)} disabled={!paused} onClick={onStepOut}>
          单步跳出
        </button>
        <button type="button" {...stylex.props(styles.button, styles.debugToolbarButton)} disabled={!running} onClick={onPause}>
          暂停
        </button>
        <button
          type="button"
          {...stylex.props(styles.button, styles.debugToolbarButton)}
          disabled={!paused && !running}
          onClick={onStop}
        >
          停止
        </button>
      </div>
    </div>
  );
}
