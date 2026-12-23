"use client";
import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useUi } from "@/lib/ui-store";

export default function Toaster() {
  const t = useUi((s) => s.toast);
  useEffect(() => {
    if (!t) return;
    const h = setTimeout(() => useUi.setState((s) => (s.toast?.id === t.id ? { toast: null } : s)), t.action || t.tone === "error" ? 8000 : 3500);
    return () => clearTimeout(h);
  }, [t]);
  return (
    <div className="toaster" role="status" aria-live="polite">
      <AnimatePresence>
        {t && (
          <motion.div key={t.id} className={`toast ${t.tone === "error" ? "is-error" : ""}`} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.2 }}>
            <span>{t.text}</span>
            {t.action && (
              <button
                onClick={() => {
                  t.action!.run();
                  useUi.setState({ toast: null });
                }}
              >
                {t.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
