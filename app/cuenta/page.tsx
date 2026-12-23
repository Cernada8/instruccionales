"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Dialog from "@/components/ui/Dialog";
import TopBar from "@/components/ui/TopBar";
import { Download, Trash, Upload } from "@/components/ui/icons";
import { getCategory } from "@/lib/categories";
import { download } from "@/lib/download";
import { useHud } from "@/lib/hud-store";
import { destroy, flushDrafts, forgetDevice, makeBackup, restoreBackup, trash, TRASH_DAYS, unsentReviews, useLibrary } from "@/lib/library";
import { deleteMyAccount, friendlyError, isCloud, supabase } from "@/lib/repo";
import { flushAll, resetSavers } from "@/lib/saver";
import { toast } from "@/lib/ui-store";

export default function AccountPage() {
  const router = useRouter();
  const setScene = useHud((s) => s.setScene);
  const { schemas, ready } = useLibrary();
  const [email, setEmail] = useState<string | null>(null);
  const [ask, setAsk] = useState<"account" | "trash" | "logout" | null>(null);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setScene("editor");
    if (isCloud) void supabase().auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null));
  }, [setScene]);

  const trashed = useMemo(() => Object.values(schemas).filter((s) => s.deleted_at).sort((a, b) => b.deleted_at!.localeCompare(a.deleted_at!)), [schemas]);
  const total = Object.values(schemas).length - trashed.length;

  const attempt = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      const m = (e as Error).message;
      toast(/copia de Laboratorio/.test(m) ? m : friendlyError(e), { tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const logout = async (force = false) => {
    await flushAll();
    if (!force && ((await flushDrafts()) || (await unsentReviews()))) return setAsk("logout");
    await forgetDevice();
    resetSavers();
    await supabase().auth.signOut({ scope: "local" });
    router.push("/");
  };

  return (
    <>
      <TopBar crumbs={[{ label: "Tu cuenta" }]} />
      <main className="account">
        <div className="account-col">
          <h1>Tu cuenta</h1>
          {isCloud && (
            <section>
              <div className="account-row">
                <p>{email ?? "Sesión sin conexión"}</p>
                <button className="btn" onClick={() => void attempt("logout", () => logout())} disabled={busy !== null}>
                  Salir
                </button>
              </div>
            </section>
          )}

          <section>
            <h2>Copia de seguridad</h2>
            <p>Un archivo con todos tus esquemas, sus conexiones y tu progreso en los repasos. Al restaurarla se añade a lo que ya tienes, sin pisar nada.</p>
            <div className="account-actions">
              <button
                className="btn"
                disabled={!total}
                onClick={() => {
                  const d = new Date();
                  download(`laboratorio-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`, JSON.stringify(makeBackup()), "application/json");
                }}
              >
                <Download /> Descargar copia
              </button>
              <button className="btn ghost" onClick={() => file.current?.click()} disabled={busy !== null}>
                <Upload /> {busy?.startsWith("Restaurando") ? busy : "Restaurar una copia"}
              </button>
              <input
                ref={file}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f)
                    void attempt("Restaurando…", async () => {
                      const n = await restoreBackup(await f.text(), (d, t) => setBusy(`Restaurando ${d} de ${t}`));
                      toast(n === 1 ? "1 esquema restaurado" : `${n} esquemas restaurados`);
                    });
                }}
              />
            </div>
          </section>

          <section>
            <h2>Papelera</h2>
            {trashed.length ? (
              <>
                <p>Se borran solos a los {TRASH_DAYS} días.</p>
                <ul className="trash-list">
                  {trashed.map((s) => (
                    <li key={s.id}>
                      <span>
                        {s.title}
                        <small>
                          {getCategory(s.category)!.name}, {s.nodes.length} nodos
                        </small>
                      </span>
                      <button className="btn ghost" onClick={() => void attempt("restore", () => trash(s.id, false))}>
                        Recuperar
                      </button>
                    </li>
                  ))}
                </ul>
                <button className="btn danger" onClick={() => setAsk("trash")}>
                  <Trash /> Vaciar papelera
                </button>
              </>
            ) : (
              <p>{ready ? "Vacía. Lo que borres se queda aquí 30 días por si te arrepientes." : ""}</p>
            )}
          </section>

          {isCloud && (
            <section>
              <h2>Borrar la cuenta</h2>
              <p>Borra tu cuenta y todos tus esquemas para siempre. Los enlaces que hayas compartido dejan de funcionar.</p>
              <button className="btn danger" onClick={() => setAsk("account")}>
                Borrar mi cuenta
              </button>
            </section>
          )}
        </div>
      </main>

      {ask === "trash" && (
        <Dialog title="Vaciar la papelera" onClose={() => setAsk(null)}>
          <p>Se borran para siempre {trashed.length === 1 ? "1 esquema" : `${trashed.length} esquemas`}. Esto no se puede deshacer.</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setAsk(null)}>
              Cancelar
            </button>
            <button
              className="btn danger"
              onClick={() => {
                setAsk(null);
                void attempt("trash", () => destroy(trashed.map((s) => s.id)));
              }}
            >
              Vaciar papelera
            </button>
          </div>
        </Dialog>
      )}
      {ask === "logout" && (
        <Dialog title="Hay cambios sin subir" onClose={() => setAsk(null)}>
          <p>No se han podido guardar en la nube tus últimos cambios o repasos. Si sales ahora, se pierden.</p>
          <div className="modal-actions">
            <button className="btn danger" onClick={() => void logout(true)}>
              Salir y perderlos
            </button>
            <button className="btn primary" onClick={() => setAsk(null)}>
              Quedarme
            </button>
          </div>
        </Dialog>
      )}
      {ask === "account" && (
        <Dialog title="Borrar tu cuenta" onClose={() => setAsk(null)}>
          <p>
            Se borran {total === 1 ? "1 esquema" : `${total} esquemas`}, el historial y tus repasos. No hay vuelta atrás: si quieres conservarlos, descarga antes una copia.
          </p>
          <label className="field">
            <span>Escribe BORRAR para confirmar</span>
            <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
          <div className="modal-actions">
            <button className="btn ghost" onClick={() => setAsk(null)}>
              Cancelar
            </button>
            <button
              className="btn danger"
              disabled={typed.trim().toUpperCase() !== "BORRAR" || busy !== null}
              onClick={() =>
                void attempt("account", async () => {
                  await deleteMyAccount();
                  await forgetDevice();
                  resetSavers();
                  router.push("/");
                })
              }
            >
              Borrar mi cuenta
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
