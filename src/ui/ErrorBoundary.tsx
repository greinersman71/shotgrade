import { Component, type ReactNode } from 'react'

/**
 * Keeps one part of the app that can't be drawn from blanking the rest: shows the fallback in its
 * place (nothing by default). Give it a `key` that changes with what's inside, so it tries again.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children
  }
}
