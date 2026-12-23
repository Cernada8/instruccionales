"use client";
import { useEffect, useRef } from "react";

/** <dialog> nativo: atrapa el foco, se cierra con Escape y devuelve el foco donde estaba. */
export default function Dialog({ title, onClose, children, className = "", hideTitle }: { title: string; onClose: () => void; children: React.ReactNode; className?: string; hideTitle?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const el = ref.current!;
    const back = document.activeElement as HTMLElement | null;
    if (!el.open) el.showModal();
    return () => {
      el.close();
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal-host ${className}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close.current();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.target === e.currentTarget && close.current()}
    >
      <div className="modal hud-panel">
        {!hideTitle && <h2>{title}</h2>}
        {children}
      </div>
    </dialog>
  );
}
