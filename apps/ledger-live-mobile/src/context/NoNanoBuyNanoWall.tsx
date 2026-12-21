import { NativeStackNavigationOptions } from "@react-navigation/native-stack";
import { useWalletFeaturesConfig } from "@features/platform-feature-flags";

/** Get options to spread in a Stack.Screen you want to have a wall preventing
 * to access it when you are in a read only mode or "ordered a nano" mode.
 *
 * The wall is intentionally disabled: with read-only mode on by default the
 * app must boot and navigate straight to the portfolio without pushing
 * "get started / set up your Ledger device" screens in front of anything.
 * Screens keep their own read-only behavior instead of being replaced by the
 * buy-device or post-purchase setup navigators.
 */
export const useNoNanoBuyNanoWallScreenOptions = ():
  | {
      component: () => React.JSX.Element;
      options: NativeStackNavigationOptions;
    }
  | object => {
  // Keeps the feature-flag read (and the hook contract) in place without ever
  // substituting a screen.
  useWalletFeaturesConfig("mobile");
  return {};
};
