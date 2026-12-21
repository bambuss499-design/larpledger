import React from "react";
import { View } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { renderWithReactQuery, screen } from "@tests/test-renderer";
import * as analytics from "~/analytics";
import { trackPage } from "@shared/analytics";
import { AnalyticsConsentDrawer } from "../index";
import { withConsentDrawerOpeningFresh, withConsentDrawerState } from "../__tests__/helpers";
import { ScreenName } from "~/const";
import type { State } from "~/reducers/types";

const Stack = createNativeStackNavigator();

/**
 * Minimal Portfolio-shaped screen: same mount order as Portfolio (list stub +
 * consent drawer) without pulling Swap / QuickActions.
 */
function PortfolioScreenWithConsentDrawer() {
  return (
    <View>
      <View testID="portfolio-stub" />
      <AnalyticsConsentDrawer />
    </View>
  );
}

function IntegrationNavigator() {
  return (
    <Stack.Navigator initialRouteName="Portfolio">
      <Stack.Screen name="Portfolio" component={PortfolioScreenWithConsentDrawer} />
    </Stack.Navigator>
  );
}

const composePortfolioOverrides =
  (extra: Parameters<typeof withConsentDrawerState>[0]) => (state: State) =>
    withConsentDrawerState(extra)(state);

const ANALYTICS_CONSENT_DRAWER_PAGE = "Analytics consent drawer";
const FRESH_CONSENT_TITLE = "Help us improve Ledger";
const RECONFIRM_TITLE = "Continue improving Ledger?";
const PRIVACY_UPDATE_TITLE = "We're updating our privacy policy";

/** Wait until the portfolio screen has rendered (mount + navigation focus effects). */
async function settleConsentEffects() {
  await screen.findByTestId("portfolio-stub");
}

function expectDrawerNeverOffered(title: string) {
  expect(screen.queryByText(title)).toBeNull();
  expect(trackPage).not.toHaveBeenCalledWith(
    expect.objectContaining({ name: "Analytics consent" }),
    expect.anything(),
  );
}

/**
 * The build bypasses all onboarding / sign-in / analytics-consent gates: boot
 * goes straight to the portfolio and the consent drawer is never offered, no
 * matter which consent state is stored.
 */
describe("AnalyticsConsentDrawer on Portfolio (consent gates bypassed)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("does not open the fresh-consent drawer and leaves analytics untouched", async () => {
    const { store } = renderWithReactQuery(<IntegrationNavigator />, {
      overrideInitialState: composePortfolioOverrides({
        hasCompletedOnboarding: true,
        analyticsOptInEnabled: true,
        analyticsEnabled: false,
        personalizedRecommendationsEnabled: false,
        consentDate: null,
        privacyPolicyVersion: 1,
      }),
    });

    await settleConsentEffects();

    expectDrawerNeverOffered(FRESH_CONSENT_TITLE);
    expect(store.getState().settingsPrivacy.analytics).toBe(false);
    expect(store.getState().settingsPrivacy.personalizedRecommendations).toBe(false);
    expect(analytics.updateIdentify).not.toHaveBeenCalled();
  });

  it("does not open the reconfirmation drawer", async () => {
    const { store } = renderWithReactQuery(<IntegrationNavigator />, {
      overrideInitialState: composePortfolioOverrides({
        hasCompletedOnboarding: true,
        analyticsOptInEnabled: true,
        analyticsEnabled: true,
        personalizedRecommendationsEnabled: true,
        consentDate: null,
        privacyPolicyVersion: 1,
      }),
    });

    await settleConsentEffects();

    expectDrawerNeverOffered(RECONFIRM_TITLE);
    expect(store.getState().settingsPrivacy.analytics).toBe(true);
    expect(analytics.updateIdentify).not.toHaveBeenCalled();
  });

  it("does not open the privacy-policy update drawer", async () => {
    const { store } = renderWithReactQuery(<IntegrationNavigator />, {
      overrideInitialState: composePortfolioOverrides({
        hasCompletedOnboarding: true,
        analyticsOptInEnabled: true,
        analyticsEnabled: true,
        personalizedRecommendationsEnabled: true,
        privacyPolicyVersion: 1,
        consentDate: new Date("2024-01-01T00:00:00.000Z").toISOString(),
        analyticsOptInParams: { policyVersion: "1.1" },
      }),
    });

    await settleConsentEffects();

    expectDrawerNeverOffered(PRIVACY_UPDATE_TITLE);
    expect(analytics.updateIdentify).not.toHaveBeenCalled();
  });

  it("does not open even when onboarding is marked incomplete", async () => {
    renderWithReactQuery(<IntegrationNavigator />, {
      overrideInitialState: (state: State) =>
        withConsentDrawerOpeningFresh({ hasCompletedOnboarding: false })(state),
    });

    await settleConsentEffects();

    expectDrawerNeverOffered(FRESH_CONSENT_TITLE);
    expect(analytics.updateIdentify).not.toHaveBeenCalled();
  });
});
