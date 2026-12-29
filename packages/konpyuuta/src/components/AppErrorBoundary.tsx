import { Component, type ReactNode } from 'react'

interface AppErrorBoundaryProps {
  appName: string
  onClose: () => void
  children: ReactNode
}

/** An app failure must leave its window controls and the rest of the desktop usable. */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() { return { failed: true } }

  render() {
    if (!this.state.failed) return this.props.children
    return <div className="lx-app-error" role="alert">
      <p>{this.props.appName} ran into a problem.</p>
      <p>You can retry or close this window.</p>
      <div>
        <button onClick={() => this.setState({ failed: false })}>Retry</button>
        <button onClick={this.props.onClose}>Close window</button>
      </div>
    </div>
  }
}
