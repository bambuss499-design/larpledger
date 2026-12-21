import React, { useCallback, useState } from "react";
import { View, StyleSheet } from "react-native";
import { LongPressGestureHandler } from "react-native-gesture-handler";
import * as Haptics from "expo-haptics";
import BalanceEditorSheet from "~/components/BalanceEditorSheet";

/**
 * Root-level 2s long-press wrapper around the app content.
 *
 * A LongPressGestureHandler hosts the whole tree: a press held for 2000ms
 * (even started over scrollviews/rows) fires one haptic tick and opens the
 * balance editor sheet. Quick taps and scrolls complete or cancel the handler
 * long before it activates, so it never eats them.
 */
const LONG_PRESS_DELAY_MS = 2000;
// Small movement tolerance so a steady hold on a touch screen still activates.
const LONG_PRESS_MAX_DELTA = 24;

type Props = {
  children: React.ReactNode;
};

export default function BalanceEditGesture({ children }: Props) {
  const [isSheetOpen, setSheetOpen] = useState(false);

  const openSheet = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSheetOpen(true);
  }, []);

  const closeSheet = useCallback(() => setSheetOpen(false), []);

  return (
    <LongPressGestureHandler
      minDurationMs={LONG_PRESS_DELAY_MS}
      maxDeltaX={LONG_PRESS_MAX_DELTA}
      maxDeltaY={LONG_PRESS_MAX_DELTA}
      onActivated={openSheet}
    >
      <View style={styles.root}>
        {children}
        <BalanceEditorSheet isOpen={isSheetOpen} onClose={closeSheet} />
      </View>
    </LongPressGestureHandler>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
