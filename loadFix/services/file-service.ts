import { FileConflictError, CommitUnknownError, fileAdapter } from '../platform/file';
import { decodeBytes } from '../codec/decoder';
import { encodeText } from '../codec/encoder';
import type { DiskStamp, OpenResult, SaveOutcome, SaveRequest, SaveStage } from '../../shared/document';

export class FileService {
  async open(id: string, uri: string): Promise<OpenResult> {
    const bytes = await fileAdapter.read(uri);
    const decoded = decodeBytes(bytes);
    return {
      id,
      uri,
      text: decoded.text,
      meta: decoded.meta,
      mode: decoded.protectedReadonly ? 'protected-readonly' : 'editable',
      disk: await fileAdapter.stat(uri)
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
