"use client";
import Link from "next/link";
import { isCloud, supabase } from "@/lib/repo";

export interface Crumb {
  label: string;
  href?: string;
}

export default function TopBar({ crumbs = [], children }: { crumbs?: Crumb[]; children?: React.ReactNode }) {
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="KUZUSHI, ir al inicio">
        <i className="brand-mark" aria-hidden />
        <span>KUZUSHI</span>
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
      {isCloud && (
        <button className="btn ghost" onClick={() => supabase().auth.signOut()}>
          Salir
        </button>
      )}
    </header>
  );
}
