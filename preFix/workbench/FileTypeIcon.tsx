import { fileIconColor } from './file-icon';

// 文件类型图标：一张带折角的纸 + 按类型着色的描边/浅底。
// 16px 下再塞字形细节会糊成一团，所以只用颜色区分类型（与 seti 图标的做法一致），
// 形状保持统一的「文件」语义，扫列表时不会因为图标形状各异反而更乱。
export function FileTypeIcon({ path, size = 16 }: { path: string; size?: number }): JSX.Element {
  const color = fileIconColor(path);
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M3.5 1.5h5.6L13 5.4v9.1H3.5z"
        fill={color}
        fillOpacity="0.18"
        stroke={color}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M9.1 1.6v3.8H13"
        fill="none"
        stroke={color}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}
