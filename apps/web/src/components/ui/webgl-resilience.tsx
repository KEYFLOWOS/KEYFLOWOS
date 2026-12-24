"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

interface WebGLRecoveryHandlerProps {
  onLost?: () => void;
  onRestored?: () => void;
}

/**
 * Intercepts native WebGL context loss/restore events on mobile background-tab sleep
 * or GPU driver resets so 3D scenes recover gracefully without crashing the workspace.
 */
export function WebGLRecoveryHandler({ onLost, onRestored }: WebGLRecoveryHandlerProps) {
  const { gl, invalidate } = useThree();

  useEffect(() => {
    const canvas = gl.domElement;

    const handleLost = (event: Event) => {
      event.preventDefault();
      onLost?.();
    };

    const handleRestored = () => {
      invalidate();
      onRestored?.();
    };

    canvas.addEventListener("webglcontextlost", handleLost, false);
    canvas.addEventListener("webglcontextrestored", handleRestored, false);
    return () => {
      canvas.removeEventListener("webglcontextlost", handleLost);
      canvas.removeEventListener("webglcontextrestored", handleRestored);
    };
  }, [gl, invalidate, onLost, onRestored]);

  return null;
}
