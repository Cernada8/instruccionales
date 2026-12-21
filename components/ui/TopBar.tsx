"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { isCloud, supabase } from "@/lib/repo";

function Account() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => {
    supabase().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);
  return (
    <>
      {email && <span className="account-email" title={email}>{email}</span>}
      <button className="btn ghost" onClick={() => supabase().auth.signOut()}>
        Salir
      </button>
    </>
  );
}

export interface Crumb {
  label: string;
  href?: string;
}

export default function TopBar({ crumbs = [], children }: { crumbs?: Crumb[]; children?: React.ReactNode }) {
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="Laboratorio, ir al inicio">
        <svg className="brand-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden>
          <path d="M9 3h6M10 3v6.2L4.6 18.4A1.7 1.7 0 0 0 6.1 21h11.8a1.7 1.7 0 0 0 1.5-2.6L14 9.2V3" />
          <path d="M7.2 15h9.6" />
          <circle cx="10.5" cy="17.6" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="13.8" cy="18.4" r="0.6" fill="currentColor" stroke="none" />
        </svg>
        <span>LABORATORIO</span>
      </Link>
      {crumbs.length > 0 && (
        <nav className="crumbs" aria-label="Ruta">
          {crumbs.map((c, i) => (
            <span key={i} style={{ display: "contents" }}>
              <span className="sep" aria-hidden>/</span>
              {c.href ? <Link href={c.href}>{c.label}</Link> : <span aria-current="page">{c.label}</span>}
            </span>
          ))}
        </nav>
      )}
      <div className="spacer" />
      {children}
      {!isCloud && <span className="local-banner" title="Configura Supabase para guardar en la nube">Modo local</span>}
      {isCloud && <Account />}
    </header>
  );
}
