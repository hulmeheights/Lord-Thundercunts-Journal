import "server-only";
import { db } from "../db";

/** The account's number (last run of 6+ digits in its name), or its squashed name. */
export function accountKey(name: string): string {
  const num = (name.match(/\d{6,}/g) ?? []).at(-1);
  return num ? `#${num}` : name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const fp = (key: string, root: string, direction: string, entry: Date, qty: number) =>
  `${key}|${root}|${direction}|${entry.toISOString().slice(0, 16)}|${qty}`;

type Row = {
  id: string; account_id: string; root: string; direction: string; qty: number; entry_time: Date;
  setups: string[]; tags: string[]; mistakes: string[]; emotion: string | null; rating: number | null; grade: string | null;
  notes: string | null; planned_risk: number | null; followed_plan: boolean | null; chart_url: string | null;
};

/** Imported accounts in the journal, grouped by account number, with how many trades and how many carry notes or grades. */
export async function importedAccounts(): Promise<{ key: string; name: string; trades: number; annotated: number }[]> {
  const sql = await db();
  const accts = await sql<{ id: string; name: string }[]>`select id, name from broker_accounts where provider = 'import'`;
  const counts = await sql<{ account_id: string; n: number; a: number }[]>`
    select account_id, count(*)::int as n,
      count(*) filter (where grade is not null or notes is not null or rating is not null or emotion is not null or cardinality(setups) > 0 or cardinality(tags) > 0 or cardinality(mistakes) > 0)::int as a
    from trades where source = 'import' group by account_id
  `;
  const by = new Map<string, { key: string; name: string; trades: number; annotated: number }>();
  for (const a of accts) {
    const k = accountKey(a.name);
    const c = counts.find((x) => x.account_id === a.id);
    const g = by.get(k) ?? { key: k, name: a.name, trades: 0, annotated: 0 };
    g.trades += c?.n ?? 0;
    g.annotated += c?.a ?? 0;
    by.set(k, g);
  }
  return [...by.values()].filter((g) => g.trades > 0);
}

/**
 * Clear every imported trade (and fill) of one account, after remembering each trade's
 * grade, notes, setups, tags, mistakes and the rest. Synced trades are left alone.
 */
export async function clearAccountImports(key: string): Promise<{ removed: number; remembered: number; accountIds: string[] }> {
  const sql = await db();
  const ids = (await sql<{ id: string; name: string }[]>`select id, name from broker_accounts where provider = 'import'`).filter((a) => accountKey(a.name) === key).map((a) => a.id);
  if (!ids.length) return { removed: 0, remembered: 0, accountIds: [] };
  const rows = await sql<Row[]>`
    select id, account_id, root, direction, qty, entry_time, setups, tags, mistakes, emotion, rating, grade, notes, planned_risk, followed_plan, chart_url
    from trades where source = 'import' and account_id = any(${sql.array(ids)}::text[])
  `;
  const keep = rows.filter((r) => r.grade || r.notes || r.rating != null || r.emotion || r.setups.length || r.tags.length || r.mistakes.length || r.planned_risk != null || r.followed_plan != null || r.chart_url);
  for (const r of keep) {
    await sql`
      insert into trade_memory (fp, account_key, setups, tags, mistakes, emotion, rating, grade, notes, planned_risk, followed_plan, chart_url)
      values (${fp(key, r.root, r.direction, new Date(r.entry_time), r.qty)}, ${key}, ${sql.array(r.setups)}, ${sql.array(r.tags)}, ${sql.array(r.mistakes)},
        ${r.emotion}, ${r.rating}, ${r.grade}, ${r.notes}, ${r.planned_risk}, ${r.followed_plan}, ${r.chart_url})
      on conflict (fp) do update set setups = excluded.setups, tags = excluded.tags, mistakes = excluded.mistakes, emotion = excluded.emotion,
        rating = excluded.rating, grade = excluded.grade, notes = excluded.notes, planned_risk = excluded.planned_risk,
        followed_plan = excluded.followed_plan, chart_url = excluded.chart_url, saved_at = now()
    `;
  }
  const gone = await sql`delete from trades where source = 'import' and account_id = any(${sql.array(ids)}::text[]) returning id`;
  await sql`delete from fills where provider = 'import' and account_id = any(${sql.array(ids)}::text[])`;
  await sql`delete from broker_accounts where provider = 'import' and id = any(${sql.array(ids)}::text[])`;
  // Imports left with nothing in them go from the list.
  await sql`delete from imports i where not exists (select 1 from trades t where t.import_id = i.id) and not exists (select 1 from fills f where f.import_id = i.id)`;
  return { removed: gone.length, remembered: keep.length, accountIds: ids };
}

/** Put remembered grades and notes back on matching imported trades that have none yet. Returns how many were restored. */
export async function restoreRemembered(): Promise<number> {
  const sql = await db();
  const mem = await sql<(Omit<Row, "id" | "account_id" | "root" | "direction" | "qty" | "entry_time"> & { fp: string; account_key: string })[]>`select * from trade_memory`;
  if (!mem.length) return 0;
  const keys = new Set(mem.map((m) => m.account_key));
  const accts = (await sql<{ id: string; name: string }[]>`select id, name from broker_accounts where provider = 'import'`).filter((a) => keys.has(accountKey(a.name)));
  if (!accts.length) return 0;
  const keyOf = new Map(accts.map((a) => [a.id, accountKey(a.name)]));
  const rows = await sql<Row[]>`
    select id, account_id, root, direction, qty, entry_time from trades
    where source = 'import' and account_id = any(${sql.array(accts.map((a) => a.id))}::text[])
      and grade is null and notes is null and rating is null and emotion is null and cardinality(setups) = 0 and cardinality(tags) = 0 and cardinality(mistakes) = 0
  `;
  const byFp = new Map(mem.map((m) => [m.fp, m]));
  let restored = 0;
  for (const r of rows) {
    const m = byFp.get(fp(keyOf.get(r.account_id)!, r.root, r.direction, new Date(r.entry_time), r.qty));
    if (!m) continue;
    await sql`
      update trades set setups = ${sql.array(m.setups)}, tags = ${sql.array(m.tags)}, mistakes = ${sql.array(m.mistakes)}, emotion = ${m.emotion},
        rating = ${m.rating}, grade = ${m.grade}, notes = ${m.notes}, planned_risk = ${m.planned_risk}, followed_plan = ${m.followed_plan},
        chart_url = ${m.chart_url}, updated_at = now()
      where id = ${r.id}
    `;
    await sql`delete from trade_memory where fp = ${m.fp}`;
    byFp.delete(m.fp);
    restored++;
  }
  return restored;
}

/** How many remembered trades are still waiting for their re-import, per account. */
export async function rememberedWaiting(): Promise<Record<string, number>> {
  const sql = await db();
  const rows = await sql<{ account_key: string; n: number }[]>`select account_key, count(*)::int as n from trade_memory group by account_key`;
  return Object.fromEntries(rows.map((r) => [r.account_key, r.n]));
}
