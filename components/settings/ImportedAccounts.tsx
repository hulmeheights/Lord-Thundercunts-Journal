"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { clearAccountImports } from "@/lib/actions/import";
import { Note } from "./ui";

export type ImportedAccountRow = { key: string; name: string; trades: number; annotated: number; waiting: number };

/** Clear one account's imported trades and import it again cleanly: grades and notes are remembered and put back. */
export function ImportedAccounts({ items, waiting }: { items: ImportedAccountRow[]; waiting: { key: string; n: number }[] }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!items.length && !waiting.length) return null;
  return (
    <div className="mb-12 max-w-3xl">
      <ul>
        {items.map((r) => (
          <li key={r.key} className="border-b border-line py-3.5 font-mono">
            <div className="text-[11.5px] text-ink">{r.name}</div>
            <div className="mt-1 text-[10.5px] leading-[1.7] text-ink-4">
              {r.trades} imported {r.trades === 1 ? "trade" : "trades"} · {r.annotated} with grades or notes
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 text-[9.5px] tracking-[0.26em] uppercase">
              {confirm === r.key ? (
                <>
                  <span className="text-[11px] tracking-normal text-ink-3 normal-case">
                    Remove its {r.trades} imported trades? The grades and notes on {r.annotated} are remembered and go back on when you import this account again.
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const res = await clearAccountImports(r.key);
                        setMsg(res.error ?? `Cleared ${res.removed} trades; ${res.remembered} grades and notes remembered. Import the account's file again from Trades.`);
                        setConfirm(null);
                        router.refresh();
                      })
                    }
                    className="text-neg hover:text-ink disabled:opacity-40"
                  >
                    {pending ? "Clearing…" : "Yes, clear"}
                  </button>
                  <button type="button" onClick={() => setConfirm(null)} className="text-ink-4 hover:text-ink">
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirm(r.key)} className="text-ink-4 hover:text-ink">
                  Clear and re-import (keeps grades &amp; notes)
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {waiting.map((w) => (
        <Note key={w.key} className="mt-3">
          {w.n} remembered {w.n === 1 ? "trade is" : "trades are"} waiting for account {w.key.replace(/^#/, "…")} to be imported again.
        </Note>
      ))}
      {msg && <Note className="mt-3">{msg}</Note>}
      <p className="mt-3 font-mono text-[10.5px] leading-[1.8] text-ink-4">
        Only imported trades are cleared; synced ones stay. A trade gets its grade back when the new file has the same contract, side, size and entry minute.
      </p>
    </div>
  );
}
