"use client";

// A crash net around the handwritten board.
//
// The board renders model-authored content. Server-side validation
// (src/lib/whiteboard-schema.ts) is what makes a malformed op impossible, and it
// is the real fix — but it is still an ASSUMPTION, and the failure mode when an
// assumption breaks here is unusually bad: the board's layout math runs inside
// React render, so one bad field takes down the whole subtree it is mounted in.
// In the live tutor room that subtree contains the voice session controls, while
// the Python agent keeps happily narrating a board the browser no longer has.
//
// So the board fails ALONE. The room, the mic, and the conversation survive.

import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
  /** Shown in place of the board. Callers pass localized copy. */
  fallback?: ReactNode;
  /** Bump to retry after a failed render (e.g. when a NEW lesson arrives — a
   *  fresh board deserves a fresh attempt rather than a sticky error). */
  resetKey?: unknown;
}

interface State {
  failed: boolean;
}

export class FigboardErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidUpdate(prev: Props) {
    // A new lesson replaces the content that crashed — let it try again.
    if (this.state.failed && prev.resetKey !== this.props.resetKey)
      this.setState({ failed: false });
  }

  componentDidCatch(error: Error) {
    // Console only: this file is client-side, and the board's content is the
    // student's own material. Never ship it anywhere from here.
    console.error("[figboard] render crashed — board isolated, session kept alive:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      this.props.fallback ?? (
        <div className="flex h-full w-full items-center justify-center p-8 text-center text-sm opacity-60">
          The board couldn&apos;t be drawn — keep going, your tutor is still listening.
        </div>
      )
    );
  }
}
