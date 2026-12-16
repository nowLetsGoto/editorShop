import { useCallback, useEffect, useRef, useState } from 'react';
import type { GitStatus } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { useT } from '../i18n/I18nProvider';

export interface GitState {
  status?: GitStatus;
  error?: string;
  loading: boolean;
  refresh: () => void;
}

// 状态有四条来路：根目录变化、窗口重新获得焦点、手动刷新、保存/暂存/提交之后。
// 再加一条**主进程推送**——终端里跑的 git commit/push 不经过本应用，
// 而终端就在同一个窗口里，focus 事件从来不会触发，只靠上面四条会一直停在旧状态。
// 仍然不做渲染层轮询：空闲时不产生任何子进程；监视器的开关由主进程按订阅管理。
export function useGit(root: { uri: string; grantId: string } | undefined): GitState {
  const t = useT();
  const [status, setStatus] = useState<GitStatus>();
  const [error, setError] = useState<string>();
  const [loading, setLoading] = useState(false);
  const requestId = useRef(0);

  const refresh = useCallback((): void => {
    if (!root) {
      setStatus(undefined);
      setError(undefined);
      return;
    }
    const id = requestId.current + 1;
    requestId.current = id;
    setLoading(true);
    void editorAPI
      .gitStatus({ rootUri: root.uri, grantId: root.grantId })
      .then((next) => {
        if (id !== requestId.current) return;
        setStatus(next);
        setError(undefined);
      })
      .catch((reason: unknown) => {
        if (id !== requestId.current) return;
        setError(reason instanceof Error ? reason.message : t('git.statusFailed'));
      })
      .finally(() => {
        if (id === requestId.current) setLoading(false);
      });
  }, [root?.uri, root?.grantId, t]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const onFocus = (): void => refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  // 主进程推来的是「刚读出来的完整快照」，比正在进行的那次请求更新：
  // 把 requestId 前推作废它，否则它晚一步回来会用更旧的状态覆盖掉推送结果。
  // 依赖只写 root 的两个字段，避免语言切换时重新订阅（那会重建一套监视器）。
  useEffect(() => {
    if (!root) return undefined;
    return editorAPI.gitWatch({ rootUri: root.uri, grantId: root.grantId }, (next) => {
      requestId.current += 1;
      setStatus(next);
      setError(undefined);
      setLoading(false);
    });
  }, [root?.uri, root?.grantId]);

  return { status, error, loading, refresh };
}
