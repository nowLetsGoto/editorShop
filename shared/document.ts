export type Revision = number;
export type DocumentId = string;
export type Eol = 'LF' | 'CRLF' | 'mixed-protected';
export type Encoding = 'utf8' | 'gb18030' | 'utf16le' | 'utf16be';

export interface WriteMeta {
  encoding: Encoding;
  bom: boolean;
  eol: Eol;
}

export interface DiskStamp {
  exists: boolean;
  size?: number;
  mtimeMs?: number;
  ino?: string;
  mode?: number;
  linkCount?: number;
  digest?: string;
}

export interface DocumentSummary {
  id: DocumentId;
  uri: string;
  revision: Revision;
  dirty: boolean;
  saving: boolean;
  meta: WriteMeta;
}

export interface TextEdit {
  startUtf16: number;
  endUtf16: number;
  text: string;
}

export interface EditProposal {
  taskId: string;
  documentId: DocumentId;
  baseRev: Revision;
  edits: TextEdit[];
}

export interface SaveTarget {
  uri: string;
  grantId: string;
  expectedDisk: DiskStamp;
}

export type SaveStage = 'capture' | 'encode' | 'write-tmp' | 'rename' | 'directory-flush' | 'revalidate';
export type SaveOutcome =
  | {
      state: 'committed';
      operationId: string;
      capturedRev: Revision;
      actualDisk: DiskStamp;
      durability: 'file-and-directory-synced' | 'limited';
    }
  | {
      state: 'not-committed';
      operationId: string;
      capturedRev: Revision;
      failureStage: SaveStage;
      error: import('./protocol').OperationError;
    }
  | {
      state: 'commit-unknown';
      operationId: string;
      capturedRev: Revision;
      failureStage: 'ack-lost' | 'revalidate';
      error: import('./protocol').OperationError;
    };

export interface SaveRequest {
  operationId: string;
  documentId: DocumentId;
  text: string;
  revision: Revision;
  meta: WriteMeta;
  target: SaveTarget;
}

/**
 * 文档打开模式：
 * - editable 正常可读写
 * - protected-readonly 混合换行，禁止编辑以免破坏原始字节
 * - binary 嗅探为二进制/不可解码内容，仅占位展示，禁止编辑与写回
 */
export type DocumentMode = 'editable' | 'protected-readonly' | 'binary';

export interface OpenResult {
  id: DocumentId;
  uri: string;
  text: string;
  disk: DiskStamp;
  meta: WriteMeta;
  mode: DocumentMode;
}
