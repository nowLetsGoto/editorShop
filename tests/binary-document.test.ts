import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { isBinaryBytes } from '../loadFix/codec/binary';
import { FileService } from '../loadFix/services/file-service';
import { encodeText } from '../loadFix/codec/encoder';
import { DocumentController } from '../preFix/core/document-controller';
import { zhT } from '../preFix/i18n/translate';
import type { DiskStamp, WriteMeta } from '../shared/document';

let root: string | undefined;

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
  root = undefined;
});

describe('binary sniffing', () => {
  it('detects PNG signature and NUL bytes as binary', () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0]);
    expect(isBinaryBytes(png)).toBe(true);
    expect(isBinaryBytes(Buffer.from([0x61, 0x00, 0x62]))).toBe(true);
  });

  it('treats empty and ordinary text as non-binary', () => {
    expect(isBinaryBytes(Buffer.alloc(0))).toBe(false);
    expect(isBinaryBytes(Buffer.from('hello 世界\n', 'utf8'))).toBe(false);
  });

  it('does not misclassify BOM text (including UTF-16 with NUL bytes) as binary', () => {
    expect(isBinaryBytes(encodeText('你好\n', { encoding: 'utf16le', bom: true, eol: 'LF' }))).toBe(false);
    expect(isBinaryBytes(encodeText('hello', { encoding: 'utf8', bom: true, eol: 'LF' }))).toBe(false);
  });

  it('classifies malformed UTF-8 without BOM as binary', () => {
    expect(isBinaryBytes(Buffer.from([0x61, 0xc3, 0x28]))).toBe(true);
  });
});

describe('FileService.open binary result', () => {
  it('returns mode=binary with empty text instead of throwing on a PNG', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'editor-binary-'));
    const image = path.join(root, 'image.png');
    await writeFile(image, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 1, 2, 3]));

    const result = await new FileService().open('doc-binary', image);

    expect(result.mode).toBe('binary');
    expect(result.text).toBe('');
    expect(result.meta).toEqual({ encoding: 'utf8', bom: false, eol: 'LF' });
    expect(result.disk.exists).toBe(true);
  });

  it('keeps editable mode for ordinary text', async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'editor-text-'));
    const textFile = path.join(root, 'note.txt');
    await writeFile(textFile, 'hello\n', 'utf8');

    const result = await new FileService().open('doc-text', textFile);

    expect(result.mode).toBe('editable');
    expect(result.text).toBe('hello\n');
  });
});

describe('binary DocumentController', () => {
  const meta: WriteMeta = { encoding: 'utf8', bom: false, eol: 'LF' };
  const disk: DiskStamp = { exists: true, size: 0, digest: 'x' };

  function binaryDocument(): DocumentController {
    return new DocumentController('doc-1', '/workspace/image.png', '', { ...meta }, { ...disk }, 'binary', zhT);
  }

  it('is read-only, reports binary, and refuses edits', () => {
    const document = binaryDocument();
    expect(document.readOnly).toBe(true);
    expect(document.isBinary).toBe(true);
    expect(document.dirty).toBe(false);
    expect(() => document.applyEdits([{ startUtf16: 0, endUtf16: 0, text: 'x' }])).toThrow('二进制文件不可编辑');
    expect(document.dirty).toBe(false);
  });
});
