"use client";
import dynamic from "next/dynamic";
import AuthGate from "./AuthGate";

const HoloScene = dynamic(() => import("@/components/scene/HoloScene"), { ssr: false });

export default function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <HoloScene />
      <div className="scanlines" aria-hidden />
      <AuthGate>{children}</AuthGate>
    </>
  );
}
