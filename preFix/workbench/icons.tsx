import type { ReactNode } from 'react';

interface IconProps {
  size?: number;
  // 默认与全局一致的 1.4；仅悬停才出现的瞬时动作图标可以微重到 1.5，小尺寸下更扛看。
  strokeWidth?: number;
  // 十字/横杠类图标的墨迹内缩量（viewBox 单位）。默认 3 留出常规呼吸感；
  // 需要与实心文件图标（墨迹约 14）在视觉上等大时传更小的值把墨迹撑开。
  inset?: number;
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

// 「新建文件」：文档轮廓（右下留白）+ 加号；加号放在右下角与图标主体错开。
export function IconNewFile({ size = 14 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M3.5 1.8h5.1l3.2 3.2v4.2" />
      <path d="M3.5 1.8v12.4h5" />
      <path d="M8.4 1.8v3.4h3.4" />
      <path d="M11.8 9.3v4.4M9.6 11.5h4.4" />
    </Svg>
  );
}

// 「新建文件夹」：文件夹轮廓 + 居中加号（与 IconNewFile 的文档轮廓区分开）。
export function IconNewFolder({ size = 14 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M1.8 4.1c0-.5.4-.9.9-.9h3.2l1.4 1.4h5.9c.5 0 .9.4.9.9v6.8c0 .5-.4.9-.9.9H2.7c-.5 0-.9-.4-.9-.9z" />
      <path d="M8 8v3.2M6.4 9.6h3.2" />
    </Svg>
  );
}

// 「折叠所有文件夹」：上下两个向内的箭头夹住中轴，语义是收拢而非关闭。
export function IconCollapseFolders({ size = 14 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M4.4 2.8L8 6.1l3.6-3.3" />
      <path d="M4.4 13.2L8 9.9l3.6 3.3" />
      <line x1="3" y1="8" x2="13" y2="8" />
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

// 通用设置：两条带旋钮的横轨。旧版是三条轨道 + 小圆点，15px 下三线两点的间距不足 3px，
// 糊成一条灰线读不出「可调」；改成两条轨道 + 实心旋钮后，每个旋钮直径 4.4px，
// 与 IconModel / IconAgent 的墨迹量级一致，侧栏里一眼能分出彼此。
export function IconSliders({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <line x1="1.8" y1="5.3" x2="14.2" y2="5.3" />
      <line x1="1.8" y1="10.7" x2="14.2" y2="10.7" />
      <circle cx="10.3" cy="5.3" r="2.2" fill="currentColor" stroke="none" />
      <circle cx="5.7" cy="10.7" r="2.2" fill="currentColor" stroke="none" />
    </Svg>
  );
}

// 只是去掉其中一条线。以前这两个位置用文字字形（+ 与 ⌄），
// 不同字形的基线/字形高度不一致，排在同一行会上下错位；
// 换成同构 SVG 后由 16×16 画布保证几何中心重合。
export function IconPlus({ size = 14, strokeWidth = 1.4, inset = 3 }: IconProps): JSX.Element {
  const end = 16 - inset;
  return (
    <Svg size={size} strokeWidth={strokeWidth}>
      <line x1="8" y1={inset} x2="8" y2={end} />
      <line x1={inset} y1="8" x2={end} y2="8" />
    </Svg>
  );
}

export function IconMinus({ size = 14, strokeWidth = 1.4, inset = 3 }: IconProps): JSX.Element {
  const end = 16 - inset;
  return (
    <Svg size={size} strokeWidth={strokeWidth}>
      <line x1={inset} y1="8" x2={end} y2="8" />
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

// 拆分：左右两栏，分割线居中。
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

// 源代码管理：分支图（两个提交节点 + 一条分叉线）。
export function IconSourceControl({ size = 16 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <circle cx="4.5" cy="3.5" r="1.7" />
      <circle cx="4.5" cy="12.5" r="1.7" />
      <circle cx="11.5" cy="6.2" r="1.7" />
      <path d="M4.5 5.2v5.6" />
      <path d="M11.5 7.9c0 2-2.4 3-5.3 3.5" />
    </Svg>
  );
}

// 刷新：开口圆弧 + 箭头，用于 Git 面板手动同步状态。
export function IconRefresh({ size = 14 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M12.6 8a4.6 4.6 0 1 1-1.35-3.25" />
      <path d="M12.7 2.6v3.1h-3.1" />
    </Svg>
  );
}

// 打开改动并定位：箭头指向一条竖线（「跳到那一处」）。
// 与 IconRefresh 区分：这里没有弧线，避免在 16px 下两个图标糊成同一个。
// 墨迹铺到 2.0–14.0 / 1.7–14.3（12.0×12.6，几何中心即画布中心），与左侧文件类型图标
// （约 10.7×14.2）等大；之前只铺到 10.2×10.4，放在同一个 24px 按钮里明显比左边的实心文件图标小一圈。
export function IconGotoChange({ size = 16 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M2.7 2.4v11.2" />
      <path d="M2.7 8h9.2" />
      <path d="M9.6 4.6 13.3 8 9.6 11.4" />
    </Svg>
  );
}

// 撤回改动：逆时针的回退箭头。与 IconRefresh（顺时针）方向相反，
// 一眼能分出「重新读状态」和「把文件退回上一次提交」。
// 墨迹约 11.9×12.9：回退箭头的圆弧本身已是整圆，与定位图标同处一个体量区间。
export function IconDiscard({ size = 16 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M3.2 8a5.2 5.2 0 1 0 1.5-3.6" />
      <path d="M3.1 1.8v3.6h3.6" />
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

/* ---------- 设置页：分类导航图标 ---------- */

// 模型：六边形晶格剖面。用立体剖面而不是「芯片」方框，
// 是因为侧栏里 IconFiles / IconTerminal 已经是方框造型，再加方框会读不出区别。
export function IconModel({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M8 1.6l5.3 3.1v6.6L8 14.4 2.7 11.3V4.8z" />
      <path d="M2.7 4.8L8 7.9l5.3-3.1" />
      <path d="M8 7.9v6.5" />
    </Svg>
  );
}

// 智能体：机器人头部（与模型晶格区分开），天线朝上。
export function IconAgent({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <rect x="3" y="5.6" width="10" height="7.6" rx="2.4" />
      <path d="M8 5.6V3.4" />
      <circle cx="8" cy="2.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="6.1" cy="9.2" r="0.95" fill="currentColor" stroke="none" />
      <circle cx="9.9" cy="9.2" r="0.95" fill="currentColor" stroke="none" />
    </Svg>
  );
}

// 通用：两条滑块横轨（原有造型，作为「偏好」的默认语义）。
export function IconMobile({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <rect x="4.4" y="1.6" width="7.2" height="12.8" rx="1.8" />
      <path d="M6.9 12.4h2.2" />
    </Svg>
  );
}

// 终端之外的「运行环境」：窗口 + 提示符已在 IconTerminal 用过，
// 这里改用「立方体 + 端口」，语义是环境/容器而不是命令行。
export function IconRuntime({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <rect x="1.8" y="2.4" width="12.4" height="11.2" rx="1.9" />
      <path d="M1.8 5.6h12.4" />
      <path d="M5.2 8.4l1.7 1.6-1.7 1.6" />
      <path d="M8.6 11.6h2.6" />
    </Svg>
  );
}

// 权限审批：盾牌 + 对勾。
export function IconShield({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M8 1.6l5 1.9v4.1c0 3.2-2.1 5.7-5 6.8-2.9-1.1-5-3.6-5-6.8V3.5z" />
      <path d="M5.9 7.9l1.5 1.5 2.8-3" />
    </Svg>
  );
}

/* ---------- 设置页：模型表格与对话框 ---------- */

// 星标：设为默认模型。实心变体用于「已是默认」，两者共用同一路径以保证切换时不跳动。
const STAR_PATH = 'M8 1.9l1.85 3.9 4.15.6-3 3 .7 4.2L8 11.6l-3.7 2 .7-4.2-3-3 4.15-.6z';

export function IconStar({ size = 15, filled = false }: IconProps & { filled?: boolean }): JSX.Element {
  return (
    <Svg size={size}>
      <path d={STAR_PATH} fill={filled ? 'currentColor' : 'none'} />
    </Svg>
  );
}

// 三点「更多」：实心圆点，不用描边，小尺寸下不会糊成一条。
export function IconMore({ size = 15 }: IconProps): JSX.Element {
  return (
    <Svg size={size}>
      <circle cx="3.4" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="8" cy="8" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12.6" cy="8" r="1.15" fill="currentColor" stroke="none" />
    </Svg>
  );
}

// 勾选标记：视图菜单里表示该分区当前可见。
export function IconCheck({ size = 12 }: IconProps): JSX.Element {
  return (
    <Svg size={size} strokeWidth={1.6}>
      <path d="M3.2 8.4L6.6 11.6L12.8 4.8" />
    </Svg>
  );
}

// 服务商字形：只画极简几何标识，不使用各家注册图形，避免商标问题。
export function IconVendor({ id, size = 14 }: IconProps & { id: string }): JSX.Element {
  switch (id) {
    case 'trae':
      // 内置：四角星（「预置」语义），与不可删除的定位一致。
      return (
        <Svg size={size}>
          <path d="M8 1.5c.5 3.6 2.4 5.5 6 6-3.6.5-5.5 2.4-6 6-.5-3.6-2.4-5.5-6-6 3.6-.5 5.5-2.4 6-6z" fill="currentColor" stroke="none" />
        </Svg>
      );
    case 'openai':
      // 交织的六向线条，抽象成「多路汇聚」。
      return (
        <Svg size={size}>
          <path d="M8 1.8v12.4M2.6 4.9l10.8 6.2M13.4 4.9L2.6 11.1" />
        </Svg>
      );
    case 'anthropic':
      return (
        <Svg size={size}>
          <path d="M8 2.2l4.6 11.6M8 2.2L3.4 13.8M5.3 9.9h5.4" />
        </Svg>
      );
    case 'deepseek':
      // 双层水波：与「深度」语义呼应，也和 OpenAI 的直线区分开。
      return (
        <Svg size={size}>
          <path d="M1.8 6.2c1.5 0 1.5-1.4 3.1-1.4s1.5 1.4 3.1 1.4 1.5-1.4 3.1-1.4 1.4 1.4 3.1 1.4" />
          <path d="M1.8 10.4c1.5 0 1.5-1.4 3.1-1.4s1.5 1.4 3.1 1.4 1.5-1.4 3.1-1.4 1.4 1.4 3.1 1.4" />
        </Svg>
      );
    default:
      // 自定义端点：尖括号包裹，表示「自己填的东西」。
      return (
        <Svg size={size}>
          <path d="M5.6 4.8L2.4 8l3.2 3.2" />
          <path d="M10.4 4.8L13.6 8l-3.2 3.2" />
        </Svg>
      );
  }
}

// 眼睛 / 划掉的眼睛：API Key 输入框的显隐切换。
export function IconEye({ size = 14, off = false }: IconProps & { off?: boolean }): JSX.Element {
  return (
    <Svg size={size}>
      <path d="M1.5 8S3.9 3.6 8 3.6 14.5 8 14.5 8 12.1 12.4 8 12.4 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" />
      {off && <path d="M2.4 2.4l11.2 11.2" />}
    </Svg>
  );
}
