// 关闭终端后的「接下来显示谁」是纯决策，抽出来便于单测，也让组件只负责调用。
// 规则与主流编辑器一致：关掉当前终端时优先接替它右边那个，右边没有了就取左边最后一个；
// 分屏时关掉另一格只需撤掉该格，当前终端保持不变。
export interface TerminalFocus {
  activeId: string | undefined;
  panes: string[];
}

export function nextAfterClose(
  ids: string[],
  panes: string[],
  activeId: string | undefined,
  closedId: string
): TerminalFocus {
  const closedIndex = ids.indexOf(closedId);
  const remaining = ids.filter((id) => id !== closedId);
  const neighbour = remaining[Math.min(closedIndex, remaining.length - 1)];

  const survivingPanes = panes.filter((pane) => pane !== closedId);
  const nextActive = activeId === closedId ? survivingPanes[0] ?? neighbour : activeId;
  // 当前终端被关掉且已无可见格时，把接替者放进可见格，避免面板空着。
  const nextPanes = survivingPanes.length > 0 ? survivingPanes : nextActive ? [nextActive] : [];

  return { activeId: nextActive, panes: nextPanes };
}
