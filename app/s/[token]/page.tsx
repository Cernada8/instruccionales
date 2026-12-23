"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Editor from "@/components/editor/Editor";
import TopBar from "@/components/ui/TopBar";
import { copyShared, rememberCopy } from "@/components/ui/PendingCopy";
import { useHud } from "@/lib/hud-store";
import { useLibrary } from "@/lib/library";
import { friendlyError, getShared, isCloud } from "@/lib/repo";
import type { SharedSchema } from "@/lib/types";
import { toast } from "@/lib/ui-store";

export default function SharedPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const setScene = useHud((s) => s.setScene);
  const signedIn = useLibrary((s) => s.uid !== null);
  const [schema, setSchema] = useState<SharedSchema | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setScene("editor");
    if (!isCloud) return setSchema(null);
    getShared(token)
      .then(setSchema)
      .catch((e) => {
        setError(friendlyError(e));
        setSchema(null);
      });
  }, [token, setScene]);

  const copy = async () => {
    if (!signedIn) {
      rememberCopy(token);
      router.push("/");
      return;
    }
    setBusy(true);
    try {
      const s = await copyShared(token);
      toast("Copiado a tu laboratorio. Es tuyo: cámbialo como quieras.");
      router.push(`/${s.category}/${s.id}`);
    } catch (e) {
      toast(friendlyError(e), { tone: "error" });
      setBusy(false);
    }
  };

  if (schema === undefined) return <TopBar guest crumbs={[{ label: "Abriendo…" }]} />;
  if (schema === null)
    return (
      <>
        <TopBar guest />
        <main className="login">
          <div className="hud-panel empty">
            <h3>{error ? "No se ha podido abrir" : "Este enlace ya no funciona"}</h3>
            <p style={{ marginBottom: 16 }}>{error ?? "Quien lo compartió lo ha quitado o el enlace está incompleto."}</p>
            <Link className="btn" href="/">
              Ir a Laboratorio
            </Link>
          </div>
        </main>
      </>
    );
  return (
    <Editor
      schema={{ ...schema, id: "shared", version: 0, created_at: "", share_token: null, deleted_at: null }}
      readOnly
      actions={
        <button className="btn primary" onClick={copy} disabled={busy}>
          {busy ? "Copiando…" : "Copiar a mi laboratorio"}
        </button>
      }
    />
  );
}
