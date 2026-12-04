// frontend/src/components/shared/ErrorBoundary.jsx
import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected interface error occurred.'
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary] Caught UI error:', error, errorInfo);
  }

  handleRecover = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F9F9FB] flex items-center justify-center p-6">
          <div className="bg-white rounded-[2rem] border border-slate-200 shadow-xl p-8 max-w-md w-full text-center">
            <div className="w-14 h-14 mx-auto rounded-full bg-rose-50 text-rose-600 flex items-center justify-center text-2xl mb-4">
              ⚠️
            </div>
            <h2 className="text-lg font-bold text-slate-900 mb-2">Screen Recovery</h2>
            <p className="text-sm text-slate-500 mb-4">
              An unexpected UI error occurred. Your saved data is safe.
            </p>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-xs font-mono text-rose-700 break-words mb-6">
              {this.state.errorMessage}
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={this.handleRecover}
                className="flex-1 py-3 rounded-xl text-sm font-bold text-[#2B2640] bg-slate-100 hover:bg-slate-200 transition-colors"
              >
                Try Again
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 py-3 rounded-xl text-sm font-bold text-white bg-[#2B2640] hover:bg-[#3A3356] transition-colors"
              >
                Reload App
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
