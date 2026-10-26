import { beforeAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GitStatus } from '../shared/protocol';
import type { GitPanel as GitPanelComponent } from '../preFix/workbench/GitPanel';

// 工程无 jsdom：只验证静态结构与无障碍语义，展开/收起后的 DOM 变化依赖真实布局，不做 DOM 测试。
// GitPanel → editor-api 在模块顶层读 window.editorAPI，SSR 下必须先补一个空壳再动态导入。
let GitPanel!: typeof GitPanelComponent;

beforeAll(async () => {
  (globalThis as { window?: unknown }).window = { editorAPI: {} };
  ({ GitPanel } = await import('../preFix/workbench/GitPanel'));
});

const noop = (): void => undefined;

function status(changes: GitStatus['changes']): GitStatus {
  return {
    isRepo: true,
    repoRoot: '/repo',
    branch: 'main',
    ahead: 0,
    behind: 0,
    changes,
    truncated: false,
    identity: { name: '张三', email: 'zhang@example.com' }
  };
}

function render(changes: GitStatus['changes']): string {
  return renderToStaticMarkup(
    <GitPanel
      rootUri="/repo"
      status={status(changes)}
      loading={false}
      busy={false}
      history={[]}
      historyLoading={false}
      blameInline={false}
      stageAllOnCommit
      onToggleStageAll={noop}
      onRefresh={noop}
      onOpenDiff={noop}
      onStage={noop}
      onUnstage={noop}
      onDiscard={noop}
      onDiscardAll={noop}
      onOpenCommitFile={noop}
      refreshKey={0}
      onCommit={async () => true}
      onOpenCommit={noop}
      onOpenTerminal={noop}
      onToggleBlame={noop}
      onReveal={noop}
    />
  );
}

describe('GitPanel 的两个分组', () => {
  it('renders exactly two collapsible groups, both expanded by default', () => {
    const html = render([
      { path: 'a.ts', kind: 'modified', staged: true },
      { path: 'b.ts', kind: 'modified', staged: false },
      { path: 'c.ts', kind: 'untracked', staged: false }
    ]);

    expect(html).toContain('暂存的更改');
    // 未跟踪不再单列一组，归入「更改」。
    expect(html).not.toContain('未跟踪 (');
    expect(html).toContain('c.ts');
    // 两个折叠开关都处于展开态（aria-expanded 只出现在开关按钮上）。
    expect(html.match(/aria-expanded="true"/g)).toHaveLength(2);
  });

  it('keeps both headers when a group is empty, so the two lists never merge into one', () => {
    const html = render([{ path: 'a.ts', kind: 'modified', staged: true }]);

    expect(html.match(/aria-expanded="true"/g)).toHaveLength(2);
    expect(html).toContain('暂存的更改');
    // 空组没有可作用的文件：动作按钮整体不渲染，只留计数徽标。
    expect(html).not.toContain('aria-label="暂存本组全部');
    expect(html).not.toContain('aria-label="撤回本组全部');
    expect(html).toContain('>0<');
  });
});

describe('GitPanel 分组头部的图标操作', () => {
  it('用图标按钮承载分组级操作，并把计数嵌进按钮', () => {
    const html = render([
      { path: 'a.ts', kind: 'modified', staged: false },
      { path: 'b.ts', kind: 'modified', staged: false }
    ]);

    expect(html).toContain('aria-label="暂存本组全部 2 个文件"');
    expect(html).toContain('aria-label="撤回本组全部 2 个改动"');
    // 图标 + 徽标都在按钮里，标题行不再出现「全部暂存」这类文字按钮。
    expect(html).not.toContain('>全部暂存<');
  });

  it('整组都可撤回时才给「更改」组撤回按钮；没有 HEAD 版本的组不渲染', () => {
    const modifiable = render([{ path: 'a.ts', kind: 'modified', staged: false }]);
    const untrackedOnly = render([{ path: 'new.ts', kind: 'untracked', staged: false }]);

    expect(modifiable).toContain('aria-label="撤回本组全部 1 个改动"');
    expect(untrackedOnly).not.toContain('撤回本组全部');
  });
});
