"use client";
import Link from "next/link";
import { combo } from "@/lib/keys";
import { useLibrary } from "@/lib/library";
import { isCloud } from "@/lib/repo";
import { openPalette } from "@/lib/ui-store";
import { Search, User } from "./icons";

export interface Crumb {
  label: string;
  href?: string;
}

export default function TopBar({ crumbs = [], children, guest }: { crumbs?: Crumb[]; children?: React.ReactNode; guest?: boolean }) {
  const offline = useLibrary((s) => s.offline);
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
      {offline && !guest && <span className="local-banner" title="Puedes seguir: los cambios se subirán al volver la conexión">Sin conexión</span>}
      {!isCloud && <span className="local-banner" title="Configura Supabase para guardar en la nube">Modo local</span>}
      {!guest && (
        <>
          <button className="btn ghost top-search" onClick={() => openPalette()} aria-label={`Buscar en todos tus esquemas (${combo("K")})`}>
            <Search />
            <span>Buscar</span>
            <kbd>{combo("K")}</kbd>
          </button>
          <Link href="/cuenta" className="btn icon ghost" aria-label="Tu cuenta, papelera y copias" title="Tu cuenta">
            <User />
          </Link>
        </>
      )}
    </header>
  );
}
