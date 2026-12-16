/**
 * 图标主题契约：主进程解析清单、渲染层解析图标，两侧共享同一份形状定义。
 *
 * 字段命名刻意对齐 VS Code 的 iconTheme 可读子集，目的是让现成主题（Material Icon Theme 等）
 * 无需改造即可投放。这里只保留本编辑器真正消费的字段——多声明一个没人读的字段，
 * 就会诱使下次实现去猜它的语义。
 */

/** 主题来源：决定资源目录的 root，其余流程完全一致。 */
export type IconThemeSource = 'user' | 'builtin';

/** 一个主题的元信息，用于设置页下拉与切换，不含具体图标数据。 */
export interface IconThemeSummary {
  id: string;
  /** 清单里的 name，缺失时由目录名兜底，因此必然非空。 */
  name: string;
  source: IconThemeSource;
}

/** 图标定义：一条清单项最终被归一成可请求的绝对 URL。 */
export interface IconThemeDefinition {
  /** 已拼接为 icon:// 协议的完整 URL；渲染层不需要知道磁盘布局。 */
  url: string;
}

/**
 * 归一后的主题：所有映射表都已补齐（不会出现 undefined），
 * 因此解析侧不必到处判空，只有「查不到」这一种情形，由回退链处理。
 */
export interface IconTheme extends IconThemeSummary {
  definitions: Readonly<Record<string, IconThemeDefinition>>;
  /** 完整文件名精确匹配，优先级最高（package.json、Dockerfile、.gitignore）。 */
  fileNames: Readonly<Record<string, string>>;
  /** 最后一段扩展名（不含点），大小写已归一为小写。 */
  fileExtensions: Readonly<Record<string, string>>;
  /** 语言 id 兜底；由调用方用现有 languageFor() 提供。 */
  languageIds: Readonly<Record<string, string>>;
  /** 目录名精确匹配，收起态。 */
  folderNames: Readonly<Record<string, string>>;
  /** 目录名精确匹配，展开态。没有单独定义时回落 folderNames。 */
  folderNamesExpanded: Readonly<Record<string, string>>;
  /** 包内通用默认：文件 / 目录收起 / 目录展开。任一缺失都走内置矢量回退。 */
  defaults: {
    file?: string;
    folder?: string;
    folderExpanded?: string;
  };
}

/** 一次图标查询：渲染层只描述「这是什么」，不关心主题内部结构。 */
export interface IconQuery {
  /** 文件用绝对路径或仓库相对路径均可，只取 basename 与扩展名。 */
  path: string;
  /** 目录必须显式声明，因为目录名的「扩展名」没有意义。 */
  kind: 'file' | 'folder';
  /** 仅 kind='folder' 时有意义：决定用 folderNames 还是 folderNamesExpanded。 */
  expanded?: boolean;
}

/** 找不到主题或主题损坏时的兜底 id。 */
export const DEFAULT_ICON_THEME_ID = 'builtin';
