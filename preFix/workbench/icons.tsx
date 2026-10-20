import type { ReactNode } from 'react';

interface IconProps {
  size?: number;
  // 默认与全局一致的 1.4；仅悬停才出现的瞬时动作图标可以微重到 1.5，小尺寸下更扛看。
  strokeWidth?: number;
}

// 图标只画描边，颜色交给 currentColor；可访问名由外层按钮提供，故 svg 自身 aria-hidden。
function Svg({ size = 16, strokeWidth = 1.4, children }: IconProps & { children: ReactNode }): JSX.Element {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function IconPanel({ size }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      <line x1="6" y1="2.5" x2="6" y2="13.5" />
    </Svg>
  );
}

export function IconSearch({ size }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <circle cx="7" cy="7" r="4.5" />
      <line x1="10.5" y1="10.5" x2="14" y2="14" />
    </Svg>
  );
}

export function IconFiles({ size }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M4 1.5h5l3.5 3.5v9.5H4z" />
      <path d="M9 1.5V5h3.5" />
    </Svg>
  );
}

// 标签上的关闭按钮，默认 12px：与 16px 的面板图标同风格，但更小以免压过文字。
export function IconClose({ size = 12 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <line x1="4" y1="4" x2="12" y2="12" />
      <line x1="12" y1="4" x2="4" y2="12" />
    </Svg>
  );
}

// 经典齿轮（8 齿 + 中心圆环）：齿形用极坐标生成后固化成路径，避免手写坐标出错。
export function IconSettings({ size }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M6.31 3.08L6.78 1.11L9.22 1.11L9.69 3.08L10.28 3.33L12.02 2.27L13.73 3.98L12.67 5.72L12.92 6.31L14.89 6.78L14.89 9.22L12.92 9.69L12.67 10.28L13.73 12.02L12.02 13.73L10.28 12.67L9.69 12.92L9.22 14.89L6.78 14.89L6.31 12.92L5.72 12.67L3.98 13.73L2.27 12.02L3.33 10.28L3.08 9.69L1.11 9.22L1.11 6.78L3.08 6.31L3.33 5.72L2.27 3.98L3.98 2.27L5.72 3.33Z" />
      <circle cx="8" cy="8" r="2.4" />
    </Svg>
  );
}

// 面板标题栏的「新建 / 更多」动作：加号与横杠共用同一套画布与线宽，
// 只是去掉其中一条线。以前这两个位置用文字字形（+ 与 ⌄），
// 不同字形的基线/字形高度不一致，排在同一行会上下错位；
// 换成同构 SVG 后由 16×16 画布保证几何中心重合。
export function IconPlus({ size = 14, strokeWidth = 1.4 }: IconProps): JSX.Element {
  return (
    <Svg size={size} strokeWidth={strokeWidth}>
      <line x1="8" y1="3" x2="8" y2="13" />
      <line x1="3" y1="8" x2="13" y2="8" />
    </Svg>
  );
}

export function IconMinus({ size = 14, strokeWidth = 1.4 }: IconProps): JSX.Element {
  return (
    <Svg size={size} strokeWidth={strokeWidth}>
      <line x1="3" y1="8" x2="13" y2="8" />
    </Svg>
  );
}

// 子菜单指示：比面板图标更小，避免在菜单行里显得笨重。
export function IconChevronRight({ size = 12 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M6 3.5L10.5 8L6 12.5" />
    </Svg>
  );
}

// 终端：一个窗口 + 提示符「>_」。
export function IconTerminal({ size = 14 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
      <path d="M4.5 6.2L6.6 8L4.5 9.8" />
      <line x1="8.6" y1="10" x2="11.5" y2="10" />
    </Svg>
  );
}

// 拆分：左右两栏（分割线居中，与 IconPanel 的偏心分割线区分开）。
// 2026-10-19：用户反馈悬停图标偏小 → 字号 17→20，字形在画布内拉高
// （9→11 单位）。原 13×9 横扁造型在 27px 行高里显得只有一丁点。
export function IconSplit({ size = 20 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
      <line x1="8" y1="2.5" x2="8" y2="13.5" />
    </Svg>
  );
}

// 关闭（销毁 PTY 会话）：垃圾桶。提手拉高、桶身收成梯形并加两条内筋，
// 墨迹占满画布（约 10.7 × 12.6），17px 小尺寸下仍读作「桶」而不是一团细线。
// 盖沿墨迹左右各到 1.5，与终端图标（rect 1.5–14.5）对齐：
// 行内 padding 两边都是 8px，字形留白不一致会让右边视觉上更松。
// 2026-10-19：用户反馈悬停图标偏小 → 字号 17→20。
export function IconTrash({ size = 20, strokeWidth = 1.5 }: IconProps): JSX.Element {
  return (
    <Svg size={size} strokeWidth={strokeWidth}>
      <path d="M6.2 4.3V2.4h3.6v1.9" />
      <path d="M2.25 4.3h11.5" />
      <path d="M4.6 4.3l.75 9.2h5.3l.75-9.2" />
      <path d="M6.7 6.4v5.1" />
      <path d="M9.3 6.4v5.1" />
    </Svg>
  );
}
