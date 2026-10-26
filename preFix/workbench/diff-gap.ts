import type { GitDiffHunk } from '../../shared/protocol';
import type { DiffSide } from './DiffSidePane';

/**
 * 一侧缺行时的占位：在 afterLine 之后补 lines 行高的斜线区。
 * afterLine 为 0 表示补在文件最前面。
 */
export interface DiffGap {
  afterLine: number;
  lines: number;
}

/**
 * 对侧比本侧多出来的那几行，就是本侧缺的那一段。
 * 纯新增 / 纯删除只是「本侧 0 行」的特例，同一个公式一起覆盖。
 * 把这段标出来，用户才知道「这边少了几行」，而不是以为两边行号对不上。
 */
export function diffGaps(hunks: readonly GitDiffHunk[], side: DiffSide): DiffGap[] {
  return hunks.flatMap((hunk) => {
    const here = side === 'original' ? hunk.original : hunk.modified;
    const there = side === 'original' ? hunk.modified : hunk.original;
    const missing = (there.end - there.start) - (here.end - here.start);
    // 占位补在本次改动块的末尾：与 git 把增删行排在块尾的顺序一致。
    // 区间为空时 end - 1 会退到块前一行，用 start 兜住（0 表示补在文件最前面）。
    const afterLine = Math.max(here.start, here.end - 1);
    return missing > 0 ? [{ afterLine, lines: missing }] : [];
  });
}
