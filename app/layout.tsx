import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'WaveBench v0.4.0 - 可视化时序图编辑器',
  description: '支持多行波形、周期、延时、数据格合并、Cursor 标尺和鼠标拖动编辑的数字时序图工具。',
  openGraph: {
    title: 'WaveBench v0.4.0 可视化时序图编辑器',
    description: '周期 · 延时 · 拖动 · 数据格合并 · Cursor 标尺',
  },
  twitter: {
    card: 'summary',
    title: 'WaveBench v0.4.0 可视化时序图编辑器',
    description: '周期 · 延时 · 拖动 · 数据格合并 · Cursor 标尺',
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
