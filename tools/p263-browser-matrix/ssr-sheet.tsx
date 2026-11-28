import React, { useLayoutEffect, useRef } from "react";
import { SideSheet } from "@/app/app/commerce/components/side-sheet";
export function SsrSheet() {
  return (
    <div>
      <button id="ssr-opener">Opener</button>
      <SideSheet open onClose={() => {}} title="SSR Sheet" footer={<button>SSR Save</button>}>
        <input placeholder="SSR field" />
        <SsrProbe />
      </SideSheet>
    </div>
  );
}
function SsrProbe() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => { (globalThis as any).__ssrProbe = !!ref.current && ref.current.isConnected; }, []);
  return <span ref={ref}>probe</span>;
}
