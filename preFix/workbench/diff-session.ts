import type { GitChangeKind, GitFileDiff } from '../../shared/protocol';
import type { DocumentController } from '../core/document-controller';
import type { DiffSide } from './DiffSidePane';
import type { TabItem } from './Tabs';
import { fileName } from './git-panel-model';
import { SETTINGS_URI } from './tab-uris';
import type { Translate } from '../i18n/translate';

// 一次「查看改动」= 两个页签：改动前是只读快照，改动后是快照或磁盘上的真实文件。
// 未暂存时右侧就是真实文件，所以会话只记住它的 uri，内容与编辑全部交给文档本身，
// 不另造一条「从差异视图写回文件」的通道。
export type DocumentOwnership = 'session' | 'reused' | 'none';

export interface DiffSession {
  path: string;
  staged: boolean;
  /** Git 状态提供的类型，用于解释新增/删除时不存在的一侧。 */
  changeKind?: GitChangeKind;
  title: string;
  originalUri: string;
  modifiedUri: string;
  diff: GitFileDiff;
  /** 右侧是否为可编辑的真实文档：打开时定下，决定右侧渲染快照还是编辑器。 */
  editable: boolean;
  /** 只有 session 所有且 clean 的文档可以随会话关闭。 */
  documentOwnership: DocumentOwnership;
  /** 异步 Git 请求的 generation，用于丢弃过期响应。 */
  requestId: number;
  /** 提交图里查看某个提交的文件时带上完整哈希：标签据此写明「哪个提交」，行内 blame 也按它查。 */
  commitHash?: string;
}

export interface DiffSnapshot {
  text: string;
  ranges: GitFileDiff['originalRanges'];
}

/** 以固定 side 取得快照，避免活动标签或编辑权限影响快照归属。 */
export function snapshotForSide(diff: GitFileDiff, side: DiffSide): DiffSnapshot {
  return side === 'original'
    ? { text: diff.original, ranges: diff.originalRanges }
    : { text: diff.modified, ranges: diff.modifiedRanges };
}

/** 判断某个请求是否仍有权更新当前差异工作区。 */
export function isCurrentDiffRequest(session: DiffSession, requestId: number): boolean {
  return session.requestId === requestId;
}

/** 会话收尾不得关闭之前打开的文档，也不得丢弃 dirty 文档。 */
export function shouldCloseSessionDocument(ownership: DocumentOwnership, dirty: boolean): boolean {
  return ownership === 'session' && !dirty;
}

/** 文件/状态相同则复用当前 pair，不重新请求或打断用户编辑。 */
export function isSameDiffTarget(session: DiffSession, path: string, staged: boolean): boolean {
  return session.path === path && session.staged === staged;
}

/** Dirty 文档只有在实际切换 pair 时才需要确认。 */
export function requiresDirtyDiffSwitchConfirmation(
  session: DiffSession,
  dirty: boolean,
  path: string,
  staged: boolean
): boolean {
  return dirty && !isSameDiffTarget(session, path, staged);
}

/** 为左右独立标签栏提供明确的快照来源；接收 t 是因为标签文案要随语言切换。 */
export function sideLabel(session: Pick<DiffSession, 'staged' | 'commitHash'>, side: DiffSide, t: Translate): string {
  if (session.commitHash) {
    const short = session.commitHash.slice(0, 7);
    return side === 'original'
      ? t('diff.sideBeforeShort', { short })
      : t('diff.sideAfterShort', { short });
  }
  if (session.staged) return side === 'original' ? t('diff.sideBeforeHead') : t('diff.sideAfterStaged');
  return side === 'original' ? t('diff.sideBeforeIndex') : t('diff.sideAfterWorktree');
}

/**
 * 提交图里点开的文件差异：两侧都是历史快照，不可编辑。
 * 复用 staged 的渲染分支（两侧只读），只把标签换成提交短哈希。
 */
export function buildCommitDiffSession(input: {
  hash: string;
  path: string;
  diff: GitFileDiff;
  requestId: number;
}): DiffSession {
  return {
    path: input.path,
    staged: true,
    changeKind: input.diff.original === ''
      ? 'added'
      : input.diff.modified === '' ? 'deleted' : undefined,
    title: fileName(input.path),
    originalUri: diffTabUri('original', `${input.hash}:${input.path}`),
    modifiedUri: diffTabUri('modified', `${input.hash}:${input.path}`),
    diff: input.diff,
    editable: false,
    documentOwnership: 'none',
    requestId: input.requestId,
    commitHash: input.hash
  };
}

// 虚拟页签的 uri：不指向磁盘，只在标签栏占一个位置并被 diffSession 认领。
export function diffTabUri(side: DiffSide, path: string): string {
  return `diff://${side}/${path}`;
}

// 活动页签属于会话的哪一侧；切去看别的文件时返回 undefined。
export function sessionSide(uri: string | undefined, session: DiffSession | undefined): DiffSide | undefined {
  if (!uri || !session) return undefined;
  if (uri === session.originalUri) return 'original';
  if (uri === session.modifiedUri) return 'modified';
  return undefined;
}

// 标签栏 = 真实文档 + 会话的两个页签 + 可选的设置页签。会话的「改动后」可能就是某个真实文档，
// 所以先把它从常规列表里摘掉、再按会话的顺序补回来，同一个文件才不会出现两个页签。
// 设置页签不是文档，不进入注册表，只在打开时追加在最后。
// t 由调用方传入：页签标题属于 UI 文案，不能冻结在模块加载时。
export function buildTabs(
  documents: DocumentController[],
  session: DiffSession | undefined,
  t: Translate,
  settingsOpen = false
): TabItem[] {
  const items: TabItem[] = documents
    .filter((document) => document.uri !== session?.originalUri && document.uri !== session?.modifiedUri)
    .map((document) => ({ uri: document.uri, title: fileName(document.uri), dirty: document.dirty }));
  const withSession: TabItem[] = !session ? items : [
    ...items,
    { uri: session.originalUri, title: t('diff.sideBeforeSession', { title: session.title }) },
    {
      uri: session.modifiedUri,
      title: t('diff.sideAfterSession', { title: session.title }),
      dirty: documents.find((document) => document.uri === session.modifiedUri)?.dirty
    }
  ];
  return settingsOpen
    ? [...withSession, { uri: SETTINGS_URI, title: t('settings.title') }]
    : withSession;
}
