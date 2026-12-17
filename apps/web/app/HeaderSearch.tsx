"use client";

import { useEffect, useRef, useState } from "react";
import ContractSearch from "./ContractSearch";

/** Compact CA finder in the top chrome — expands on click. */
export default function HeaderSearch({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className={`header-search ${className}${open ? " header-search-open" : ""}`} ref={rootRef}>
      {!open ? (
        <button
          type="button"
          className="header-search-trigger"
          aria-label="Search by contract address"
          onClick={() => setOpen(true)}
        >
          <span className="header-search-mark" aria-hidden>
            ⌕
          </span>
          <span className="header-search-label">Paste CA</span>
        </button>
      ) : (
        <div className="header-search-panel">
          <ContractSearch variant="compact" preferJoin autoFocus id="header-ca-search" />
          <button
            type="button"
            className="header-search-close"
            aria-label="Close search"
            onClick={() => setOpen(false)}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
