import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { IconTheme } from '../shared/icon-theme';
import { normalizeManifest } from '../loadFix/icons/theme-loader';
import { resolveIconUrl } from '../preFix/workbench/icon-resolver';

/**
 * 内置主题的完整性守护。
 *
 * 为什么需要这层测试：清单是生成脚本的产物，映射键写错（例如漏了 folder- 前缀）时，
 * 归一器会把「指向不存在定义」的条目静默剔除，界面照常渲染、图标照常显示，
 * 只是全部退回默认图标——功能看起来没坏，分类却全失效。
 * 这类问题只有把真实清单喂进真实解析链才能发现，肉眼看截图会被「有图标」骗过去。
 */
const themeRoot = path.resolve(__dirname, '../public/icon-themes/builtin');

async function loadBuiltinTheme(): Promise<IconTheme> {
  const raw = JSON.parse(await readFile(path.join(themeRoot, 'icon-theme.json'), 'utf8'));
  const normalized = normalizeManifest(raw, { id: 'builtin', directory: themeRoot });
  if (!normalized) throw new Error('内置清单归一失败');
  return { ...normalized, id: 'builtin', source: 'builtin' };
}

describe('内置图标主题完整性', () => {
  it('每个图标定义的 iconPath 都指向真实存在的文件', async () => {
    const theme = await loadBuiltinTheme();

    const missing: string[] = [];
    for (const [key, definition] of Object.entries(theme.definitions)) {
      // url 形如 icon://asset/builtin/icons/ts.svg，取出相对路径部分。
      const relative = definition.url.replace('icon://asset/builtin/', '');
      try {
        await readFile(path.join(themeRoot, relative));
      } catch {
        missing.push(`${key} → ${relative}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it('所有映射表都指向已存在的定义（不允许悬空）', async () => {
    const theme = await loadBuiltinTheme();

    // 归一器会剔除悬空映射，因此这里比对的是「原始清单条目数 vs 归一后条目数」：
    // 少了就说明有键写错了，而不是清单本来就没写。
    const raw = JSON.parse(await readFile(path.join(themeRoot, 'icon-theme.json'), 'utf8'));
    const countRaw = (value: unknown): number => (value && typeof value === 'object' ? Object.keys(value).length : 0);

    expect(Object.keys(theme.folderNames)).toHaveLength(countRaw(raw.folderNames));
    expect(Object.keys(theme.folderNamesExpanded)).toHaveLength(countRaw(raw.folderNamesExpanded));
    expect(Object.keys(theme.fileNames)).toHaveLength(countRaw(raw.fileNames));
    expect(Object.keys(theme.fileExtensions)).toHaveLength(countRaw(raw.fileExtensions));
    expect(Object.keys(theme.languageIds)).toHaveLength(countRaw(raw.languageIds));
  });

  it('常见目录命中专属图标，而不是全部退回默认', async () => {
    const theme = await loadBuiltinTheme();

    // 这一条守的是「漏了 folder- 前缀」那类 bug：映射存在但解析不出专属图标。
    const folders = ['src', 'lib', 'node_modules', 'dist', 'build', 'test', 'tests', '.git'];
    const defaultFolderUrl = theme.defaults.folder ? theme.definitions[theme.defaults.folder]?.url : undefined;
    const resolved = folders.map((name) => resolveIconUrl(theme, { path: `/p/${name}`, kind: 'folder', expanded: false }));

    for (const url of resolved) expect(url).toBeTruthy();
    // 至少要有多个不同的图标，全部相同就意味着映射整体失效。
    expect(new Set(resolved).size).toBeGreaterThan(1);
    // 且不能全都等于默认文件夹图标。
    expect(resolved.filter((url) => url === defaultFolderUrl)).toHaveLength(0);
  });

  it('常见文件命中专属图标，精确名压过扩展名', async () => {
    const theme = await loadBuiltinTheme();

    // package.json 必须是 npm 图标而不是通用 json 图标。
    const packageIcon = resolveIconUrl(theme, { path: '/p/package.json', kind: 'file' });
    const jsonIcon = resolveIconUrl(theme, { path: '/p/other.json', kind: 'file' });
    expect(packageIcon).toBeTruthy();
    expect(packageIcon).not.toBe(jsonIcon);

    // .gitignore 靠精确名命中，而不是被当成扩展名 gitignore。
    const gitignore = resolveIconUrl(theme, { path: '/p/.gitignore', kind: 'file' });
    const plain = resolveIconUrl(theme, { path: '/p/unknown.zzz', kind: 'file' });
    expect(gitignore).toBeTruthy();
    expect(gitignore).not.toBe(plain);
  });

  it('展开态目录给出与收起态不同的图标', async () => {
    const theme = await loadBuiltinTheme();

    const closed = resolveIconUrl(theme, { path: '/p/src', kind: 'folder', expanded: false });
    const opened = resolveIconUrl(theme, { path: '/p/src', kind: 'folder', expanded: true });

    expect(closed).toBeTruthy();
    expect(opened).toBeTruthy();
    expect(opened).not.toBe(closed);
  });
});
