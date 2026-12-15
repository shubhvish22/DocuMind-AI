import { Component } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

/**
 * Production React Error Boundary preventing unhandled UI errors
 * from rendering a blank screen.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "An unexpected interface error occurred."
    };
  }

  componentDidCatch(error, errorInfo) {
    console.error("DocuMind UI ErrorBoundary caught:", error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: "" });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/90 p-6 text-center shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle size={24} />
            </div>
            <h1 className="text-lg font-bold text-zinc-100">
              Something went wrong
            </h1>
            <p className="text-xs text-zinc-400 mt-2 leading-relaxed">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={this.handleReset}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition"
            >
              <RotateCcw size={14} />
              <span>Reload DocuMind AI</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
