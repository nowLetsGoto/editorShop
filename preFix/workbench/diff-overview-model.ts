import type { GitDiffHunk } from '../../shared/protocol';

// 概览标尺上的一块。位置一律用「占轨道高度的比例」表达，
// 与 Monaco overview ruler 同一套原理：不看像素、只看行号占全文行数的比例，
// 这样滚动条高度、字号、换行与否都不会让标尺和正文对不上。
export interface OverviewMark {
  /** 本侧行区间起点（1 基）。 */
  start: number;
  /** 本侧行区间终点（不含）。 */
  end: number;
  /** 0–1，块顶边距轨道顶部的比例。 */
  top: number;
  /** 0–1，块高度占轨道高度的比例；渲染时再套 min-height，短改动才不会看不见。 */
  height: number;
  /** 点击后本侧要跳到的行。 */
  line: number;
  /** 点击后对侧要跳到的行。 */
  otherLine: number;
  /** 本侧改动行数，用于 title / aria 文案。 */
  lines: number;
}

/** 一个 hunk 与它在某一侧车道上的块：点击时两侧的行号直接取自原 hunk，最不容易错位。 */
export interface OverviewLaneMark {
  mark: OverviewMark;
  hunk: GitDiffHunk;
}

/**
 * Monaco 的行数语义：空串 0 行，末尾换行会多出一行。
 * 必须和 Monaco 的 model.getLineCount() 一致，否则标尺按 N 行算、编辑器按 N+1 行算，
 * 越靠文件末尾的块偏得越多。
 * Monaco 的文本缓冲区按 /\r\n|\r|\n/ 切行，所以孤立的 \r（老 Mac 换行）也算一次换行。
 */
export function countLines(text: string): number {
  if (text.length === 0) return 0;
  let lines = 1;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 13) {
      // CRLF 只算一次：\r 后面跟着的 \n 会被循环自己跳过。
      if (text.charCodeAt(index + 1) !== 10) lines += 1;
    } else if (code === 10) {
      lines += 1;
    }
  }
  return lines;
}

// 把行号钳进 1..totalLines+1：diff 被截断时 hunk 的 end 可能超出实际行数，
// 不钳就会算出 top + height > 1，块会溢出轨道、压在滚动条上。
// 上界取 totalLines+1 而不是 totalLines，是为了让「在文件末尾追加」这类 hunk 的 end
// 还能表达「最后一行之后」，高度才不为 0。
function clampLine(value: number, totalLines: number): number {
  if (value < 1) return 1;
  if (value > totalLines + 1) return totalLines + 1;
  return value;
}

/**
 * 把 hunk 映射成某一侧车道上的块。
 * 本侧 0 行的 hunk 直接跳过：纯新增时「改动前」那一侧没有行，
 * 按 0 行算出来的块高度是 0、位置还落在缺行位置，画上去只会误导。
 */
export function overviewLaneMarks(
  hunks: readonly GitDiffHunk[],
  side: 'original' | 'modified',
  totalLines: number
): OverviewLaneMark[] {
  if (totalLines <= 0) return [];
  const lane: OverviewLaneMark[] = [];
  for (const hunk of hunks) {
    const here = side === 'original' ? hunk.original : hunk.modified;
    const there = side === 'original' ? hunk.modified : hunk.original;
    // 先钳再算长度：截断的 diff 里 end 越界，钳完的长度才和真正能显示的行数一致。
    // 整段都落在截断点之后的 hunk 钳完长度是 0，会被跳过——那段内容本来就没显示，
    // 画个块跳过去也看不到东西。
    const start = clampLine(here.start, totalLines);
    const end = clampLine(here.end, totalLines);
    const lines = end - start;
    if (lines <= 0) continue;
    lane.push({
      hunk,
      mark: {
        start,
        end,
        top: (start - 1) / totalLines,
        height: lines / totalLines,
        line: start,
        // 对侧的 start 在「对侧没有行」时是 0（表示插在文件最前面），
        // revealLineInCenter(0) 的行为没有明确约定，这里统一钳到 1。
        otherLine: Math.max(there.start, 1),
        lines
      }
    });
  }
  return lane;
}

/** 只要块本身的场景（单测、纯展示）用它，省得每处都取一次 .mark。 */
export function overviewMarks(
  hunks: readonly GitDiffHunk[],
  side: 'original' | 'modified',
  totalLines: number
): OverviewMark[] {
  return overviewLaneMarks(hunks, side, totalLines).map((entry) => entry.mark);
}
