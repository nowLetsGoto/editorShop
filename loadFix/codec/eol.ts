import type { Eol } from '../../shared/document';
export function detectEol(text: string): Eol { const hasLf = /(^|[^\r])\n/.test(text); const hasCrLf = /\r\n/.test(text); const hasCr = /\r(?!\n)/.test(text); if (hasCr || (hasLf && hasCrLf)) return 'mixed-protected'; return hasCrLf ? 'CRLF' : 'LF'; }
export function normalizeEol(text: string): string { return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'); }
export function encodeEol(text: string, eol: Eol): string { if (eol === 'CRLF') return normalizeEol(text).replace(/\n/g, '\r\n'); return normalizeEol(text); }
