import { describe, expect, it } from 'vitest';
import { decodeBytes, DecodeError } from '../loadFix/codec/decoder';
import { encodeText } from '../loadFix/codec/encoder';

describe('text codec', () => {
  it('preserves UTF-8 BOM and CRLF through decode and encode', () => {
    const original = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('one\r\ntwo\r\n', 'utf8')
    ]);
    const decoded = decodeBytes(original);

    expect(decoded.text).toBe('one\ntwo\n');
    expect(decoded.meta).toEqual({ encoding: 'utf8', bom: true, eol: 'CRLF' });
    expect(encodeText(decoded.text, decoded.meta)).toEqual(original);
  });

  it('rejects malformed UTF-8 instead of silently inserting replacement characters', () => {
    expect(() => decodeBytes(Buffer.from([0x61, 0xc3, 0x28]))).toThrow(DecodeError);
  });

  it('protects mixed line endings and refuses to encode them without conversion', () => {
    const decoded = decodeBytes(Buffer.from('one\r\ntwo\n', 'utf8'));

    expect(decoded.protectedReadonly).toBe(true);
    expect(decoded.meta.eol).toBe('mixed-protected');
    expect(() => encodeText(decoded.text, decoded.meta)).toThrow('必须先明确转换');
  });

  it('round-trips explicit UTF-16BE and GB18030 selections', () => {
    const utf16 = encodeText('你好\n', { encoding: 'utf16be', bom: true, eol: 'LF' });
    const gb = encodeText('中文\n', { encoding: 'gb18030', bom: false, eol: 'LF' });

    expect(decodeBytes(utf16).text).toBe('你好\n');
    expect(decodeBytes(gb, 'gb18030').text).toBe('中文\n');
  });
});
