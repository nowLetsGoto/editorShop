import { stat } from 'node:fs/promises';
import type {
  ReplaceFailure,
  ReplaceFileResult,
  ReplaceOutcome,
  ReplaceRequest,
  SearchSkipped
} from '../../shared/protocol';
import { decodeBytes, DecodeError } from '../codec/decoder';
import { encodeText } from '../codec/encoder';
import { fileAdapter, MAX_TEXT_FILE_BYTES } from '../platform/file';
import { pathAdapter } from '../platform/path';
import type { DirectoryService } from './directory-service';
import { createLineMatcher, replaceInLine } from './search-matcher';

// 单次替换的文件数上限：比搜索更保守——搜索只读，替换会真写真盘，失控代价不可逆。
const MAX_REPLACE_FILES = 500;

export type ReplaceQuery = Omit<ReplaceRequest, 'grantId'>;

/**
 * 批量替换：逐文件读→改→原子写。
 *
 * 设计取舍（为什么不整体回滚）：
 * 每个文件都走 fileAdapter.writeAtomic 的「读摘要 → 写临时文件 → 复核 → rename」，
 * 本身已保证单文件不写坏；跨文件事务需要额外的日志与恢复协议，
 * 而这里失败往往是权限/只读/被外部占用这类「按文件」的原因，
 * 与其假装能事务化，不如把每个成功项与失败项都如实回传，让用户看到真实盘面。
 */
export class ReplaceService {
  constructor(private readonly directories: DirectoryService) {}

  async replace(request: ReplaceQuery): Promise<ReplaceOutcome> {
    const { rootUri, options, fileUris, excludeUris } = request;
    // 先编译一次正则：非法表达式要在触碰任何文件之前抛出（只报一条错），
    // 否则会变成「每个文件各失败一次」这样一屏重复的错误。
    createLineMatcher(options);

    const excluded = new Set(excludeUris ?? []);
    const failures: ReplaceFailure[] = [];

    // 单文件替换只处理调用方点名的文件，但仍逐个复核归属，避免路径逃出授权目录。
    let truncated = false;
    let candidates: string[];
    if (fileUris) {
      candidates = fileUris.filter((uri) => pathAdapter.inside(rootUri, uri));
    } else {
      // 用 listFiles 自己返回的 truncated：它才是「是否真被上限截断」的权威来源，
      // 靠 candidates.length >= limit 推测会把「刚好等于上限」误报成截断。
      const listing = await this.directories.listFiles(rootUri, { limit: MAX_REPLACE_FILES });
      candidates = listing.files;
      truncated = listing.truncated;
    }

    const files: ReplaceFileResult[] = [];
    const skipped: SearchSkipped = { binary: 0, unreadable: 0, tooLarge: 0 };
    let totalReplacements = 0;
    let skippedDirty = 0;

    for (const uri of candidates) {
      // 有未保存修改的文档必须跳过：写盘会让编辑器里那份旧内容在下一次保存时
      // 反过来覆盖掉刚替换的结果，等于用户白改一遍。
      if (excluded.has(uri)) {
        skippedDirty += 1;
        continue;
      }

      const outcome = await this.replaceFile(uri, options)
        // 单文件写失败不能中断整轮：其余文件该换的仍旧换掉，失败项逐条回传。
        .catch((error: unknown): ReplaceFileOutcome => ({
          kind: 'failed',
          message: error instanceof Error ? error.message : '写入失败'
        }));

      if (outcome.kind === 'skipped') {
        skipped[outcome.reason] += 1;
        continue;
      }
      if (outcome.kind === 'failed') {
        failures.push({ uri, message: outcome.message });
        continue;
      }
      if (outcome.replacements === 0) continue;

      files.push({ uri, replacements: outcome.replacements });
      totalReplacements += outcome.replacements;
    }

    return { files, totalReplacements, failures, skipped, skippedDirty, truncated };
  }

  private async replaceFile(uri: string, options: ReplaceQuery['options']): Promise<ReplaceFileOutcome> {
    try {
      const metadata = await stat(uri);
      if (metadata.size > MAX_TEXT_FILE_BYTES) return { kind: 'skipped', reason: 'tooLarge' };

      const decoded = decodeBytes(await fileAdapter.read(uri));
      // 混合换行文档被标为 protected-readonly：编辑器都不让改，批量替换更不能绕过。
      if (decoded.protectedReadonly) return { kind: 'skipped', reason: 'unreadable' };

      let replacements = 0;
      const lines = decoded.text.split('\n');
      for (let index = 0; index < lines.length; index += 1) {
        const result = replaceInLine(lines[index], options);
        if (result.count === 0) continue;
        lines[index] = result.text;
        replacements += result.count;
      }
      if (replacements === 0) return { kind: 'done', replacements: 0 };

      const next = lines.join('\n');
      if (next === decoded.text) return { kind: 'done', replacements: 0 };

      // expected 用「刚从磁盘读出来的这份内容」的印记，任意外部改动都会让写入失败而不是覆盖。
      const expected = await fileAdapter.stat(uri);
      const written = await fileAdapter.writeAtomic(uri, encodeText(next, decoded.meta), expected);
      if (!written.disk.exists) throw new Error('写入后无法确认磁盘状态');
      return { kind: 'done', replacements };
    } catch (error) {
      // 解码失败即二进制/不可解码文本：跳过，与搜索的口径保持一致。
      if (error instanceof DecodeError) return { kind: 'skipped', reason: 'binary' };
      throw error;
    }
  }
}

type ReplaceFileOutcome =
  | { kind: 'done'; replacements: number }
  | { kind: 'skipped'; reason: keyof ReplaceOutcome['skipped'] }
  | { kind: 'failed'; message: string };
