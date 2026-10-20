import { stat } from 'node:fs/promises';
import type { FileSearchResult, SearchMatch, SearchOutcome, SearchRequest, SearchSkipped } from '../../shared/protocol';
import { decodeBytes, DecodeError } from '../codec/decoder';
import { fileAdapter, MAX_TEXT_FILE_BYTES } from '../platform/file';
import { pathAdapter } from '../platform/path';
import type { DirectoryService } from './directory-service';
import { createLineMatcher } from './search-matcher';

const MAX_SCANNED_FILES = 2000;
const MAX_TOTAL_MATCHES = 200;
const MAX_MATCHES_PER_FILE = 50;

// grantId 是 IPC 层的授权凭据，由 router 校验，服务本身不接触。
export type SearchQuery = Omit<SearchRequest, 'grantId'>;

interface FileScan {
  matches: SearchMatch[];
  truncated: boolean;
}

export class SearchService {
  private readonly active = new Map<string, AbortController>();

  constructor(private readonly directories: DirectoryService) {}

  // 取消只作用于正在进行的搜索；IPC 按发送顺序处理，故 cancel 必然能看到已登记的控制器。
  cancel(searchId: string): void {
    this.active.get(searchId)?.abort();
  }

  async search(request: SearchQuery): Promise<SearchOutcome> {
    const { searchId, rootUri, options } = request;
    // 关键字为空或正则非法时在开始遍历前就抛错，避免白扫一遍目录。
    const matcher = createLineMatcher(options);
    const controller = new AbortController();
    this.active.set(searchId, controller);

    try {
      return await this.run(rootUri, matcher, controller.signal);
    } finally {
      this.active.delete(searchId);
    }
  }

  private async run(
    rootUri: string,
    matcher: ReturnType<typeof createLineMatcher>,
    signal: AbortSignal
  ): Promise<SearchOutcome> {
    const listing = await this.directories.listFiles(rootUri, { limit: MAX_SCANNED_FILES, signal });
    const files: FileSearchResult[] = [];
    const skipped: SearchSkipped = { binary: 0, unreadable: 0, tooLarge: 0 };
    let scannedFiles = 0;
    let totalMatches = 0;
    let truncated = listing.truncated;
    let cancelled = listing.aborted;

    for (const uri of listing.files) {
      if (signal.aborted) {
        cancelled = true;
        break;
      }
      if (scannedFiles >= MAX_SCANNED_FILES || totalMatches >= MAX_TOTAL_MATCHES) {
        truncated = true;
        break;
      }
      // 调用方已校验 grant，但遍历结果仍逐个复核边界，避免任何路径逃出 rootUri。
      if (!pathAdapter.inside(rootUri, uri)) continue;

      // scannedFiles 计的是「尝试读取的文件数」，含随后被跳过的二进制/超限文件，
      // 这样上限才能真正约束遍历开销，而不是只约束成功读取数。
      scannedFiles += 1;
      const scan = await this.scanFile(uri, matcher, skipped);
      if (!scan) continue;

      if (scan.truncated) truncated = true;
      if (scan.matches.length === 0) continue;

      // 总上限必须严格：按剩余额度截断本文件，多出的部分直接丢弃并停止后续扫描，
      // 否则单文件可一次性突破 MAX_TOTAL_MATCHES。
      const remaining = MAX_TOTAL_MATCHES - totalMatches;
      const matches = scan.matches.length > remaining ? scan.matches.slice(0, remaining) : scan.matches;
      if (matches.length < scan.matches.length) truncated = true;

      files.push({ uri, matches });
      totalMatches += matches.length;
    }

    return { files, scannedFiles, truncated, cancelled, skipped };
  }

  private async scanFile(
    uri: string,
    matcher: ReturnType<typeof createLineMatcher>,
    skipped: SearchSkipped
  ): Promise<FileScan | undefined> {
    try {
      // 先用轻量 stat 挡掉超大文件：fileAdapter.read 能拦，但读失败前先判大小可避免无谓 IO，
      // 也让 tooLarge 与 unreadable 能被准确区分（fileAdapter.stat 会算摘要，逐文件调用太贵）。
      const metadata = await stat(uri);
      if (metadata.size > MAX_TEXT_FILE_BYTES) {
        skipped.tooLarge += 1;
        return undefined;
      }

      const decoded = decodeBytes(await fileAdapter.read(uri));
      const matches: SearchMatch[] = [];
      const lines = decoded.text.split('\n');

      for (let index = 0; index < lines.length; index += 1) {
        for (const match of matcher(lines[index], index + 1)) {
          matches.push(match);
          if (matches.length >= MAX_MATCHES_PER_FILE) return { matches, truncated: true };
        }
      }

      return { matches, truncated: false };
    } catch (error) {
      // 解码失败即视为二进制/不可解码文本，跳过但保留其余文件的搜索结果。
      if (error instanceof DecodeError) skipped.binary += 1;
      else skipped.unreadable += 1;
      return undefined;
    }
  }
}
