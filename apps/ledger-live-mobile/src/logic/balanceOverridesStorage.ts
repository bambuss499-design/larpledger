import { createMMKV } from "react-native-mmkv";

/**
 * Persistence for the per-account balance override map (accountId -> decimal
 * amount string, e.g. { "bitcoin:...": "5" }).
 *
 * - Own MMKV instance: unrelated storage migrations/resets never touch it.
 * - Synchronous reads: overrides are dispatched into Redux at store setup, so
 *   the very first portfolio frame already reflects them (no flash of the real
 *   balance).
 * - Overrides are only ever written here, never into the synced accounts
 *   state, so account sync keeps managing the real balances underneath.
 */
const mmkv = createMMKV({ id: "balance-overrides" });

const STORAGE_KEY = "balanceOverrides";

export type BalanceOverrides = Record<string, string>;

export function loadBalanceOverrides(): BalanceOverrides {
  try {
    const raw = mmkv.getString(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const overrides: BalanceOverrides = {};
    for (const [accountId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === "string" && value.length > 0) {
        overrides[accountId] = value;
      }
    }
    return overrides;
  } catch {
    // Corrupt data must never block boot; start from no overrides.
    return {};
  }
}

export function saveBalanceOverrides(overrides: BalanceOverrides): void {
  try {
    mmkv.set(STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Persistence is best-effort; the in-memory state stays authoritative.
  }
}
