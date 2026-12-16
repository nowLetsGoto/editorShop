import { FileConflictError, CommitUnknownError, fileAdapter } from '../platform/file';
import { isBinaryBytes } from '../codec/binary';
import { decodeBytes } from '../codec/decoder';
import { encodeText } from '../codec/encoder';
import type { DiskStamp, OpenResult, SaveOutcome, SaveRequest, SaveStage } from '../../shared/document';

/** 二进制文件的中性元信息：仅用于占位展示，且不会被写回。 */
const BINARY_META = { encoding: 'utf8', bom: false, eol: 'LF' } as const;

export class FileService {
  async open(id: string, uri: string): Promise<OpenResult> {
    const bytes = await fileAdapter.read(uri);
    const disk = await fileAdapter.stat(uri);

    // 二进制嗅探前移：避免把图片等文件送进严格解码器抛 DecodeError，
    // 改为返回 mode='binary' 的结构化结果，由渲染端做只读占位。
    if (isBinaryBytes(bytes)) {
      return { id, uri, text: '', meta: { ...BINARY_META }, mode: 'binary', disk };
    }

    const decoded = decodeBytes(bytes);
    return {
      id,
      uri,
      text: decoded.text,
      meta: decoded.meta,
      mode: decoded.protectedReadonly ? 'protected-readonly' : 'editable',
      disk
    };
  }

  async save(request: SaveRequest): Promise<SaveOutcome> {
    let stage: SaveStage = 'encode';
    try {
      const bytes = encodeText(request.text, request.meta);
      stage = 'write-tmp';
      const result = await fileAdapter.writeAtomic(
        request.target.uri,
        bytes,
        request.target.expectedDisk
      );
      return {
        state: 'committed',
        operationId: request.operationId,
        capturedRev: request.revision,
        actualDisk: result.disk,
        durability: result.durability
      };
    } catch (error) {
      if (error instanceof CommitUnknownError) {
        return {
          state: 'commit-unknown',
          operationId: request.operationId,
          capturedRev: request.revision,
          failureStage: 'revalidate',
          error: { code: 'IO', message: error.message, operationId: request.operationId, retryable: false }
        };
      }

      const conflict = error instanceof FileConflictError;
      return {
        state: 'not-committed',
        operationId: request.operationId,
        capturedRev: request.revision,
        failureStage: conflict ? 'revalidate' : stage,
        error: {
          code: conflict ? 'CONFLICT' : 'IO',
          message: error instanceof Error ? error.message : '写入失败',
          operationId: request.operationId,
          retryable: !conflict
        }
      };
    }
  }

  async stat(uri: string): Promise<DiskStamp> {
    return fileAdapter.stat(uri);
  }
}
