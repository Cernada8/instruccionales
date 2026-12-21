"use client";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isCloud, supabase } from "@/lib/repo";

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

const strongEnough = (p: string) => p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(isCloud ? undefined : null);
  const [recovery, setRecovery] = useState(false);

  useEffect(() => {
    if (!isCloud) return;
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((event, s) => {
      if (event === "PASSWORD_RECOVERY") setRecovery(true);
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!isCloud) return <>{children}</>;
  if (session === undefined) return null;
  if (recovery && session) return <Login initial="recovery" onDone={() => setRecovery(false)} />;
  if (!session) return <Login initial="in" />;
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
    const redirect = window.location.origin;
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
    in: { lead: "Entra en tu laboratorio. Cada cuenta es privada: lo que guardes solo lo ves tú.", cta: "Entrar" },
    up: { lead: "Crea tu cuenta gratis. Tus esquemas son privados y solo los ves tú.", cta: "Crear cuenta" },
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
