import iconv from 'iconv-lite';
import type { WriteMeta } from '../../shared/document';
import { encodeEol } from './eol';
export function encodeText(text: string, meta: WriteMeta): Buffer { if (meta.eol === 'mixed-protected') throw new Error('混合换行文档必须先明确转换'); const normalized = encodeEol(text, meta.eol); const codec = meta.encoding === 'utf16be' ? 'utf16-be' : meta.encoding === 'utf16le' ? 'utf16-le' : meta.encoding; const content = iconv.encode(normalized, codec); if (!meta.bom) return content; const prefix = meta.encoding === 'utf8' ? Buffer.from([0xef,0xbb,0xbf]) : meta.encoding === 'utf16le' ? Buffer.from([0xff,0xfe]) : Buffer.from([0xfe,0xff]); return Buffer.concat([prefix, content]); }
