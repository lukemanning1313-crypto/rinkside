import { Component } from 'react';
import type { ReactNode } from 'react';

/** If a screen ever breaks mid-practice, say so plainly and offer the way back. Nothing saved is touched. */
export class Crash extends Component<{ children: ReactNode }, { broke: boolean }> {
  state = { broke: false };
  static getDerivedStateFromError() { return { broke: true }; }
  render() {
    if (!this.state.broke) return this.props.children;
    return (
      <div className="page crash">
        <h1>That screen broke.</h1>
        <p>Your practices and drills are still saved on this device.</p>
        <div className="row-actions">
          <button className="btn btn-primary btn-big" onClick={() => location.reload()}>Try again</button>
          <button className="btn btn-big" onClick={() => { location.hash = '#/plans'; location.reload(); }}>Back to practices</button>
        </div>
      </div>
    );
  }
}
