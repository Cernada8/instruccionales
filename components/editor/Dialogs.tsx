"use client";
import { useEffect, useState } from "react";
import { ALT, DEL, MOD } from "@/lib/keys";
import Dialog from "@/components/ui/Dialog";
import { Copy } from "@/components/ui/icons";
import { setShare, useLibrary } from "@/lib/library";
import { friendlyError, getVersion, isCloud, listVersions } from "@/lib/repo";
import type { SchemaDoc, SchemaVersion } from "@/lib/types";
import { toast } from "@/lib/ui-store";

const fmt = (iso: string) => new Date(iso).toLocaleString("es-ES", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function ShareDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const token = useLibrary((s) => s.schemas[id]?.share_token ?? null);
  const [busy, setBusy] = useState(false);
  const url = token ? `${window.location.origin}/s/${token}` : "";
  const toggle = async (on: boolean) => {
    setBusy(true);
    try {
      await setShare(id, on);
    } catch (e) {
      toast(friendlyError(e), { tone: "error" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Compartir este esquema" onClose={onClose}>
      {!isCloud ? (
        <p>Para compartir hace falta la versión en la nube.</p>
      ) : token ? (
        <>
          <p>Cualquiera con este enlace puede verlo, sin cuenta, y copiarlo a su laboratorio. Nadie puede cambiar el tuyo. Lo que edites aparece también en el enlace.</p>
          <div className="share-row">
            <input className="input" readOnly value={url} aria-label="Enlace para compartir" onFocus={(e) => e.currentTarget.select()} />
            <button
              className="btn primary"
              onClick={() =>
                navigator.clipboard.writeText(url).then(
                  () => toast("Enlace copiado"),
                  () => toast("No se ha podido copiar: selecciónalo a mano.", { tone: "error" }),
                )
              }
            >
              <Copy /> Copiar
            </button>
          </div>
          <div className="modal-actions">
            <button className="btn danger" disabled={busy} onClick={() => void toggle(false)}>
              Dejar de compartir
            </button>
            <button className="btn ghost" onClick={onClose}>
              Cerrar
            </button>
          </div>
        </>
      ) : (
        <>
          <p>Ahora solo lo ves tú. Si creas un enlace, quien lo tenga podrá ver este esquema y copiarlo, pero no cambiar el tuyo ni ver los demás.</p>
          <div className="modal-actions">
            <button className="btn ghost" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn primary" disabled={busy} onClick={() => void toggle(true)}>
              Crear enlace
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

export function HistoryDialog({ id, onClose, onRestore }: { id: string; onClose: () => void; onRestore: (d: SchemaDoc) => void }) {
  const [list, setList] = useState<SchemaVersion[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    listVersions(id).then(setList, (e) => setError(friendlyError(e)));
  }, [id]);
  return (
    <Dialog title="Versiones anteriores" onClose={onClose}>
      <p>Mientras editas se guarda una copia cada 10 minutos, y siempre antes de un borrado grande. Se conservan las 20 últimas.</p>
      {error && <p className="err">{error}</p>}
      {list && !list.length && <p>Todavía no hay ninguna: aparecerán cuando cambies algo.</p>}
      <ul className="trash-list">
        {list?.map((v) => (
          <li key={v.id}>
            <span>
              {fmt(v.edited_at)}
              <small>
                {v.title}, {v.node_count} nodos
              </small>
            </span>
            <button
              className="btn ghost"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  onRestore(await getVersion(v.id));
                } catch (e) {
                  setError(friendlyError(e));
                  setBusy(false);
                }
              }}
            >
              Volver a esta
            </button>
          </li>
        ))}
      </ul>
      <div className="modal-actions">
        <button className="btn ghost" onClick={onClose}>
          Cerrar
        </button>
      </div>
    </Dialog>
  );
}

export function ConflictDialog({ when, busy, onMine, onTheirs, onClose }: { when: string; busy: boolean; onMine: () => void; onTheirs: () => void; onClose: () => void }) {
  return (
    <Dialog title="Lo has cambiado en otro sitio" onClose={onClose}>
      <p>
        Este esquema se guardó desde otro dispositivo o pestaña ({fmt(when)}) mientras tenías cambios aquí. Elige con cuál sigues; la otra se guarda como un esquema aparte, así que no se pierde nada.
      </p>
      <div className="modal-actions">
        <button className="btn" disabled={busy} onClick={onTheirs}>
          Seguir con la otra
        </button>
        <button className="btn primary" disabled={busy} onClick={onMine}>
          Seguir con esta
        </button>
      </div>
    </Dialog>
  );
}

const KEYS: [React.ReactNode, string][] = [
  [<kbd key="k">Tab</kbd>, "Crear un nodo dentro"],
  [<kbd key="k">Enter</kbd>, "Crear un nodo debajo"],
  ["Escribir", "Cambiar el título del nodo seleccionado"],
  [<kbd key="k">F2</kbd>, "Editar el título sin borrarlo"],
  ["Flechas", "Moverte por el esquema"],
  [<><kbd>{ALT}</kbd> <kbd>↑</kbd> <kbd>↓</kbd></>, "Subir o bajar el nodo"],
  [<kbd key="k">Espacio</kbd>, "Plegar o desplegar la rama"],
  [<kbd key="k">{DEL}</kbd>, "Borrar el nodo y lo que cuelga de él"],
  [<><kbd>{MOD}</kbd> <kbd>C</kbd> <kbd>X</kbd> <kbd>V</kbd></>, "Copiar, cortar y pegar ramas, también entre esquemas"],
  [<><kbd>{MOD}</kbd> <kbd>D</kbd></>, "Duplicar la rama"],
  [<><kbd>{MOD}</kbd> <kbd>Z</kbd></>, "Deshacer; con Mayús, rehacer"],
  [<><kbd>{MOD}</kbd> <kbd>K</kbd></>, "Buscar en todos tus esquemas"],
];

export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Cómo se usa" onClose={onClose} className="help">
      <dl>
        {KEYS.map(([k, v], i) => (
          <div key={i}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <h3>Trucos</h3>
      <ul>
        <li>Pega un enlace de vídeo con un nodo seleccionado y se añade a ese nodo. Pega una lista y se convierte en una rama.</li>
        <li>Escribe las notas con una línea por paso empezando con «-» y se verán numeradas.</li>
        <li>Con un vídeo de YouTube abierto, «Nodo en 4:12» crea un nodo con el vídeo en ese momento.</li>
        <li>Suelta un nodo en el centro de otro para meterlo dentro, o entre dos para ordenarlo: una línea marca el hueco. En el móvil, tócalo antes para seleccionarlo.</li>
        <li>En «Conecta con» puedes enlazar una técnica con la que sigue, aunque esté en otro esquema.</li>
      </ul>
      <div className="modal-actions">
        <button className="btn primary" onClick={onClose}>
          Entendido
        </button>
      </div>
    </Dialog>
  );
}
