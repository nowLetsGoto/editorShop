import { useEffect, useMemo, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import type { DeclarativeBundle, ExtensionTreeNode } from '../../shared/protocol';
import { editorAPI } from '../api/editor-api';
import { extensionContainers } from '../extensions/extension-policy';
import { viewTitleActions } from '../extensions/commands';
import { styles } from '../styles/workbench.stylex';

// 活动栏容器 → 侧栏分区 → 树。只负责取数与展开，命令执行交回上层。
export function ExtensionViewsPanel({ containerId, bundles, onRunCommand }: {
  containerId: string;
  bundles: Record<string, DeclarativeBundle>;
  onRunCommand: (command: string) => void;
}): JSX.Element {
  const container = useMemo(
    () => extensionContainers(bundles).find((item) => item.container.id === containerId),
    [bundles, containerId]
  );

  if (!container) return <p {...stylex.props(styles.sidebarHint)}>该扩展视图已不可用。</p>;

  return (
    <section {...stylex.props(styles.extensionViews)} aria-label={container.container.title}>
      {container.views.map((view) => (
        <div key={view.id} {...stylex.props(styles.extensionViewSection)}>
          <div {...stylex.props(styles.extensionViewHeader)}>
            <h3 {...stylex.props(styles.extensionViewTitle)}>{view.name}</h3>
            {viewTitleActions(bundles, view.id).map((action) => (
              <button
                key={action.command}
                type="button"
                title={action.title}
                {...stylex.props(styles.extensionViewAction)}
                onClick={() => onRunCommand(action.command)}
              >
                {action.title}
              </button>
            ))}
          </div>
          <ExtensionTree viewId={view.id} onRunCommand={onRunCommand} />
        </div>
      ))}
      {container.views.length === 0 && (
        <p {...stylex.props(styles.sidebarHint)}>这个容器还没有声明视图。</p>
      )}
    </section>
  );
}

function ExtensionTree({ viewId, onRunCommand }: {
  viewId: string;
  onRunCommand: (command: string) => void;
}): JSX.Element {
  const [root, setRoot] = useState<ExtensionTreeNode[]>([]);
  const [children, setChildren] = useState<Record<string, ExtensionTreeNode[]>>({});
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string>();

  // 根节点在挂载时拉一次；扩展刷新（treeChanged）时只重拉根，子节点按需再来。
  useEffect(() => {
    let cancelled = false;
    setError(undefined);
    void editorAPI
      .readExtensionTree(viewId, [])
      .then((nodes) => { if (!cancelled) setRoot(nodes); })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : '树数据加载失败');
      });
    return () => { cancelled = true; };
  }, [viewId]);

  useEffect(() => editorAPI.onExtensionEvent((event) => {
    if (event.type !== 'treeChanged' || event.viewId !== viewId) return;
    setChildren({});
    void editorAPI
      .readExtensionTree(viewId, [])
      .then(setRoot)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '树数据加载失败'));
  }), [viewId]);

  const toggle = async (node: ExtensionTreeNode): Promise<void> => {
    const key = node.handle.join('.');
    if (expanded.has(key)) {
      setExpanded((current) => {
        const next = new Set(current);
        next.delete(key);
        return next;
      });
      return;
    }
    setExpanded((current) => new Set(current).add(key));
    if (children[key]) return;
    try {
      const nodes = await editorAPI.readExtensionTree(viewId, node.handle);
      setChildren((current) => ({ ...current, [key]: nodes }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '子节点加载失败');
    }
  };

  const renderRows = (nodes: ExtensionTreeNode[], depth: number): JSX.Element[] => nodes.flatMap((node) => {
    const key = node.handle.join('.');
    const isExpanded = expanded.has(key);
    const rows = [
      <button
        key={key}
        type="button"
        title={node.tooltip ?? node.command ?? node.label}
        {...stylex.props(styles.extensionTreeRow)}
        style={{ paddingLeft: `${8 + depth * 12}px` }}
        onClick={() => {
          if (node.collapsible) {
            void toggle(node);
            return;
          }
          if (node.command) onRunCommand(node.command);
        }}
      >
        <span {...stylex.props(styles.extensionTreeIcon)}>{node.collapsible ? (isExpanded ? '▾' : '▸') : '·'}</span>
        <span>{node.label}</span>
        {node.description && <span {...stylex.props(styles.extensionTreeHint)}>{node.description}</span>}
      </button>
    ];
    if (isExpanded) rows.push(...renderRows(children[key] ?? [], depth + 1));
    return rows;
  });

  return (
    <div role="tree" aria-label={viewId}>
      {renderRows(root, 0)}
      {root.length === 0 && !error && <p {...stylex.props(styles.sidebarHint)}>没有可显示的内容。</p>}
      {error && <p {...stylex.props(styles.sidebarHint)}>{error}</p>}
    </div>
  );
}
