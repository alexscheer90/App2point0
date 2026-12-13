import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

type Props = { children: ReactNode };
type State = { hasError: boolean };

/**
 * Catches a render error on one screen and shows a short message instead.
 *
 * The boundary sits around the page area, so the header and the bottom bar
 * stay usable while a single screen fails.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Mobile MACtion screen failed:", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="p-4">
        <div className="rounded-lg border border-gray-200 bg-white p-5 text-center shadow-sm">
          <p className="font-medium text-gray-900">Something went wrong</p>
          <p className="mt-1 text-sm text-gray-600">
            Mobile MACtion could not show this screen.
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <Button onClick={() => window.location.reload()}>Reload</Button>
            {/* A full page load clears the failed state, so use an anchor here. */}
            <Button asChild variant="outline">
              <a href="/news">Back to news</a>
            </Button>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
