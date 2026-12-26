import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ErrorPage } from '../pages/ErrorPage';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  correlationId: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    correlationId: '',
  };

  static getDerivedStateFromError(): State {
    const id =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID().slice(0, 8).toUpperCase()
        : 'ERR-500';
    return { hasError: true, correlationId: `PRY-${id}` };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('ErrorBoundary caught:', error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorPage
          code="500"
          correlationId={this.state.correlationId}
          onRetry={() => this.setState({ hasError: false, correlationId: '' })}
        />
      );
    }
    return this.props.children;
  }
}
