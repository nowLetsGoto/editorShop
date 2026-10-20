// 全局重置先于任何组件样式载入：见 styles/global.css 顶部说明。
import './styles/global.css';
import React from 'react';
import type { ReactElement } from 'react';
import { createRoot } from 'react-dom/client';

declare global {
  namespace JSX {
    type Element = ReactElement;
  }
}
import { App } from './App';
import { configureMonacoWorkers } from './editor/monaco-workers';
configureMonacoWorkers();
createRoot(document.getElementById('root') as HTMLElement).render(<React.StrictMode><App /></React.StrictMode>);
