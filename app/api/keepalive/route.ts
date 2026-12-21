import { NextResponse } from "next/server";

// Lo llama Vercel Cron cada 5 días (vercel.json) para que Supabase no pause el proyecto
// por inactividad. Solo ejecuta public.ping(), que devuelve la hora: no toca ninguna tabla.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return NextResponse.json({ ok: false, error: "Supabase no configurado" }, { status: 500 });

  const res = await fetch(`${url}/rest/v1/rpc/ping`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  });
  const at = res.ok ? await res.json() : null;
  return NextResponse.json({ ok: res.ok, status: res.status, at }, { status: res.ok ? 200 : 502 });
}
