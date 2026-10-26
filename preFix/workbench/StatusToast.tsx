import { useEffect, useRef } from 'react';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

export interface ToastMessage {
  id: number;
  text: string;
}

/**
 * 非阻塞提示：不抢焦点、不挡操作，几秒后自行消失。
 * 只用于「告知」，需要用户决策的内容仍走对话框。
 */
export function StatusToast({ toast, onDismiss, timeoutMs = 6000 }: {
  toast?: ToastMessage;
  onDismiss: () => void;
  timeoutMs?: number;
}): JSX.Element | null {
  // 上层每次渲染都会给新的回调，计时只认消息本身，否则会被不断重置。
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => dismissRef.current(), timeoutMs);
    return () => clearTimeout(timer);
  }, [toast?.id, timeoutMs]);

  if (!toast) return null;
  return (
    <div role="status" aria-live="polite" {...stylex.props(styles.toast)}>
      <span {...stylex.props(styles.toastText)}>{toast.text}</span>
      <button
        type="button"
        aria-label="关闭提示"
        {...stylex.props(styles.toastClose)}
        onClick={() => dismissRef.current()}
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
