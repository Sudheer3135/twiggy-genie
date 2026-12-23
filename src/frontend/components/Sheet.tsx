"use client";
import { type ReactNode, useEffect, useRef } from "react";
import { CloseIcon } from "./icons.tsx";

// The browser's own <dialog> keeps focus inside, closes on Escape and hides the page behind it from screen readers.
export function Sheet({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open) dialog.current?.close();
  }, [open]);
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape already closes a dialog; this is for a click outside
    <dialog ref={dialog} className="sheet" aria-label={title} onClose={onClose} onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xl font-semibold">{title}</h2>
        <button type="button" className="btn btn-quiet w-11 px-0" aria-label="Close" onClick={onClose}><CloseIcon /></button>
      </div>
      {open && children}
    </dialog>
  );
}
