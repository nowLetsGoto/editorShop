import { describe, expect, it } from 'vitest';
import { buildSearchPath, toExtensionSummary, toSearchResult } from '../loadFix/extensions/registry-client';

describe('Open VSX 查询构造', () => {
  it('带上查询、分页与排序参数', () => {
    const path = buildSearchPath({ query: 'git lens', size: 30, offset: 60 });
    const params = new URLSearchParams(path.split('?')[1]);

    expect(path.startsWith('/api/-/search?')).toBe(true);
    expect(params.get('query')).toBe('git lens');
    expect(params.get('size')).toBe('30');
    expect(params.get('offset')).toBe('60');
    expect(params.get('sortBy')).toBe('relevance');
    expect(params.get('sortOrder')).toBe('desc');
  });
});

describe('Open VSX 条目映射', () => {
  it('把市场条目收窄成摘要', () => {
    const summary = toExtensionSummary({
      namespace: 'vscode', name: 'git', version: '1.2.3', displayName: 'Git',
      description: 'Git 集成', downloadCount: 1234, averageRating: 4.5,
      files: { icon: 'https://open-vsx.org/icon.png', download: 'https://open-vsx.org/x.vsix' }
    });

    expect(summary).toMatchObject({
      id: 'vscode.git', displayName: 'Git', publisher: 'vscode', version: '1.2.3',
      downloads: 1234, rating: 4.5
    });
  });

  it('缺少 namespace/name/version 的条目不进入结果', () => {
    expect(toExtensionSummary({ name: 'x', version: '1.0.0' })).toBeUndefined();
    expect(toExtensionSummary({ namespace: 'a', version: '1.0.0' })).toBeUndefined();
    expect(toExtensionSummary({ namespace: 'a', name: 'b' })).toBeUndefined();
  });

  it('只接受 https 的图标与下载地址', () => {
    const summary = toExtensionSummary({
      namespace: 'a', name: 'b', version: '1.0.0',
      files: { icon: 'file:///etc/passwd', download: 'http://example.com/x.vsix' }
    });

    expect(summary?.iconUrl).toBeUndefined();
    expect(summary?.downloadUrl).toBeUndefined();
  });

  it('字段缺失时给出安全默认值', () => {
    const summary = toExtensionSummary({ namespace: 'a', name: 'b', version: '1.0.0' });

    expect(summary).toMatchObject({ displayName: 'b', description: '', downloads: 0, rating: 0 });
  });

  it('结果集过滤无效条目并保留总数', () => {
    const result = toSearchResult(
      { totalSize: 99, offset: 0, extensions: [{ namespace: 'a', name: 'b', version: '1.0.0' }, { name: 'bad' }] },
      { query: '', size: 30, offset: 0 }
    );

    expect(result.items).toHaveLength(1);
    expect(result.totalSize).toBe(99);
  });

  it('远端结构异常时不抛错', () => {
    expect(toSearchResult({}, { query: 'x', size: 30, offset: 0 })).toEqual({ items: [], totalSize: 0, offset: 0 });
  });
});

describe('扩展搜索参数校验', () => {
  it('允许空查询（Open VSX 空查询返回热门列表）', async () => {
    const { validateExtensionSearchRequest } = await import('../loadFix/ipc/validators');
    expect(() => validateExtensionSearchRequest({ query: '', size: 30, offset: 0 })).not.toThrow();
  });

  it('拒绝超长关键词与越界分页', async () => {
    const { validateExtensionSearchRequest } = await import('../loadFix/ipc/validators');
    expect(() => validateExtensionSearchRequest({ query: 'x'.repeat(201), size: 30, offset: 0 })).toThrow();
    expect(() => validateExtensionSearchRequest({ query: 'git', size: 0, offset: 0 })).toThrow();
    expect(() => validateExtensionSearchRequest({ query: 'git', size: 30, offset: -1 })).toThrow();
  });
});

describe('按插件名包含过滤', () => {
  const items = [
    { id: 'redhat.java', displayName: 'Language Support for Java(TM) by Red Hat' },
    { id: 'ms-python.python', displayName: 'Python' },
    { id: 'pyrefly.pyrefly', displayName: 'Pyrefly - Python Language Tooling' }
  ];

  it('只保留插件名包含关键词的条目', async () => {
    const { filterByName } = await import('../preFix/extensions/market-catalog');
    expect(filterByName(items, 'java').map((item) => item.id)).toEqual(['redhat.java']);
    expect(filterByName(items, 'py').map((item) => item.id)).toEqual(['ms-python.python', 'pyrefly.pyrefly']);
  });

  it('空查询与大小写不改变结果', async () => {
    const { filterByName } = await import('../preFix/extensions/market-catalog');
    expect(filterByName(items, '   ')).toHaveLength(3);
    expect(filterByName(items, 'JAVA').map((item) => item.id)).toEqual(['redhat.java']);
  });
});
