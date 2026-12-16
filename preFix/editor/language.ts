import { languageIdForPath } from '../../shared/language-id';

// 语言识别只走内置映射：扩展曾可注册自定义语言，扩展体系删除后不再有这层覆盖。
// 抽成独立模块是因为「主编辑器」和「只读差异视图」都要用它：
// 复制一份映射表迟早会漂移成两套高亮。
export function languageFor(uri: string): string {
  return languageIdForPath(uri);
}
