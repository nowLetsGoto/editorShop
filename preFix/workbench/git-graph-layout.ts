import type { GitGraphNode } from '../../shared/protocol';

export interface GraphLine {
  from: number;
  to: number;
  /** true = 从上一行贯穿下来（整行）；省略 = 从本行节点出发（只画下半行）。 */
  fromTop?: boolean;
}

export interface GraphRow {
  node: GitGraphNode;
  /** 该提交所在的列。 */
  column: number;
  /** 本行要画的连线：from === to 是直落，否则是分叉/合并的弧线。 */
  lines: GraphLine[];
}

export interface GraphLayout {
  rows: GraphRow[];
  /** 整张图用到多少列，决定 SVG 画布的宽度。 */
  columns: number;
}

/**
 * 把 `git log` 的线性列表摆成分叉图：每条「等待父提交出现」的历史占一列，
 * 当前提交落在自己那一列，父提交顺着这一列继续往下走，合并进来的分支另起新列。
 *  parents 里出现在窗口外的提交不占列——否则列数会随窗口长度无限增长。
 */
export function layoutGraph(nodes: GitGraphNode[]): GraphLayout {
  const window = new Set(nodes.map((node) => node.hash));
  // lanes[i] = 期待在第 i 列出现的提交哈希；null 表示这一列已经到头。
  let lanes: (string | null)[] = [];
  const rows: GraphRow[] = [];
  let columns = 1;

  for (const node of nodes) {
    // 上一行留下来的车道：只有它们才画「整行直落」，本行新开的分支由弧线负责，
    // 否则首行顶部会多出一条从画布上缘冒出来的竖线。
    const carried = lanes.slice();
    let column = lanes.indexOf(node.hash);
    if (column === -1) {
      lanes.push(node.hash);
      column = lanes.length - 1;
    }

    // 本列先空出来，再按父提交逐个安排车道：已在别的列上的父提交直接连过去，
    // 否则主线父提交占回本列、其余父提交（合并进来的）新开一列。
    // 不做判重会让同一条历史出现两条车道，末行就会多出悬空竖线。
    const next = lanes.slice();
    next[column] = null;
    const lines = new Map<string, GraphLine>();
    const addLine = (line: GraphLine): void => {
      lines.set(`${line.from}:${line.to}`, line);
    };
    const parents = node.parents.filter((parent) => window.has(parent));
    for (let index = 0; index < parents.length; index += 1) {
      const parent = parents[index];
      let target = next.indexOf(parent);
      if (target === -1) {
        target = index === 0 ? column : next.length;
        next[target] = parent;
      }
      addLine({ from: column, to: target });
    }

    for (let index = 0; index < next.length; index += 1) {
      if (carried[index] != null && next[index] != null) addLine({ from: index, to: index, fromTop: true });
    }

    columns = Math.max(columns, lanes.length, next.length);
    rows.push({ node, column, lines: [...lines.values()] });
    lanes = trimLanes(next);
  }

  return { rows, columns: Math.max(1, columns) };
}

// 尾部空列没有意义：它们只会把图画宽。保留中间的空列，否则列号会错位。
function trimLanes(lanes: (string | null)[]): (string | null)[] {
  const trimmed = lanes.slice();
  while (trimmed.length > 0 && trimmed[trimmed.length - 1] === null) trimmed.pop();
  return trimmed;
}

/** 列间距：一列 12px，节点与连线都画在列中心。 */
export const GRAPH_COLUMN_WIDTH = 12;

/** 某一列的中心 x（相对画布左缘）。节点圆点与连线必须共用这一份换算。 */
export function graphColumnX(column: number): number {
  return column * GRAPH_COLUMN_WIDTH + GRAPH_COLUMN_WIDTH / 2;
}

/**
 * 连线路径：贯穿整行的车道从 0 画到底；本提交自己的连线从节点（行中线）往下画，
 * 否则首个提交上方会多出一截伸到画布上缘的竖线。
 * 同列是竖线，跨列用三次贝塞尔，控制点取两端中点，弧线才对称。
 */
export function graphLinePath(line: GraphLine, height: number): string {
  const from = graphColumnX(line.from);
  const to = graphColumnX(line.to);
  const start = line.fromTop ? 0 : height / 2;
  if (from === to) return `M ${from} ${start} L ${to} ${height}`;
  const control = (start + height) / 2;
  return `M ${from} ${start} C ${from} ${control}, ${to} ${control}, ${to} ${height}`;
}
