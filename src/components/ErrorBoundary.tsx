import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PlayTogether unexpected UI error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          }}
        >
          <div className="modal-card" style={{ textAlign: 'center', maxWidth: 460 }}>
            <h1 style={{ fontSize: '1.65rem', marginBottom: 10 }}>Bir şeyler ters gitti</h1>
            <p style={{ color: 'var(--ink-500)', fontWeight: 600, marginBottom: 18 }}>
              Beklenmedik bir arayüz hatası oluştu. Sayfayı yenileyerek kaldığın yerden devam edebilirsin.
            </p>
            {this.state.message && (
              <p
                style={{
                  background: 'var(--danger-bg)',
                  color: 'var(--danger-ink)',
                  padding: '8px 12px',
                  borderRadius: 12,
                  fontSize: '0.84rem',
                  fontWeight: 700,
                  marginBottom: 18,
                }}
              >
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Sayfayı Yenile
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
