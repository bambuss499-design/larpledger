import { track } from "@shared/analytics";
import { act, renderHook, waitFor } from "@tests/test-renderer";
import { NavigatorName, ScreenName } from "~/const";
import { updateIdentify } from "~/analytics";
import {
  ANALYTICS_CONSENT_DRAWER_ANALYTICS_PAGE,
  useAnalyticsConsentDrawerViewModel,
} from "../hooks/useAnalyticsConsentDrawerViewModel";
import { withConsentDrawerOpeningFresh, withConsentDrawerState } from "./helpers";

const mockNavigate = jest.fn();
const mockUseIsFocused = jest.fn(() => true);

jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ navigate: mockNavigate }),
  useIsFocused: () => mockUseIsFocused(),
}));

/**
 * The build bypasses all onboarding / sign-in / analytics-consent gates: the
 * consent drawer must never be offered, whatever consent state is stored.
 */
describe("useAnalyticsConsentDrawerViewModel (consent gates bypassed)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockUseIsFocused.mockReturnValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe("never offers the drawer", () => {
    const openerStates: Array<[string, ReturnType<typeof withConsentDrawerState>]> = [
      ["fresh consent is needed", withConsentDrawerOpeningFresh()],
      [
        "consent reconfirmation is needed",
        withConsentDrawerState({
          analyticsEnabled: true,
          personalizedRecommendationsEnabled: true,
          privacyPolicyVersion: 1,
          consentDate: null,
        }),
      ],
      [
        "a privacy policy update is pending",
        withConsentDrawerState({
          analyticsEnabled: true,
          personalizedRecommendationsEnabled: true,
          privacyPolicyVersion: 1,
          consentDate: new Date("2024-01-01T00:00:00.000Z").toISOString(),
          analyticsOptInParams: { policyVersion: "1.1" },
        }),
      ],
      [
        "the stored consent date is corrupted",
        withConsentDrawerState({
          analyticsEnabled: true,
          personalizedRecommendationsEnabled: true,
          privacyPolicyVersion: 1,
          consentDate: "yesterday",
        }),
      ],
      [
        "onboarding is not completed",
        withConsentDrawerState({ hasCompletedOnboarding: false }),
      ],
    ];

    it.each(openerStates)("stays closed when %s", async (_label, overrideInitialState) => {
      const { result } = renderHook(() => useAnalyticsConsentDrawerViewModel(), {
        overrideInitialState,
      });

      await act(async () => {
        jest.runOnlyPendingTimers();
      });

      await waitFor(() => {
        expect(result.current.phase).toBe("closed");
      });
      expect(result.current.isDrawerOpen).toBe(false);
      // Closing an already-closed drawer is silent: nothing was ever shown.
      expect(track).not.toHaveBeenCalledWith(
        "drawer_closed",
        expect.objectContaining({ page: ANALYTICS_CONSENT_DRAWER_ANALYTICS_PAGE }),
      );
    });

    it("stays closed when the screen loses focus", async () => {
      mockUseIsFocused.mockReturnValue(false);
      const { result } = renderHook(() => useAnalyticsConsentDrawerViewModel(), {
        overrideInitialState: withConsentDrawerOpeningFresh(),
      });

      await act(async () => {
        jest.runOnlyPendingTimers();
      });

      expect(result.current.phase).toBe("closed");
      expect(result.current.isDrawerOpen).toBe(false);
    });
  });

  describe("handlers stay functional when invoked programmatically", () => {
    it("applyOptIn dispatches opt-in settings and closes", async () => {
      const { result, store } = renderHook(() => useAnalyticsConsentDrawerViewModel(), {
        overrideInitialState: withConsentDrawerOpeningFresh(),
      });

      await act(async () => {
        await result.current.applyOptIn();
      });

      const { settings, settingsPrivacy } = store.getState();
      expect(settingsPrivacy.analytics).toBe(true);
      expect(settingsPrivacy.personalizedRecommendations).toBe(true);
      expect(settings.hasSeenAnalyticsOptInPrompt).toBe(true);
      expect(settingsPrivacy.consent.privacyPolicyVersion).toBe("1.0");
      expect(settingsPrivacy.consent.consentDate).not.toBeNull();
      expect(result.current.phase).toBe("closed");
      expect(track).toHaveBeenCalledWith(
        "button_clicked",
        {
          button: "analytics_consent_opt_in",
          page: ANALYTICS_CONSENT_DRAWER_ANALYTICS_PAGE,
          privacyPolicyVersion: "1.0",
        },
        { mandatory: true },
      );
      expect(updateIdentify).toHaveBeenCalled();
    });

    it("applyOptOut dispatches opt-out settings and closes", async () => {
      const { result, store } = renderHook(() => useAnalyticsConsentDrawerViewModel(), {
        overrideInitialState: withConsentDrawerOpeningFresh(),
      });

      await act(async () => {
        await result.current.applyOptOut();
      });

      const { settings, settingsPrivacy } = store.getState();
      expect(settingsPrivacy.analytics).toBe(false);
      expect(settingsPrivacy.personalizedRecommendations).toBe(false);
      expect(settings.hasSeenAnalyticsOptInPrompt).toBe(true);
      expect(result.current.phase).toBe("closed");
      expect(track).toHaveBeenCalledWith(
        "button_clicked",
        {
          button: "analytics_consent_opt_out",
          page: ANALYTICS_CONSENT_DRAWER_ANALYTICS_PAGE,
          privacyPolicyVersion: "1.0",
        },
        { mandatory: true },
      );
    });

    it("onSetPreferences navigates to analytics preferences and closes", async () => {
      const { result } = renderHook(() => useAnalyticsConsentDrawerViewModel(), {
        overrideInitialState: withConsentDrawerOpeningFresh(),
      });

      act(() => {
        result.current.onSetPreferences();
      });

      expect(result.current.phase).toBe("closed");
      expect(mockNavigate).toHaveBeenCalledWith(NavigatorName.Settings, {
        screen: ScreenName.AnalyticsPreferencesSettings,
        params: { initialTogglesOff: true },
      });
    });

    it("handleCloseDrawer on an already-closed drawer stays silent", () => {
      const { result } = renderHook(() => useAnalyticsConsentDrawerViewModel(), {
        overrideInitialState: withConsentDrawerState(),
      });

      act(() => {
        result.current.handleCloseDrawer();
      });

      expect(result.current.phase).toBe("closed");
      expect(track).not.toHaveBeenCalledWith(
        "drawer_closed",
        expect.objectContaining({ page: ANALYTICS_CONSENT_DRAWER_ANALYTICS_PAGE }),
      );
    });
  });
});
