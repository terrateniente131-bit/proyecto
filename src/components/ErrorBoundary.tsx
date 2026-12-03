import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Ocurrió un error inesperado en la aplicación.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('ErrorBoundary capturó un error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      if (friendly.startsWith('{') && friendly.includes('Missing or insufficient permissions')) {
        friendly =
          'No tienes permisos suficientes para completar esta operación en la base de datos. Verifica tu sesión e intenta nuevamente.';
      }
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F7F8F7] p-6">
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 text-center shadow-sm">
            <h1 className="font-display text-xl font-bold text-stone-950">
              Ocurrió un inconveniente
            </h1>
            <p className="mt-2 text-sm text-stone-600">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              Recargar Pukllay Sport
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
