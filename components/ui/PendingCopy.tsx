"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { createSchema, useLibrary } from "@/lib/library";
import { friendlyError, getShared } from "@/lib/repo";
import { toast } from "@/lib/ui-store";

const KEY = "laboratorio.copiar";
/** Recuerda qué esquema compartido querías copiar aunque antes tengas que crear la cuenta y confirmar el email. */
export const rememberCopy = (token: string) => localStorage.setItem(KEY, token);

export async function copyShared(token: string) {
  const s = await getShared(token);
  if (!s) throw new Error("gone");
  return createSchema(s.category, s);
}

export default function PendingCopy() {
  const router = useRouter();
  const ready = useLibrary((s) => s.ready && s.uid !== null);
  useEffect(() => {
    if (!ready || location.pathname.startsWith("/s/")) return;
    const token = localStorage.getItem(KEY);
    if (!token) return;
    localStorage.removeItem(KEY);
    copyShared(token)
      .then((s) => {
        toast("Copiado a tu laboratorio. Es tuyo: cámbialo como quieras.");
        router.push(`/${s.category}/${s.id}`);
      })
      .catch((e) => toast((e as Error).message === "gone" ? "Ese esquema ya no se comparte." : friendlyError(e), { tone: "error" }));
  }, [ready, router]);
  return null;
}
