import { handleActions, ReducerMap } from "redux-actions";
import type { Action } from "redux-actions";
import {
  BalanceOverridesActionTypes,
  type BalanceOverridesImportPayload,
  type BalanceOverridesSetPayload,
} from "../actions/balanceOverrides";
import type { State } from "./types";

/**
 * Read-time balance overrides: accountId -> decimal amount string.
 * Applied by accountsSelector (reducers/accounts.ts) so rows, portfolio total,
 * graph and deltas recompute from the live countervalues while account sync
 * keeps writing the real balances into state.accounts untouched.
 */
export type BalanceOverridesState = {
  byId: Record<string, string>;
};

export const INITIAL_BALANCE_OVERRIDES: BalanceOverridesState = { byId: {} };

type Payload =
  | BalanceOverridesSetPayload
  | BalanceOverridesImportPayload
  | undefined
  | null;

const handlers: ReducerMap<BalanceOverridesState, Payload> = {
  [BalanceOverridesActionTypes.SET]: (state, action) => {
    const { accountId, value } = (action as Action<BalanceOverridesSetPayload>).payload ?? {};
    if (!accountId) return state;
    if (value === null) {
      if (!(accountId in state.byId)) return state;
      const byId = { ...state.byId };
      delete byId[accountId];
      return { byId };
    }
    if (state.byId[accountId] === value) return state;
    return { byId: { ...state.byId, [accountId]: value } };
  },
  [BalanceOverridesActionTypes.RESET_ALL]: state =>
    Object.keys(state.byId).length === 0 ? state : INITIAL_BALANCE_OVERRIDES,
  [BalanceOverridesActionTypes.IMPORT]: (state, action) => {
    const byId = (action as Action<BalanceOverridesImportPayload>).payload?.byId ?? {};
    return Object.keys(byId).length === 0 ? state : { byId };
  },
};

const balanceOverrides = handleActions<BalanceOverridesState, Payload>(
  handlers,
  INITIAL_BALANCE_OVERRIDES,
);

export default balanceOverrides;

export const balanceOverridesSelector = (state: State): Record<string, string> =>
  state.balanceOverrides?.byId ?? INITIAL_BALANCE_OVERRIDES.byId;
