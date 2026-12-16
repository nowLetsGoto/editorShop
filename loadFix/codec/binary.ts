/**
 * 二进制嗅探：在 decodeBytes 之前判断文件是否可按文本打开。
 * 与 git / 主流编辑器的判据一致：先看 BOM（文本信号），再看 NUL 与常见文件头，
 * 最后用严格 UTF-8 解码兜底。判为二进制时不应进入解码器（否则抛 DecodeError）。
 */

const UTF8_BOM = [0xef, 0xbb, 0xbf];
const UTF16LE_BOM = [0xff, 0xfe];
const UTF16BE_BOM = [0xfe, 0xff];

// 常见二进制文件头；命中任一即判二进制，避免其恰好是合法 UTF-8 时漏判。
const BINARY_SIGNATURES: ReadonlyArray<readonly number[]> = [
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // PNG
  [0xff, 0xd8, 0xff], // JPEG
  [0x47, 0x49, 0x46, 0x38], // GIF
  [0x42, 0x4d], // BMP
  [0x50, 0x4b, 0x03, 0x04], // ZIP / DOCX / XLSX
  [0x1f, 0x8b], // gzip
  [0x7f, 0x45, 0x4c, 0x46], // ELF
  [0x25, 0x50, 0x44, 0x46], // PDF
];

function startsWith(bytes: Buffer, prefix: readonly number[]): boolean {
  if (bytes.length < prefix.length) return false;
  for (let index = 0; index < prefix.length; index += 1) {
    if (bytes[index] !== prefix[index]) return false;
  }
  return true;
}

function hasTextBom(bytes: Buffer): boolean {
  return startsWith(bytes, UTF8_BOM)
    || startsWith(bytes, UTF16LE_BOM)
    || startsWith(bytes, UTF16BE_BOM);
}

/** 扫描前 8KB：NUL 是二进制的强信号，UTF-16 文本本身带 BOM 已被上面排除。 */
function hasNulByte(bytes: Buffer): boolean {
  const sample = bytes.subarray(0, 8192);
  return sample.includes(0);
}

export function isBinaryBytes(bytes: Buffer): boolean {
  if (bytes.length === 0) return false;
  if (hasTextBom(bytes)) return false;
  if (hasNulByte(bytes)) return true;
  if (BINARY_SIGNATURES.some((signature) => startsWith(bytes, signature))) return true;

  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return false;
  } catch {
    return true;
  }
}
