"use client";

import { Component, type ReactNode } from "react";

interface Safe3DBoundaryProps {
  fallback?: ReactNode;
  children: ReactNode;
}

interface Safe3DBoundaryState {
  hasError: boolean;
}

/**
 * Isolates WebGL / React Three Fiber / Drei portal errors so a 3D context loss
 * or rapid route unmount can NEVER crash the surrounding workspace or sign a user out.
 */
export class Safe3DBoundary extends Component<Safe3DBoundaryProps, Safe3DBoundaryState> {
  state: Safe3DBoundaryState = { hasError: false };

  static getDerivedStateFromError(): Safe3DBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Intentionally contained inside the 3D viewport boundary.
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
