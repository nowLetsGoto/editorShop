import type { DocumentController } from '../core/document-controller';
import * as stylex from '@stylexjs/stylex';
import { styles } from '../styles/workbench.stylex';
export function StatusBar({ document }: { document: DocumentController | undefined }): JSX.Element { return <div {...stylex.props(styles.status)}><span>{document?.uri ?? '未打开文档'}</span><span>{document?.meta.encoding ?? 'utf8'}</span><span>{document?.meta.eol ?? 'LF'}</span><span>{document?.dirty ? '未保存' : '已保存'}</span></div>; }
