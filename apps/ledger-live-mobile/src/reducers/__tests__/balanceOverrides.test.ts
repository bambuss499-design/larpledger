import { genAccount } from "@ledgerhq/ledger-wallet-framework/mocks/account";
import { getCryptoCurrencyById } from "@domain/entity-currency-crypto";
import type { Account } from "@ledgerhq/types-live";
import BigNumber from "bignumber.js";
import {
  importBalanceOverrides,
  resetAllBalanceOverrides,
  setBalanceOverride,
} from "~/actions/balanceOverrides";
import balanceOverridesReducer, {
  balanceOverridesSelector,
  INITIAL_BALANCE_OVERRIDES,
} from "../balanceOverrides";
import { accountsSelector } from "../accounts";
import type { State } from "../types";

const bitcoin = getCryptoCurrencyById("bitcoin");
const ethereum = getCryptoCurrencyById("ethereum");

const BTC_ACCOUNT: Account = genAccount("balance-overrides-btc", {
  currency: bitcoin,
  operationsSize: 2,
});
const ETH_ACCOUNT: Account = genAccount("balance-overrides-eth", {
  currency: ethereum,
  operationsSize: 0,
});

function withOverrides(
  active: Account[],
  byId: Record<string, string>,
): State {
  return {
    accounts: { active },
    balanceOverrides: { byId },
  } as unknown as State;
}

describe("balanceOverrides reducer", () => {
  it("sets, replaces and removes a single override", () => {
    let state = INITIAL_BALANCE_OVERRIDES;
    state = balanceOverridesReducer(
      state,
      setBalanceOverride({ accountId: "a", value: "5" }),
    );
    expect(state.byId).toEqual({ a: "5" });

    state = balanceOverridesReducer(
      state,
      setBalanceOverride({ accountId: "a", value: "7.25" }),
    );
    expect(state.byId).toEqual({ a: "7.25" });

    state = balanceOverridesReducer(
      state,
      setBalanceOverride({ accountId: "a", value: null }),
    );
    expect(state.byId).toEqual({});
  });

  it("resets everything at once", () => {
    const state = balanceOverridesReducer(
      { byId: { a: "1", b: "2" } },
      resetAllBalanceOverrides(),
    );
    expect(state.byId).toEqual({});
  });

  it("imports a persisted map", () => {
    const state = balanceOverridesReducer(
      INITIAL_BALANCE_OVERRIDES,
      importBalanceOverrides({ byId: { x: "0.5" } }),
    );
    expect(state.byId).toEqual({ x: "0.5" });
  });
});

describe("accountsSelector with balance overrides", () => {
  it("returns the raw array untouched when no override exists", () => {
    const active = [BTC_ACCOUNT, ETH_ACCOUNT];
    const state = withOverrides(active, {});
    expect(accountsSelector(state)).toBe(active);
  });

  it("maps the overridden account to a new object with a BigNumber balance", () => {
    const state = withOverrides([BTC_ACCOUNT, ETH_ACCOUNT], { [BTC_ACCOUNT.id]: "5" });
    const result = accountsSelector(state);

    expect(result).toHaveLength(2);
    const btc = result.find(a => a.id === BTC_ACCOUNT.id);
    expect(BigNumber.isBigNumber(btc?.balance)).toBe(true);
    expect(btc?.balance.toString()).toBe("5");
    expect(btc?.balance).toBeInstanceOf(BigNumber);

    // The non-overridden account keeps its identity and value.
    const eth = result.find(a => a.id === ETH_ACCOUNT.id);
    expect(eth).toBe(ETH_ACCOUNT);
  });

  it("keeps referential stability across calls with identical inputs", () => {
    const state = withOverrides([BTC_ACCOUNT], { [BTC_ACCOUNT.id]: "5" });
    const first = accountsSelector(state);
    const second = accountsSelector(state);
    expect(second).toBe(first);
  });

  it("returns the raw array when the override equals the real balance", () => {
    const active = [BTC_ACCOUNT];
    const state = withOverrides(active, { [BTC_ACCOUNT.id]: BTC_ACCOUNT.balance.toString() });
    expect(accountsSelector(state)).toBe(active);
  });

  it("ignores invalid override values", () => {
    const active = [BTC_ACCOUNT];
    const state = withOverrides(active, { [BTC_ACCOUNT.id]: "not-a-number" });
    expect(accountsSelector(state)).toBe(active);
  });

  it("applies the override again after a sync writes the real balance", () => {
    const state = withOverrides([BTC_ACCOUNT], { [BTC_ACCOUNT.id]: "5" });
    const overridden = accountsSelector(state)[0];
    expect(overridden.balance.toString()).toBe("5");

    // Simulate a sync that replaces the account (new reference, real balance).
    const synced: Account = { ...BTC_ACCOUNT, balance: new BigNumber("1.23") };
    const afterSync = withOverrides([synced], { [BTC_ACCOUNT.id]: "5" });
    expect(accountsSelector(afterSync)[0].balance.toString()).toBe("5");

    // And dropping the override exposes the synced balance again.
    expect(accountsSelector(withOverrides([synced], {}))[0].balance.toString()).toBe("1.23");
  });
});

describe("balanceOverridesSelector", () => {
  it("tolerates states without the slice (legacy test states)", () => {
    const state = { accounts: { active: [] } } as unknown as State;
    expect(balanceOverridesSelector(state)).toEqual({});
  });
});
