import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  type TextInput as TextInputType,
  View,
} from "react-native";
import BigNumber from "bignumber.js";
import { Box, Text } from "@ledgerhq/lumen-ui-rnative";
import { useTheme } from "@react-navigation/native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { Trans, useTranslation } from "~/context/Locale";
import { useDispatch, useSelector } from "~/context/hooks";
import type { Account } from "@ledgerhq/types-live";
import type { Currency } from "@domain/entity-currency";
import { FIAT_CURRENCIES_BY_TICKER, type FiatCurrency } from "@domain/entity-currency-fiat";
import { useSendAmount } from "@features/platform-market-countervalues";
import { accountsSelector } from "~/reducers/accounts";
import { balanceOverridesSelector } from "~/reducers/balanceOverrides";
import { useAccountName } from "~/reducers/wallet";
import { counterValueCurrencySelector, counterValueIdOf } from "~/reducers/settings";
import { setCountervalue } from "~/actions/settings";
import { resetAllBalanceOverrides, setBalanceOverride } from "~/actions/balanceOverrides";
import Button from "~/components/wrappedUi/Button";
import QueuedDrawer from "~/components/QueuedDrawer";

const SHEET_CURRENCY_TICKERS = ["USD", "EUR", "GBP", "CHF"] as const;

const MIN_TOUCH_TARGET = 44;

function parseAmount(text: string): BigNumber | null {
  if (text.length === 0) return null;
  const value = new BigNumber(text);
  if (!value.isFinite() || value.isNegative()) return null;
  return value;
}

/** Plain numeric input: digits and a single decimal point only, no separators. */
function sanitizeAmountInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, "");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
}

function selectAllOnFocus(input: TextInputType | null, value: string) {
  if (!input) return;
  // React Native has no select-all API: request an explicit selection covering
  // the whole value right after focus so the next keystroke replaces it.
  requestAnimationFrame(() => {
    input.setNativeProps({ selection: { start: 0, end: value.length } });
  });
}

function formatFiat(value: BigNumber, fiatCurrency: Currency): string {
  if (!value.isFinite()) return "";
  const magnitude =
    "units" in fiatCurrency && fiatCurrency.units?.[0] && "magnitude" in fiatCurrency.units[0]
      ? fiatCurrency.units[0].magnitude
      : 2;
  return value.toFixed(magnitude);
}

type RowProps = {
  account: Account;
  isOpen: boolean;
};

function BalanceEditorRow({ account, isOpen }: RowProps) {
  const { t } = useTranslation();
  const dispatch = useDispatch();
  const { colors } = useTheme();
  // The account model has no inline name: display names live in the wallet slice.
  const accountName = useAccountName(account);
  const override = useSelector(state => balanceOverridesSelector(state)[account.id]);
  const counterValueCurrency = useSelector(counterValueCurrencySelector);
  // Prefill source and per-row reset target: the balance as displayed (equals
  // the synced balance whenever no override is set).
  const selectedBalance = useSelector(state => {
    const found = accountsSelector(state).find(a => a.id === account.id);
    return found ? found.balance : account.balance;
  });

  const [cryptoDraft, setCryptoDraft] = useState("");
  const [fiatDraft, setFiatDraft] = useState("");
  const [cryptoFocused, setCryptoFocused] = useState(false);
  const [fiatFocused, setFiatFocused] = useState(false);
  const cryptoRef = useRef<TextInputType>(null);
  const fiatRef = useRef<TextInputType>(null);

  const displayedCrypto = cryptoFocused ? cryptoDraft : (override ?? selectedBalance).toString();
  const cryptoAmount = parseAmount(displayedCrypto) ?? new BigNumber(0);
  const { fiatAmount, calculateCryptoAmount } = useSendAmount({
    cryptoCurrency: account.currency,
    fiatCurrency: counterValueCurrency,
    cryptoAmount,
  });
  const displayedFiat = fiatFocused ? fiatDraft : formatFiat(fiatAmount, counterValueCurrency);

  // Drop any in-progress drafts when the sheet (re)opens so the fields always
  // start from the persisted override or the real balance.
  useEffect(() => {
    if (isOpen) {
      setCryptoFocused(false);
      setFiatFocused(false);
      setCryptoDraft("");
      setFiatDraft("");
    }
  }, [isOpen]);

  const onCryptoChange = useCallback(
    (text: string) => {
      const sanitized = sanitizeAmountInput(text);
      setCryptoDraft(sanitized);
      const parsed = parseAmount(sanitized);
      if (parsed) {
        dispatch(setBalanceOverride({ accountId: account.id, value: parsed.toString() }));
      }
    },
    [account.id, dispatch],
  );

  const onFiatChange = useCallback(
    (text: string) => {
      const sanitized = sanitizeAmountInput(text);
      setFiatDraft(sanitized);
      const parsed = parseAmount(sanitized);
      if (parsed) {
        const crypto = calculateCryptoAmount(parsed);
        if (crypto && crypto.isFinite() && !crypto.isNegative()) {
          dispatch(setBalanceOverride({ accountId: account.id, value: crypto.toString() }));
        }
      }
    },
    [account.id, calculateCryptoAmount, dispatch],
  );

  const onResetRow = useCallback(() => {
    dispatch(setBalanceOverride({ accountId: account.id, value: null }));
    setCryptoDraft("");
    setFiatDraft("");
  }, [account.id, dispatch]);

  const hasOverride = override !== undefined;

  return (
    <View style={[styles.row, { borderBottomColor: colors.border }]}>
      <Box style={styles.rowHeader}>
        <Text
          typography="body2"
          numberOfLines={1}
          style={[styles.rowName, { color: colors.text }]}
        >
          {accountName}
        </Text>
        <Pressable
          onPress={onResetRow}
          disabled={!hasOverride}
          hitSlop={8}
          style={[styles.resetButton, { opacity: hasOverride ? 1 : 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel={t("balanceEditor.reset")}
        >
          <Text typography="body2SemiBold" style={{ color: colors.primary }}>
            <Trans i18nKey="balanceEditor.reset" />
          </Text>
        </Pressable>
      </Box>
      <Box style={styles.fieldsRow}>
        <View style={styles.field}>
          <Text typography="body3" style={{ color: colors.text, opacity: 0.7 }}>
            {account.currency.ticker}
          </Text>
          <TextInput
            ref={cryptoRef}
            value={displayedCrypto}
            onChangeText={onCryptoChange}
            onFocus={() => {
              setCryptoDraft(displayedCrypto);
              setCryptoFocused(true);
              selectAllOnFocus(cryptoRef.current, displayedCrypto);
            }}
            onBlur={() => setCryptoFocused(false)}
            keyboardType="numeric"
            multiline={false}
            style={[styles.amountInput, { color: colors.text, borderColor: colors.border }]}
            testID={`balance-editor-crypto-${account.id}`}
            accessibilityLabel={account.currency.ticker}
          />
        </View>
        <View style={styles.field}>
          <Text typography="body3" style={{ color: colors.text, opacity: 0.7 }}>
            {counterValueCurrency.ticker}
          </Text>
          <TextInput
            ref={fiatRef}
            value={displayedFiat}
            onChangeText={onFiatChange}
            onFocus={() => {
              setFiatDraft(displayedFiat);
              setFiatFocused(true);
              selectAllOnFocus(fiatRef.current, displayedFiat);
            }}
            onBlur={() => {
              setFiatFocused(false);
              setFiatDraft("");
            }}
            keyboardType="numeric"
            multiline={false}
            style={[styles.amountInput, { color: colors.text, borderColor: colors.border }]}
            testID={`balance-editor-fiat-${account.id}`}
            accessibilityLabel={counterValueCurrency.ticker}
          />
        </View>
      </Box>
    </View>
  );
}

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

export default function BalanceEditorSheet({ isOpen, onClose }: Props) {
  const dispatch = useDispatch();
  const { colors } = useTheme();
  const accounts = useSelector(accountsSelector);
  const counterValueCurrency = useSelector(counterValueCurrencySelector);
  const selectedTicker = counterValueCurrency.ticker;

  const onResetAll = useCallback(() => {
    dispatch(resetAllBalanceOverrides());
  }, [dispatch]);

  const currencies = useMemo(
    () =>
      SHEET_CURRENCY_TICKERS.map(ticker => FIAT_CURRENCIES_BY_TICKER[ticker]).filter(
        (currency): currency is FiatCurrency => Boolean(currency),
      ),
    [],
  );

  const onSwipeDownClose = useCallback(() => {
    onClose();
  }, [onClose]);

  const closePanGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([12, 100000])
        .onEnd(event => {
          "worklet";
          if (event.translationY > 60 || event.velocityY > 800) {
            runOnJS(onSwipeDownClose)();
          }
        }),
    [onSwipeDownClose],
  );

  return (
    <QueuedDrawer isRequestingToBeOpened={isOpen} onClose={onClose}>
      {/* Swipe-down zone (grabber): the rows below scroll independently. */}
      <GestureDetector gesture={closePanGesture}>
        <View style={styles.swipeZone}>
          <View style={[styles.grabber, { backgroundColor: colors.border }]} />
        </View>
      </GestureDetector>
      <Box style={styles.currencyRow}>
        {currencies.map(currency => {
          const selected = currency.ticker === selectedTicker;
          return (
            <Pressable
              key={currency.ticker}
              onPress={() => dispatch(setCountervalue(counterValueIdOf(currency)))}
              style={[
                styles.currencyChip,
                {
                  backgroundColor: selected ? colors.primary : colors.card,
                  borderColor: colors.border,
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected }}
            >
              <Text
                typography="body2SemiBold"
                style={{ color: selected ? "#FFFFFF" : colors.text }}
              >
                {currency.ticker}
              </Text>
            </Pressable>
          );
        })}
      </Box>
      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        nestedScrollEnabled
      >
        {accounts.map(account => (
          <BalanceEditorRow key={account.id} account={account} isOpen={isOpen} />
        ))}
      </ScrollView>
      <View style={styles.footer}>
        <Button type="default" onPress={onResetAll} style={styles.footerButton}>
          <Trans i18nKey="balanceEditor.resetAll" />
        </Button>
      </View>
    </QueuedDrawer>
  );
}

const styles = StyleSheet.create({
  swipeZone: {
    alignItems: "center",
    justifyContent: "center",
    height: 32,
    width: "100%",
  },
  grabber: {
    width: 40,
    height: 4,
    borderRadius: 2,
  },
  currencyRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingBottom: 8,
    columnGap: 8,
    rowGap: 8,
  },
  currencyChip: {
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollArea: {
    flexGrow: 0,
    maxHeight: 420,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  row: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: MIN_TOUCH_TARGET,
  },
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  rowName: {
    flexShrink: 1,
    marginRight: 8,
  },
  resetButton: {
    minHeight: MIN_TOUCH_TARGET,
    minWidth: MIN_TOUCH_TARGET,
    paddingHorizontal: 8,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  fieldsRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    columnGap: 12,
    marginTop: 4,
  },
  field: {
    flex: 1,
  },
  amountInput: {
    minHeight: MIN_TOUCH_TARGET,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 20,
    fontWeight: "600",
    marginTop: 2,
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  footerButton: {
    minHeight: MIN_TOUCH_TARGET,
  },
});
