import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { EmptyState } from './EmptyState';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** shown instead of the default title */
  title?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** Catches render errors of a subtree and offers "Erneut versuchen". */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (__DEV__) console.error('ErrorBoundary:', error, info.componentStack);
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <View style={styles.container}>
          <EmptyState
            icon="error"
            title={this.props.title ?? 'Etwas ist schiefgelaufen'}
            message={__DEV__ ? this.state.error.message : 'Die Ansicht konnte nicht angezeigt werden.'}
            actionLabel="Erneut versuchen"
            onAction={this.reset}
          />
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center' },
});
