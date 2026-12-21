import { renderHook, withFlagOverrides } from "@tests/test-renderer";
import type { State } from "~/reducers/types";
import { useNoNanoBuyNanoWallScreenOptions } from "./NoNanoBuyNanoWall";

type TestStateOverrides = {
  hasCompletedOnboarding?: boolean;
  hasOrderedNano?: boolean;
  readOnlyModeEnabled?: boolean;
  lazyOnboarding?: boolean;
};

const overrideInitialState = ({
  hasCompletedOnboarding = true,
  hasOrderedNano = false,
  readOnlyModeEnabled = true,
  lazyOnboarding = false,
}: TestStateOverrides = {}) =>
  withFlagOverrides(
    {
      lwmWallet40: {
        params: {
          lazyOnboarding,
        },
      },
    },
    (state: State): State => ({
      ...state,
      settings: {
        ...state.settings,
        hasCompletedOnboarding,
        hasOrderedNano,
        readOnlyModeEnabled,
      },
    }),
  );

describe("useNoNanoBuyNanoWallScreenOptions", () => {
  it("never gates: onboarding not completed, read only mode disabled", () => {
    const { result } = renderHook(() => useNoNanoBuyNanoWallScreenOptions(), {
      overrideInitialState: overrideInitialState({
        hasCompletedOnboarding: false,
        readOnlyModeEnabled: false,
      }),
    });

    expect(result.current).toEqual({});
  });

  it("never gates: onboarding not completed, read only mode enabled", () => {
    const { result } = renderHook(() => useNoNanoBuyNanoWallScreenOptions(), {
      overrideInitialState: overrideInitialState({
        hasCompletedOnboarding: false,
        readOnlyModeEnabled: true,
      }),
    });

    expect(result.current).toEqual({});
  });

  it("never gates: onboarding completed, read only mode disabled", () => {
    const { result } = renderHook(() => useNoNanoBuyNanoWallScreenOptions(), {
      overrideInitialState: overrideInitialState({
        hasCompletedOnboarding: true,
        readOnlyModeEnabled: false,
      }),
    });

    expect(result.current).toEqual({});
  });

  it("never gates: onboarding completed, read only mode enabled, lazy onboarding enabled", () => {
    const { result } = renderHook(() => useNoNanoBuyNanoWallScreenOptions(), {
      overrideInitialState: overrideInitialState({
        hasCompletedOnboarding: true,
        lazyOnboarding: true,
        readOnlyModeEnabled: true,
      }),
    });

    expect(result.current).toEqual({});
  });

  it("never gates to buy device: onboarding completed, read only, no nano ordered", () => {
    const { result } = renderHook(() => useNoNanoBuyNanoWallScreenOptions(), {
      overrideInitialState: overrideInitialState({
        hasCompletedOnboarding: true,
        hasOrderedNano: false,
        lazyOnboarding: false,
        readOnlyModeEnabled: true,
      }),
    });

    expect(result.current).toEqual({});
  });

  it("never gates to post buy setup: onboarding completed, read only, nano ordered", () => {
    const { result } = renderHook(() => useNoNanoBuyNanoWallScreenOptions(), {
      overrideInitialState: overrideInitialState({
        hasCompletedOnboarding: true,
        hasOrderedNano: true,
        lazyOnboarding: false,
        readOnlyModeEnabled: true,
      }),
    });

    expect(result.current).toEqual({});
  });
});
