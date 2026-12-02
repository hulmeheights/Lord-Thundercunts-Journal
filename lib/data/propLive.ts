import "server-only";
import type { PropSettings } from "../types";
import { listBrokerAccounts } from "./connections";
import { runnerStatus } from "../bot/runner";
import { accountKey } from "./tradeMemory";

/**
 * The tracked account's balance as TopstepX itself reports it: from your Mac's
 * account list (read every few hours even while trading is paused), or the
 * TopstepX connection's sync. TopstepX shows a funded Express account from $0,
 * so a figure far under the starting balance is read as profit on top of it.
 */
export async function liveBalance(prop: PropSettings): Promise<{ balance: number; at: string | null } | null> {
  if (!prop.enabled || !prop.accountIds.length) return null;
  const accounts = await listBrokerAccounts();
  const keys = new Set(accounts.filter((a) => prop.accountIds.includes(a.id)).map((a) => accountKey(a.name)));
  if (!keys.size) return null;
  const scale = (b: number) => (b < prop.startBalance / 2 ? prop.startBalance + b : b);
  const mac = await runnerStatus().catch(() => null);
  const m = mac?.accounts.find((a) => a.balance != null && keys.has(accountKey(a.name)));
  if (m) return { balance: scale(m.balance!), at: mac!.accountsAt };
  const s = accounts.find((a) => a.connectionId !== "import" && a.balance != null && keys.has(accountKey(a.name)));
  return s ? { balance: scale(s.balance!), at: null } : null;
}
