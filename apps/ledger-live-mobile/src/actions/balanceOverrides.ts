import { createAction } from "redux-actions";

export const BalanceOverridesActionTypes = {
  SET: "balanceOverrides/SET",
  RESET_ALL: "balanceOverrides/RESET_ALL",
  IMPORT: "balanceOverrides/IMPORT",
} as const;

export type BalanceOverridesSetPayload = {
  accountId: string;
  /** Decimal string to hold for the account, or null to drop the override. */
  value: string | null;
};

export type BalanceOverridesImportPayload = {
  byId: Record<string, string>;
};

export const setBalanceOverride = createAction<BalanceOverridesSetPayload>(
  BalanceOverridesActionTypes.SET,
);

export const resetAllBalanceOverrides = createAction(BalanceOverridesActionTypes.RESET_ALL);

/** Boot-time hydration from MMKV (already persisted, do not re-save). */
export const importBalanceOverrides = createAction<BalanceOverridesImportPayload>(
  BalanceOverridesActionTypes.IMPORT,
);
