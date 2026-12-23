"use client";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";
import { flushDrafts, openCached, syncLibrary, useLibrary } from "@/lib/library";
import { friendlyError, isCloud, readSession, rememberedUid, supabase } from "@/lib/repo";
import { resetSavers, saverFor } from "@/lib/saver";
import { toast } from "@/lib/ui-store";

type Mode = "in" | "up" | "forgot" | "recovery";

function authError(message: string): string {
  if (/Invalid login/i.test(message)) return "El email o la contraseña no coinciden.";
  if (/Email not confirmed/i.test(message)) return "Aún no has confirmado tu email. Busca el correo de confirmación (mira también en spam).";
  if (/already registered|already exists/i.test(message)) return "Ya existe una cuenta con ese email. Entra o recupera la contraseña.";
  if (/rate limit|too many|after \d+ seconds/i.test(message)) return "Demasiados intentos seguidos. Espera unos minutos y vuelve a probar.";
  if (/weak|should contain|at least/i.test(message)) return "La contraseña debe tener al menos 8 caracteres, con letras y números.";
  if (/same.*password|different from the old/i.test(message)) return "La nueva contraseña tiene que ser distinta de la anterior.";
  if (/Failed to fetch|network/i.test(message)) return "Sin conexión. Comprueba tu internet.";
  return "No se ha podido completar. Inténtalo de nuevo.";
}

/** Esquema compartido que se quería copiar antes de tener cuenta. */
const pendingCopy = () => localStorage.getItem("laboratorio.copiar");

const strongEnough = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ session: Session | null; uid: string | null } | undefined>(undefined);
  const [recovery, setRecovery] = useState(false);
  const isShared = usePathname().startsWith("/s/");

  useEffect(() => {
    let alive = true;
    const apply = (s: { session: Session | null; uid: string | null }) => {
      if (!alive) return;
      if (s.uid !== useLibrary.getState().uid) resetSavers();
      setState(s);
      if (s.uid)
        syncLibrary(s.uid)
          // si coincidió con la renovación de la sesión, el segundo intento ya lleva la nueva
          .catch(() => new Promise((r) => setTimeout(r, 1500)).then(() => (alive ? syncLibrary() : undefined)))
          .then(() => flushDrafts((id) => Boolean(saverFor(id))))
          .catch((e) => alive && toast(friendlyError(e), { tone: "error" }));
    };
    // lo que hay en el dispositivo se ve ya; la sesión se comprueba mientras tanto
    const known = rememberedUid();
    if (known) {
      setState({ session: null, uid: known });
      void openCached(known);
    }
    readSession().then(apply);
    const online = () => void readSession().then(apply);
    window.addEventListener("online", online);
    // al volver a la app, trae lo que hayas cambiado en otro dispositivo
    const seen = () => {
      if (document.hidden || !useLibrary.getState().uid) return;
      void readSession().then((r) => (r.session || !isCloud ? syncLibrary() : undefined)).catch(() => {});
    };
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("focus", seen);
    const sub = isCloud
      ? supabase().auth.onAuthStateChange((event, session) => {
          if (event === "PASSWORD_RECOVERY") setRecovery(true);
          // Supabase pide no llamar a su cliente dentro de este aviso
          if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "PASSWORD_RECOVERY") setTimeout(() => apply({ session, uid: session?.user.id ?? null }), 0);
        }).data.subscription
      : null;
    return () => {
      alive = false;
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("focus", seen);
      sub?.unsubscribe();
    };
  }, []);

  if (isShared) return <>{children}</>;
  if (!state) return null;
  if (recovery && state.session) return <Login initial="recovery" onDone={() => setRecovery(false)} />;
  if (!state.uid) return <Login initial={pendingCopy() ? "up" : "in"} />;
  return <>{children}</>;
}

function Login({ initial, onDone }: { initial: Mode; onDone?: () => void }) {
  const [mode, setMode] = useState<Mode>(initial);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const go = (m: Mode) => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if ((mode === "up" || mode === "recovery") && !strongEnough(password)) {
      setError("La contraseña debe tener al menos 8 caracteres, con letras y números.");
      return;
    }
    setBusy(true);
    const sb = supabase();
    const token = pendingCopy();
    const redirect = window.location.origin + (token ? `/s/${token}` : "");
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      } else if (mode === "up") {
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        // Supabase no revela si el email ya existía: en ambos casos mostramos el mismo aviso
        if (!data.session) {
          setInfo("Te hemos enviado un email para confirmar la cuenta. Ábrelo desde este dispositivo (mira también en spam).");
          setPassword("");
        }
      } else if (mode === "forgot") {
        const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: redirect });
        if (error) throw error;
        setInfo("Si hay una cuenta con ese email, te llegará un enlace para elegir una contraseña nueva.");
      } else {
        const { error } = await sb.auth.updateUser({ password });
        if (error) throw error;
        setPassword("");
        onDone?.();
      }
    } catch (err) {
      setError(authError((err as Error).message ?? ""));
    } finally {
      setBusy(false);
    }
  };

  const copy: Record<Mode, { lead: string; cta: string }> = {
    in: { lead: pendingCopy() ? "Entra y el esquema que estabas viendo se copia solo a tu laboratorio." : "Entra en tu laboratorio. Cada cuenta es privada: lo que guardes solo lo ves tú, salvo que lo compartas.", cta: "Entrar" },
    up: { lead: pendingCopy() ? "Crea tu cuenta gratis y el esquema que estabas viendo se copia solo a tu laboratorio." : "Crea tu cuenta gratis. Tus esquemas son privados salvo los que decidas compartir.", cta: "Crear cuenta" },
    forgot: { lead: "Escribe tu email y te mandamos un enlace para elegir una contraseña nueva.", cta: "Enviar enlace" },
    recovery: { lead: "Elige tu nueva contraseña.", cta: "Guardar contraseña" },
  };

  return (
    <main className="login">
      <form className="hud-panel" onSubmit={submit} noValidate={false}>
        <h1>LABORATORIO</h1>
        <p className="login-lead">{copy[mode].lead}</p>
        {mode !== "recovery" && (
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== "forgot" && (
          <label className="field">
            <span>{mode === "recovery" ? "Nueva contraseña" : "Contraseña"}</span>
            <input
              className="input"
              type="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              minLength={mode === "in" ? 1 : 8}
              maxLength={72}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {(mode === "up" || mode === "recovery") && <small className="hint">Mínimo 8 caracteres, con letras y números.</small>}
          </label>
        )}
        {error && (
          <p className="err" role="alert">
            {error}
          </p>
        )}
        {info && (
          <p className="ok" role="status">
            {info}
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? "Un momento…" : copy[mode].cta}
        </button>
        {mode === "in" && (
          <>
            <button type="button" className="btn ghost" onClick={() => go("up")}>
              Crear cuenta nueva
            </button>
            <button type="button" className="link-btn" onClick={() => go("forgot")}>
              He olvidado mi contraseña
            </button>
          </>
        )}
        {(mode === "up" || mode === "forgot") && (
          <button type="button" className="btn ghost" onClick={() => go("in")}>
            Ya tengo cuenta
          </button>
        )}
      </form>
    </main>
  );
}
