import { Component, type ReactNode } from 'react';

export default class ErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 32, fontFamily: 'var(--font-sans)' }}>
          <h2>WaveBench 遇到意外错误</h2>
          <p style={{ color: 'var(--text-muted)' }}>{this.state.message}</p>
          <button type="button" className="wb-btn wb-btn-primary" onClick={() => window.location.reload()}>
            重新加载编辑器
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
