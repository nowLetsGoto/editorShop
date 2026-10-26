import { describe, expect, it } from 'vitest';
import { DocumentController } from '../preFix/core/document-controller';
import type { DiskStamp, WriteMeta } from '../shared/document';

const meta: WriteMeta = { encoding: 'utf8', bom: false, eol: 'LF' };
const disk: DiskStamp = { exists: true, size: 3, mtimeMs: 1, ino: '1', digest: 'initial' };

function createDocument(text = 'abc', mode: 'editable' | 'protected-readonly' = 'editable'): DocumentController {
  return new DocumentController('doc-1', '/workspace/file.txt', text, { ...meta }, { ...disk }, mode);
}

describe('DocumentController', () => {
  it('tracks edits and returns clean after undoing to the saved content', () => {
    const document = createDocument();
    document.applyEdits([{ startUtf16: 3, endUtf16: 3, text: 'd' }]);
    expect(document.dirty).toBe(true);

    document.undo();

    expect(document.value).toBe('abc');
    expect(document.dirty).toBe(false);
  });

  it('keeps edits made during a save dirty after acknowledging the captured revision', () => {
    const document = createDocument();
    document.applyEdits([{ startUtf16: 3, endUtf16: 3, text: 'd' }]);
    const capturedRevision = document.currentRevision;
    const capturedText = document.value;

    document.applyEdits([{ startUtf16: 4, endUtf16: 4, text: 'e' }]);
    document.acknowledgeSave(capturedRevision, capturedText, { ...disk, digest: 'saved-d' });

    expect(document.value).toBe('abcde');
    expect(document.dirty).toBe(true);
    expect(document.diskStamp.digest).toBe('saved-d');
  });

  it('rejects stale or overlapping edit proposals without changing content', () => {
    const document = createDocument();
    document.applyEdits([{ startUtf16: 0, endUtf16: 0, text: 'x' }]);
    const current = document.value;

    expect(() => document.applyEdits([{ startUtf16: 0, endUtf16: 1, text: 'y' }], 0)).toThrow('文档版本已变化');
    expect(() => document.applyEdits([
      { startUtf16: 0, endUtf16: 2, text: 'a' },
      { startUtf16: 1, endUtf16: 2, text: 'b' }
    ])).toThrow('编辑范围无效或重叠');
    expect(document.value).toBe(current);
  });

  it('rejects edits that split a UTF-16 surrogate pair', () => {
    const document = createDocument('a😀b');
    const before = document.value;

    expect(() => document.applyEdits([{ startUtf16: 2, endUtf16: 2, text: 'x' }]))
      .toThrow('编辑范围无效或重叠');
    expect(document.value).toBe(before);
    expect(document.dirty).toBe(false);
  });

  it('blocks edits to protected mixed-line-ending content', () => {
    const protectedMeta = { ...meta, eol: 'mixed-protected' as const };
    const document = new DocumentController('doc-2', '/workspace/mixed.txt', 'a\nb', protectedMeta, disk, 'protected-readonly');

    expect(() => document.applyEdits([{ startUtf16: 0, endUtf16: 0, text: 'x' }])).toThrow('混合换行文档需先明确转换');
    expect(document.dirty).toBe(false);
  });

  it('reloads disk content silently, resets history and stays clean', () => {
    const document = createDocument();
    document.applyEdits([{ startUtf16: 3, endUtf16: 3, text: 'd' }]);
    document.undo();
    const before = document.currentRevision;

    document.reloadFromDisk('disk version', { ...disk, digest: 'reloaded' }, { ...meta });

    expect(document.value).toBe('disk version');
    expect(document.dirty).toBe(false);
    expect(document.diskStamp.digest).toBe('reloaded');
    expect(document.currentRevision).toBe(before + 1);
    expect(document.externalRevision).toBe(1);

    // 历史已重置：撤销不会把重载前的内容又翻出来。
    document.undo();
    expect(document.value).toBe('disk version');
  });

  it('only refreshes the disk stamp when reloaded content is unchanged', () => {
    const document = createDocument();
    const revision = document.currentRevision;

    document.reloadFromDisk('abc', { ...disk, digest: 'touched' }, { ...meta });

    expect(document.value).toBe('abc');
    expect(document.currentRevision).toBe(revision);
    expect(document.externalRevision).toBe(0);
    expect(document.diskStamp.digest).toBe('touched');
  });

  it('keeps the disk baseline separate from unsaved edits', () => {
    const document = createDocument();
    document.applyEdits([{ startUtf16: 3, endUtf16: 3, text: 'd' }]);

    expect(document.value).toBe('abcd');
    expect(document.savedValue).toBe('abc');
  });
});
