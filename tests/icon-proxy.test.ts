import { describe, expect, it } from 'vitest';
import { isAllowedIconUrl, sniffImageMime } from '../loadFix/extensions/icon-proxy';

describe('图标地址白名单', () => {
  it('只放行市场域名的 https 地址', () => {
    expect(isAllowedIconUrl('https://open-vsx.org/api/x/y/file/icon.png')).toBe(true);
    expect(isAllowedIconUrl('https://openvsx.eclipsecontent.org/x/y/icon.png')).toBe(true);
  });

  it('拒绝 http、非白名单域名与非法地址', () => {
    expect(isAllowedIconUrl('http://open-vsx.org/x/icon.png')).toBe(false);
    expect(isAllowedIconUrl('https://evil.example.com/icon.png')).toBe(false);
    expect(isAllowedIconUrl('不是地址')).toBe(false);
  });
});

describe('图标类型嗅探', () => {
  it('按魔数识别常见图片格式', () => {
    expect(sniffImageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))).toBe('image/png');
    expect(sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageMime(Buffer.from('GIF89a', 'latin1'))).toBe('image/gif');
    expect(sniffImageMime(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('image/webp');
  });

  it('识别带 XML 声明与注释的 SVG', () => {
    expect(sniffImageMime(Buffer.from('<?xml version="1.0"?><!-- logo --><svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('image/svg+xml');
    expect(sniffImageMime(Buffer.from('<svg width="16"/>'))).toBe('image/svg+xml');
  });

  it('非图片内容一律拒绝（防止把任意二进制当图标）', () => {
    expect(sniffImageMime(Buffer.from('<html><body>oops</body></html>'))).toBeUndefined();
    expect(sniffImageMime(Buffer.from('PK\u0003\u0004', 'latin1'))).toBeUndefined();
    expect(sniffImageMime(Buffer.alloc(0))).toBeUndefined();
  });
});
