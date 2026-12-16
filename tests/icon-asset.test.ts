import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isSafeRelativeAssetPath,
  parseIconUrl,
  resolveAssetWithin,
  toIconUrl
} from '../loadFix/icons/icon-asset';

describe('isSafeRelativeAssetPath', () => {
  it('接受普通相对路径', () => {
    expect(isSafeRelativeAssetPath('icons/typescript.svg')).toBe(true);
    expect(isSafeRelativeAssetPath('a.png')).toBe(true);
  });

  it('拒绝用 .. 逃逸的路径', () => {
    expect(isSafeRelativeAssetPath('../secret.svg')).toBe(false);
    expect(isSafeRelativeAssetPath('icons/../../secret.svg')).toBe(false);
  });

  it('拒绝绝对路径与空路径', () => {
    expect(isSafeRelativeAssetPath('/etc/passwd')).toBe(false);
    expect(isSafeRelativeAssetPath('')).toBe(false);
  });

  it('拒绝反斜杠与空字节', () => {
    // 反斜杠在 Windows 清单里是分隔符，两端语义不同会绕过检查。
    expect(isSafeRelativeAssetPath('icons\\ts.svg')).toBe(false);
    expect(isSafeRelativeAssetPath('icons/ts\0.svg')).toBe(false);
  });
});

describe('toIconUrl', () => {
  it('拼出 icon:// 协议 URL', () => {
    expect(toIconUrl('builtin', 'icons/ts.svg')).toBe('icon://asset/builtin/icons/ts.svg');
  });

  it('逐段编码，保留分隔符', () => {
    // 文件名含空格时只编码该段，/ 不能被编码掉，否则协议解析不回来。
    expect(toIconUrl('my theme', 'icons/a b.svg')).toBe('icon://asset/my%20theme/icons/a%20b.svg');
  });

  it('不安全的路径返回 null', () => {
    expect(toIconUrl('builtin', '../x.svg')).toBeNull();
  });
});

describe('parseIconUrl', () => {
  it('解析回 themeId 与相对路径', () => {
    expect(parseIconUrl('icon://asset/builtin/icons/ts.svg')).toEqual({
      themeId: 'builtin',
      relativePath: 'icons/ts.svg'
    });
  });

  it('主题 id 含大写时不被改写', () => {
    // 主题 id 放在 path 而非 hostname，正是为了让大小写活下来。
    expect(parseIconUrl('icon://asset/MyTheme/icons/x.svg')?.themeId).toBe('MyTheme');
  });

  it('非本协议或 host 不符时返回 null', () => {
    expect(parseIconUrl('app://editor/index.html')).toBeNull();
    expect(parseIconUrl('icon://other/builtin/x.svg')).toBeNull();
    expect(parseIconUrl('不是URL')).toBeNull();
  });

  it('路径里的 .. 被 URL 规范化消耗，退化为查不到的主题', () => {
    // WHATWG URL 在解析阶段就把 .. 折叠掉，所以这里拿不到含 .. 的相对路径：
    // icon://asset/builtin/../etc/passwd.svg 会被规范化成 /etc/passwd.svg，
    // 于是 themeId 变成 'etc'、相对路径变成 'passwd.svg'。
    // 这不构成越权——themeId 必须存在于加载器扫出的主题目录里，'etc' 查不到就直接 404。
    // 真正的越界防线在 resolveAssetWithin（见下面那组用例），这里记录真实行为以免误判。
    expect(parseIconUrl('icon://asset/builtin/../etc/passwd.svg')).toEqual({
      themeId: 'etc',
      relativePath: 'passwd.svg'
    });
  });
});

describe('resolveAssetWithin', () => {
  const root = '/themes/builtin';

  it('放行主题目录内的 SVG/PNG', () => {
    expect(resolveAssetWithin(root, 'icons/ts.svg')).toBe(path.join(root, 'icons/ts.svg'));
    expect(resolveAssetWithin(root, 'a.png')).toBe(path.join(root, 'a.png'));
  });

  it('拒绝越界路径', () => {
    expect(resolveAssetWithin(root, '../other/x.svg')).toBeNull();
    expect(resolveAssetWithin('/themes', 'builtin/../../../etc/x.svg')).toBeNull();
  });

  it('拒绝白名单外的扩展名', () => {
    // 这条通道只送图标，不能变成任意文件读取器。
    expect(resolveAssetWithin(root, 'manifest.json')).toBeNull();
    expect(resolveAssetWithin(root, 'secret.txt')).toBeNull();
  });

  it('拒绝解析结果等于 root 自身', () => {
    expect(resolveAssetWithin(root, '')).toBeNull();
  });
});
