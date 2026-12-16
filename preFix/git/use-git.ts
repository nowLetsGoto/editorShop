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

// 状态只在「根目录变化 / 窗口重新获得焦点 / 手动刷新 / 保存之后」拉取，
// 不做后台轮询：空闲时不产生任何子进程。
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

  return { status, error, loading, refresh };
}
