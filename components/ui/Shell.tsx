"use client";
import dynamic from "next/dynamic";
import { MotionConfig } from "motion/react";
import { useEffect } from "react";
import AuthGate from "./AuthGate";
import Palette from "./Palette";
import PendingCopy from "./PendingCopy";
import Toaster from "./Toaster";

const HoloScene = dynamic(() => import("@/components/scene/HoloScene"), { ssr: false });

export default function Shell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
      const t = setTimeout(() => navigator.serviceWorker.controller?.postMessage("warm"), 8000);
      return () => clearTimeout(t);
    }
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <HoloScene />
      <div className="scanlines" aria-hidden />
      <AuthGate>
        {children}
        <PendingCopy />
        <Palette />
      </AuthGate>
      <Toaster />
    </MotionConfig>
  );
}
