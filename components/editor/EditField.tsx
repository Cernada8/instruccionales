"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor, type AfterEdit } from "./context";

/** Título en edición. En la lista lleva botones para seguir creando sin cerrar el teclado del móvil. */
export default function EditField({ id, initial, seed, bar }: { id: string; initial: string; seed: string | null; bar?: { canOut: boolean } }) {
  const api = useEditor();
  const [value, setValue] = useState(seed ?? initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const done = useRef(false);

  const fit = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = el.scrollHeight + "px";
  };
  useLayoutEffect(fit, [value]);
  useEffect(() => {
    // React Flow oculta el nodo hasta medirlo: reintenta el foco unos frames
    let tries = 0;
    let raf = 0;
    const tryFocus = () => {
      const el = ref.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      if (document.activeElement === el) {
        const extra = api.takeTypeAhead();
        if (extra) {
          const v = (seed === null ? "" : el.value) + extra;
          el.value = v;
          el.setSelectionRange(v.length, v.length);
          setValue(v);
        } else if (seed === null) el.select();
        else el.setSelectionRange(el.value.length, el.value.length);
      } else if (tries++ < 90) raf = requestAnimationFrame(tryFocus);
    };
    tryFocus();
    return () => cancelAnimationFrame(raf);
  }, [seed, api]);

  const finish = (after: AfterEdit) => {
    if (done.current) return;
    done.current = true;
    api.commitTitle(id, value.trim(), after);
  };

  const field = (
    <textarea
      ref={ref}
      className="hnode-edit nodrag nopan nowheel"
      value={value}
      rows={1}
      aria-label="Título del nodo"
      placeholder="Escribe el paso o detalle"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish("none")}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          finish(e.metaKey || e.ctrlKey ? "child" : "enter");
        } else if (e.key === "Tab") {
          e.preventDefault();
          finish("child");
        } else if (e.key === "Escape") {
          done.current = true;
          api.cancelEdit();
        }
      }}
    />
  );
  if (!bar) return field;
  const go = (label: string, after: AfterEdit) => (
    // sin quitar el foco del texto, el teclado del móvil no se cierra
    <button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => finish(after)}>
      {label}
    </button>
  );
  return (
    <div className="edit-wrap">
      {field}
      <div className="edit-bar" role="group" aria-label="Seguir creando">
        {go("+ Dentro", "child")}
        {go("+ Debajo", "sibling")}
        {bar.canOut && go("Subir nivel", "out")}
      </div>
    </div>
  );
}
