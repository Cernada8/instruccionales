import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import pg from "pg";

// Necesita un Postgres vacío: TEST_DATABASE_URL=postgres://… npm test
const url = process.env.TEST_DATABASE_URL;
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
let db: pg.Client;
const as = async (who: string | null, sql: string, args: unknown[] = []) => {
  await db.query("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [who ?? ""]);
    await db.query(`set local role ${who ? "authenticated" : "anon"}`);
    const r = await db.query(sql, args);
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
};
const nodes = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ id: `n${i}`, parentId: i ? "n0" : null, title: `T${i}`, videos: i ? [{ url: "x" }] : [], links: [{ title: "SECRETO" }] })));
const mk = async (who: string, n = 3) => (await as(who, "insert into public.schemas (category,title,nodes) values ('guardia','uno',$1) returning *", [nodes(n)])).rows[0];

describe.runIf(url)("base de datos", () => {
  beforeAll(async () => {
    db = new pg.Client({ connectionString: url });
    await db.connect();
    for (const f of ["tests/supabase-stub.sql", "supabase/schema.sql"]) await db.query(readFileSync(f, "utf8"));
    await db.query("insert into auth.users values ($1,'a@x'),($2,'b@x') on conflict do nothing", [A, B]);
    // un esquema creado con la versión anterior tiene que sobrevivir a la migración
    await db.query("insert into public.schemas (id,user_id,category,title,nodes,updated_at) values ('99999999-9999-4999-8999-999999999999',$1,'pasajes','viejo',$2,'2026-01-01T12:00:00Z')", [A, nodes(4)]);
    const m = readFileSync("supabase/migrations/002_v2.sql", "utf8");
    await db.query(m);
    await db.query(m);
  });
  afterAll(() => db?.end());

  it("migra sin tocar lo que había", async () => {
    const r = (await as(A, "select * from public.schemas where title='viejo'")).rows[0];
    expect([r.node_count, r.video_count, r.version]).toEqual([4, 3, 1]);
    expect(r.nodes).toHaveLength(4);
    expect(new Date(r.updated_at).getUTCFullYear()).toBe(2026);
    expect(new Date(r.updated_at).getUTCMonth()).toBe(0);
  });
  it("detecta ediciones cruzadas con la versión", async () => {
    const s = await mk(A);
    const save = (v: number, t: string) => as(A, "update public.schemas set title=$1, version=999 where id=$2 and version=$3 returning version", [t, s.id, v]);
    expect((await save(1, "móvil")).rows[0].version).toBe(2);
    expect((await save(1, "portátil")).rowCount).toBe(0);
  });
  it("guarda historial, sobre todo antes de un borrado grande", async () => {
    const s = await mk(A, 20);
    const put = (n: number) => as(A, "update public.schemas set nodes=$1 where id=$2", [nodes(n), s.id]);
    await put(21); await put(22); await put(2);
    const v = (await as(A, "select node_count from public.schema_versions where schema_id=$1 order by id", [s.id])).rows.map((r) => r.node_count);
    expect(v).toEqual([20, 22]);
    for (let i = 0; i < 25; i++) { await put(30); await put(1); }
    expect((await as(A, "select count(*)::int c from public.schema_versions where schema_id=$1", [s.id])).rows[0].c).toBe(20);
    expect((await as(B, "select * from public.schema_versions")).rowCount).toBe(0);
    await expect(as(A, "delete from public.schema_versions")).rejects.toThrow(/permission denied/);
    await expect(as(A, "insert into public.schema_versions (schema_id,user_id,title,description,nodes,node_count,edited_at) values ($1,$2,'','','[]',0,now())", [s.id, A])).rejects.toThrow(/permission denied/);
  });
  it("nadie ve ni toca lo de otro", async () => {
    const s = await mk(A);
    expect((await as(B, "select * from public.schemas")).rowCount).toBe(0);
    expect((await as(B, "update public.schemas set title='x' where id=$1", [s.id])).rowCount).toBe(0);
    expect((await as(B, "delete from public.schemas where id=$1", [s.id])).rowCount).toBe(0);
    await expect(as(B, "insert into public.schemas (user_id,category) values ($1,'guardia')", [A])).rejects.toThrow(/row-level security/);
    await expect(as(null, "select * from public.schemas")).rejects.toThrow(/permission denied/);
    await expect(as(null, "select * from public.reviews")).rejects.toThrow(/permission denied/);
    await as(A, "update public.schemas set user_id=$1 where id=$2", [B, s.id]).catch(() => {});
    expect((await as(A, "select 1 from public.schemas where id=$1", [s.id])).rowCount).toBe(1);
  });
  it("los repasos solo se atan a esquemas propios", async () => {
    const s = await mk(A);
    const ins = "insert into public.reviews (schema_id,node_id,stage) values ($1,'n1',2)";
    await as(A, ins, [s.id]);
    await as(A, ins + " on conflict (schema_id,node_id) do update set stage=3", [s.id]);
    await expect(as(B, "insert into public.reviews (schema_id,node_id) values ($1,'n2')", [s.id])).rejects.toThrow(/row-level security/);
    expect((await as(B, "select * from public.reviews")).rowCount).toBe(0);
    await expect(as(A, "update public.reviews set stage=9")).rejects.toThrow(/stage/);
  });
  it("el enlace compartido enseña solo ese esquema, sin dueño ni conexiones", async () => {
    const s = await mk(A);
    const get = async (t: string) => (await as(null, "select public.get_shared_schema($1) j", [t])).rows[0].j;
    const T = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    expect(await get(T)).toBeNull();
    await as(A, "update public.schemas set share_token=$1 where id=$2", [T, s.id]);
    const j = await get(T);
    expect(Object.keys(j).sort()).toEqual(["category", "description", "nodes", "title", "updated_at"]);
    expect(j.nodes.map((n: { id: string }) => n.id)).toEqual(["n0", "n1", "n2"]);
    expect(JSON.stringify(j)).not.toMatch(/SECRETO|aaaaaaaa/);
    expect((await as(A, "select version from public.schemas where id=$1", [s.id])).rows[0].version).toBe(1);
    await as(A, "update public.schemas set deleted_at=now() where id=$1", [s.id]);
    expect(await get(T)).toBeNull();
  });
  it("borrar la cuenta borra lo suyo y nada más", async () => {
    await mk(B);
    await expect(as(null, "select public.delete_my_account()")).rejects.toThrow(/permission denied/);
    await as(B, "select public.delete_my_account()");
    const left = await db.query("select user_id from public.schemas group by 1");
    expect(left.rows.map((r) => r.user_id)).toEqual([A]);
    expect((await db.query("select 1 from auth.users where id=$1", [B])).rowCount).toBe(0);
  });
  it("respeta los límites", async () => {
    await expect(as(A, "insert into public.schemas (category,nodes) values ('guardia','{}')")).rejects.toThrow();
    await expect(as(A, "insert into public.schemas (category,title) values ('guardia',repeat('x',301))")).rejects.toThrow(/title_len/);
    await as(A, "insert into public.schemas (category) select 'guardia' from generate_series(1, 500 - (select count(*)::int from public.schemas))");
    await expect(as(A, "insert into public.schemas (category) values ('guardia')")).rejects.toThrow(/500/);
  });
});
