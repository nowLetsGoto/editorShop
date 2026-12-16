/**
 * 设置页签的虚拟 uri：不指向磁盘，只在标签栏占一个位置。
 * 与 diff 的虚拟 uri 一样不进入文档注册表，避免被保存/监视逻辑当成真实文件。
 */
export const SETTINGS_URI = 'settings://page';
