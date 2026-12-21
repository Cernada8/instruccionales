"use client";
import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isCloud, supabase } from "@/lib/repo";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(isCloud ? undefined : null);

  useEffect(() => {
    if (!isCloud) return;
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!isCloud) return <>{children}</>;
  if (session === undefined) return null;
  if (!session) return <Login />;
  return <>{children}</>;
}

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"in" | "up">("in");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    const sb = supabase();
    const res =
      mode === "in"
        ? await sb.auth.signInWithPassword({ email, password })
        : await sb.auth.signUp({ email, password });
    setBusy(false);
    if (res.error) {
      setError(
        res.error.message.includes("Invalid login")
          ? "El email o la contraseña no coinciden."
          : res.error.message,
      );
    } else if (mode === "up" && !res.data.session) {
      setInfo("Cuenta creada. Confirma el email que te ha llegado y vuelve a entrar.");
    }
  };

  return (
    <main className="login">
      <form className="hud-panel" onSubmit={submit}>
        <h1>KUZUSHI</h1>
        <p style={{ margin: 0, color: "var(--mist)" }}>
          {mode === "in" ? "Entra para ver tus esquemas." : "Crea tu cuenta. Solo tú verás tus esquemas."}
        </p>
        <label className="field">
          <span>Email</span>
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Contraseña</span>
          <input
            className="input"
            type="password"
            autoComplete={mode === "in" ? "current-password" : "new-password"}
            minLength={6}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="err" role="alert">{error}</p>}
        {info && <p style={{ margin: 0, color: "var(--ok)" }}>{info}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? "Conectando…" : mode === "in" ? "Entrar" : "Crear cuenta"}
        </button>
        <button type="button" className="btn ghost" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Crear cuenta nueva" : "Ya tengo cuenta"}
        </button>
      </form>
    </main>
  );
}
