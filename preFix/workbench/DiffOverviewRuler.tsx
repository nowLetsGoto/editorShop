import * as stylex from '@stylexjs/stylex';
import type { GitDiffHunk } from '../../shared/protocol';
import { styles } from '../styles/workbench.stylex';
import { useT } from '../i18n/I18nProvider';
import type { Translate } from '../i18n/translate';
import { overviewLaneMarks, type OverviewLaneMark, type OverviewMark } from './diff-overview-model';

/** 点一块之后两侧各自要滚到的行。 */
export interface OverviewJump {
  original: number;
  modified: number;
}

type LaneSide = 'original' | 'modified';

// 双车道的顺序就是显示顺序：左红（删除）、右绿（新增），
// 与「改动前在左、改动后在右」的方向一致，看标尺不用换脑子。
const LANES: ReadonlyArray<{ side: LaneSide; verbKey: 'diff.verbDelete' | 'diff.verbAdd' }> = [
  { side: 'original', verbKey: 'diff.verbDelete' },
  { side: 'modified', verbKey: 'diff.verbAdd' }
];

/**
 * 「改动后」编辑器右缘的改动概览标尺。
 *
 * 只挂右侧：两侧共用一条滚动链路，点一下就能把两边一起带过去，
 * 左侧再放一条只是重复占地方。块的位置/高度是运行时数据，只能走内联 style。
 */
export function DiffOverviewRuler({ hunks, originalLines, modifiedLines, onJump }: {
  hunks: readonly GitDiffHunk[];
  /** 「改动前」文件总行数（Monaco 语义），红车道按它换算比例。 */
  originalLines: number;
  /** 「改动后」文件总行数（Monaco 语义），绿车道按它换算比例。 */
  modifiedLines: number;
  onJump: (jump: OverviewJump) => void;
}): JSX.Element | null {
  const t = useT();
  const lanes = LANES.map((lane) => ({
    ...lane,
    verb: t(lane.verbKey),
    entries: overviewLaneMarks(hunks, lane.side, lane.side === 'original' ? originalLines : modifiedLines)
  }));
  // 一条块都没有就别留空壳：12px 宽的空壳会挡住编辑器右缘的鼠标事件。
  if (lanes.every((lane) => lane.entries.length === 0)) return null;

  return (
    <div role="group" aria-label={t('diff.overview')} {...stylex.props(styles.diffOverview)}>
      {lanes.map((lane) => (
        <div key={lane.side} {...stylex.props(styles.diffOverviewLane)}>
          {lane.entries.map((entry) => renderMark(lane.side, lane.verb, entry, onJump, t))}
        </div>
      ))}
    </div>
  );
}

/** 渲染单个改动块按钮；t 由标尺传入，让 title/aria 随语言切换。 */
function renderMark(
  side: LaneSide,
  verb: string,
  { mark, hunk }: OverviewLaneMark,
  onJump: (jump: OverviewJump) => void,
  t: Translate
): JSX.Element {
  const color = side === 'original' ? styles.diffOverviewRemoved : styles.diffOverviewAdded;
  return (
    <button
      key={`${side}-${mark.start}-${mark.end}`}
      type="button"
      title={t('diff.markTitle', { verb, lines: mark.lines, start: mark.start })}
      aria-label={t('diff.jumpMark', { start: mark.start, verb })}
      {...stylex.props(styles.diffOverviewMark, color)}
      style={markPosition(mark)}
      // 直接取 hunk 两侧各自的 start：红绿两条车道点同一处改动必然给出同一个跳转目标，
      // 不用去反推「这个块对应的是 mark.line 还是 mark.otherLine」。
      onClick={() => onJump({
        original: Math.max(hunk.original.start, 1),
        modified: Math.max(hunk.modified.start, 1)
      })}
    />
  );
}

// 块的盒模型是 content-box + 上下各 8px 透明边框（见 styles.diffOverviewMark）：
// height 只表达视觉色块的高度，热区由边框撑出来。所以 top 要往上提 8px，
// 让「视觉色块」仍然落在 mark.top 上，而热区在它上下各扩 8px。
const HIT_PADDING = 8;

function markPosition(mark: OverviewMark): { top: string; height: string } {
  return {
    top: `calc(${mark.top * 100}% - ${HIT_PADDING}px)`,
    height: `${mark.height * 100}%`
  };
}
