import type { DocumentController } from '../core/document-controller';
import type { GitStatus } from '../../shared/protocol';
import { changeCount } from './git-panel-model';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';

// 状态栏只读展示：不在这里发 IPC、不改状态，点击只是把请求转给上层。
export function StatusBar({ document, git, onOpenGit }: {
  document: DocumentController | undefined;
  git: GitStatus | undefined;
  onOpenGit: () => void;
}): JSX.Element {
  const changes = changeCount(git);
  // 非仓库时不显示分支区，避免状态栏出现一行「无仓库」的噪音。
  const showGit = git?.isRepo === true;

  return (
    <div {...stylex.props(styles.status)}>
      <span>{document?.uri ?? '未打开文档'}</span>
      <span>{document?.meta.encoding ?? 'utf8'}</span>
      <span>{document?.meta.eol ?? 'LF'}</span>
      <span>{document?.dirty ? '未保存' : '已保存'}</span>
      {showGit && (
        <button
          type="button"
          {...stylex.props(styles.statusGit)}
          title="打开源代码管理"
          onClick={onOpenGit}
        >
          <span>{git.branch ?? '游离 HEAD'}</span>
          {git.ahead > 0 && <span title={`领先上游 ${git.ahead} 个提交`}>{`↑${git.ahead}`}</span>}
          {git.behind > 0 && <span title={`落后上游 ${git.behind} 个提交`}>{`↓${git.behind}`}</span>}
          <span title={`${changes} 个文件有改动`}>{`${changes} 项改动`}</span>
        </button>
      )}
    </div>
  );
}
