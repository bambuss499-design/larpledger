#!/usr/bin/env bash
# CI emulator verification for the Ledger Live long-press balance editor work.
#
#   verify.sh phase1 <signed-release.apk>  — boot to portfolio, onboarding gates,
#         no demo/mock/sample text, 2s long-press sheet, countervalue chip
#         persistence across relaunch (delivered artifact, no e2e hooks).
#   verify.sh phase2 <e2everify.apk>       — same boot checks plus a seeded
#         Bitcoin account (stock e2e bridge importAccounts), edit the crypto
#         amount, assert the fiat field converts at a live rate, relaunch and
#         assert the override survives (and still wins over a re-imported
#         balance pushed by the bridge on reconnect).
# No -u (nounset): expansion errors kill bash WITHOUT firing the ERR trap
# and without any ::error:: output — exactly the silent exit-1 seen in CI.
set -eo pipefail

# Catch every unhandled failure (set -e) and surface line + command as an
# annotation — job logs are not readable from the session.
trap 'echo "::error::[$MODE] died at line $LINENO: $BASH_COMMAND"' ERR

# Each CI step is a fresh shell — make sure the Android tools the boot step
# installed are reachable here too (adb is what fails with exit 127 otherwise).
if [ -n "${ANDROID_HOME:-}" ]; then
  export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
fi
if ! command -v adb >/dev/null 2>&1; then
  echo "::error::adb not found on PATH (ANDROID_HOME=${ANDROID_HOME:-unset})"
  exit 127
fi

PKG=com.ledger.live
UI=/tmp/ui.xml
MODE="${1:?usage: verify.sh phase1|phase2 <apk-or-dir>}"
APK="${2:?usage: verify.sh phase1|phase2 <apk-or-dir>}"

log() { echo "[verify:$MODE] $*"; }

# Failure diagnostics: which window is focused, is the app process alive,
# what does logcat say (FULL buffer — ReactNativeJS lines from minutes ago
# scroll out of a -t 300 tail), and what the dumped tree actually contains.
diag() {
  echo "--- diag ---"
  adb shell dumpsys window 2>/dev/null | grep -E 'mCurrentFocus|mFocusedApp' | head -3 | sed 's/^/focus: /' || true
  if adb shell pidof "$PKG" >/dev/null 2>&1; then
    echo "app process: ALIVE pid=$(adb shell pidof "$PKG" | tr -d '\r')"
  else
    echo "app process: ABSENT"
  fi
  adb logcat -d 2>/dev/null | grep -E 'ReactNativeJS|FATAL EXCEPTION|ReactNative:|createReactContextInBackground' | grep -v AccessibilityNodeInfoDumper | tail -40 | sed 's/^/logcat: /' || true
  grep -oE 'package="[^"]*"' "$UI" 2>/dev/null | sort -u | sed 's/^/dump-pkg: /' || true
  echo "dump-nodes: $(grep -oE '<node ' "$UI" 2>/dev/null | wc -l)"
  echo "classes: $(grep -oE 'class="[^"]*"' "$UI" 2>/dev/null | sort | uniq -c | sort -rn | head -8 | tr '\n' ';')"
  echo "non-empty-texts: $(grep -oE 'text="[^"]+"' "$UI" 2>/dev/null | grep -v 'text=""' | head -10 | tr '\n' ';')"
  echo "--- end diag ---"
}

fail() {
  local d
  d="$(diag 2>/dev/null | tr '\n' '|' | tail -c 3400)"
  echo "::error::[$MODE] $*"
  echo "::error::[$MODE] diag: $d"
  adb shell uiautomator dump /sdcard/ui-fail.xml >/dev/null 2>&1 || true
  adb pull /sdcard/ui-fail.xml "/tmp/ui-${MODE}-fail.xml" >/dev/null 2>&1 || true
  adb exec-out screencap -p > "/tmp/${MODE}-fail-screen.png" 2>/dev/null || true
  exit 1
}

# Builds produce per-ABI APKs (universalApk false); the emulator is x86_64, so
# when given a directory pick the APK that actually ships x86_64 native libs.
resolve_apk() {
  local p="$1" a
  if [ -d "$p" ]; then
    while IFS= read -r a; do
      if unzip -l "$a" 2>/dev/null | grep -q 'lib/x86_64/'; then
        printf '%s' "$a"
        return 0
      fi
    done < <(find "$p" -name '*.apk')
    find "$p" -name '*.apk' | head -1
  else
    printf '%s' "$p"
  fi
}
APK="$(resolve_apk "$APK")"
[ -n "$APK" ] && [ -f "$APK" ] || fail "no APK found"
log "target APK: $APK"

dump() {
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1 || { sleep 2; continue; }
    adb pull /sdcard/ui.xml "$UI" >/dev/null 2>&1 || { sleep 2; continue; }
    [ -s "$UI" ] && return 0
    sleep 2
  done
  fail "uiautomator dump failed repeatedly"
}

# Only text and content-desc values — i.e. what a user can actually see.
visible_strings() {
  grep -oE '(text|content-desc)="[^"]*"' "$UI" \
    | sed -E 's/^[a-z-]+="//; s/"$//' | tr '[:upper:]' '[:lower:]'
}

wait_for() { # <grep -E regex over visible strings> <timeout s>
  # NOTE: `local a=1 b=$((a+1))` expands every word BEFORE local runs, so the
  # timeout must be computed in a separate statement or end == SECONDS.
  local re t end
  re="$1"
  t="${2:-90}"
  end=$((SECONDS + t))
  while ((SECONDS < end)); do
    dump
    if visible_strings | grep -qE "$re"; then
      log "found /$re/"
      return 0
    fi
    sleep 3
  done
  fail "timeout after ${t}s waiting for /$re/; visible: $(visible_strings | head -40 | tr '\n' '|')"
}

wait_absent() { # <regex> — passes once the text is gone (navigation settle)
  local re t end
  re="$1"
  t="${2:-60}"
  end=$((SECONDS + t))
  while ((SECONDS < end)); do
    dump
    if ! visible_strings | grep -qiE "$re"; then
      log "absent /$re/"
      return 0
    fi
    sleep 3
  done
  fail "still visible after ${t}s: /$re/; visible: $(visible_strings | head -40 | tr '\n' '|')"
}

absent() { # <regex> — must NOT be visible
  dump
  if visible_strings | grep -qiE "$1"; then
    visible_strings | grep -iE "$1" | head -5 >&2
    fail "forbidden visible text matching /$1/"
  fi
  log "absent ok: /$1/"
}

no_forbidden_words() {
  dump
  local hits
  hits="$(visible_strings | grep -E 'demo|mock|sample' || true)"
  if [ -n "$hits" ]; then
    printf '%s\n' "$hits" >&2
    fail "demo/mock/sample visible in the UI"
  fi
  log "no demo/mock/sample text visible"
}

node_line() { # <regex over a whole <node …> tag> → first matching node tag
  grep -oE '<node[^>]*>' "$UI" | grep -E "$1" | head -1 || true
}

node_line_last() { # last match — modal windows are dumped after the activity
  grep -oE '<node[^>]*>' "$UI" | grep -E "$1" | tail -1 || true
}

chip_selected() { # <ticker> — the chip node itself carries text + selected
  grep -oE '<node[^>]*>' "$UI" \
    | grep -F "text=\"$1\"" | grep -F 'selected="true"' | grep -q .
}

bounds_of_node() { # <node tag string> → "x1 y1 x2 y2"
  printf '%s' "$1" | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' \
    | grep -oE '[0-9]+' | tr '\n' ' '
}

bounds_of() { # <node regex> → "x1 y1 x2 y2"
  local node b
  node="$(node_line "$1")"
  [ -n "$node" ] || fail "no node matching /$1/"
  b="$(printf '%s' "$node" | grep -oE 'bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | grep -oE '[0-9]+' | tr '\n' ' ')"
  printf '%s' "$b"
}

tap_node() { # <node regex>
  local b x1 y1 x2 y2
  b="$(bounds_of "$1")"
  read -r x1 y1 x2 y2 <<<"$b"
  log "tap $(( (x1 + x2) / 2 )),$(( (y1 + y2) / 2 )) (/$1/)"
  adb shell input tap "$(( (x1 + x2) / 2 ))" "$(( (y1 + y2) / 2 ))"
  sleep 2
}

screen_wh() {
  local size
  size="$(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | head -1)"
  W="${size%x*}"
  H="${size#*x}"
}

long_press_center() {
  screen_wh
  local x=$((W / 2)) y=$((H * 55 / 100))
  log "long-press ${x},${y} for 2200ms"
  adb shell input swipe "$x" "$y" "$x" "$y" 2200
  sleep 3
}

sheet_open() {
  dump
  visible_strings | grep -qx "reset all"
}

wait_sheet_open() {
  local end=$((SECONDS + 40))
  while ((SECONDS < end)); do
    sheet_open && { log "sheet open (Reset all visible)"; return 0; }
    sleep 2
  done
  fail "balance editor sheet did not open after the 2s long-press; visible: $(visible_strings | head -40 | tr '\n' '|')"
}

close_sheet() {
  # 1) Android back (QueuedDrawer onRequestClose), 2) header X, 3) backdrop tap.
  adb shell input keyevent 4
  sleep 2
  if ! sheet_open; then log "sheet closed via back"; return 0; fi
  tap_node 'resource-id="[^"]*modal-close-button"'
  if ! sheet_open; then log "sheet closed via close button"; return 0; fi
  screen_wh
  adb shell input tap "$((W / 2))" 80
  sleep 2
  if ! sheet_open; then log "sheet closed via backdrop"; return 0; fi
  fail "sheet could not be closed"
}

fiat_of() { # <node regex> → digits/dot payload of the field's text ("" if zero-ish)
  local node v
  node="$(node_line "$1")"
  v="$(printf '%s' "$node" | grep -oE 'text="[^"]*"' | head -1 | sed -E 's/^text="//; s/"$//')"
  printf '%s' "$v"
}

fiat_is_positive() {
  local v int
  v="$(fiat_of "$2")"
  v="$(printf '%s' "$v" | tr -cd '0-9.,')"
  v="${v//,/}"
  int="${v%%.*}"
  [ -n "$int" ] && [ "$int" -gt 0 ] 2>/dev/null
}

wait_fiat_positive() { # <node regex> <timeout>
  local t end
  t="${2:-90}"
  end=$((SECONDS + t))
  while ((SECONDS < end)); do
    dump
    if fiat_is_positive x "$1"; then
      log "fiat field positive: $(fiat_of "$1")"
      return 0
    fi
    sleep 3
  done
  fail "fiat field never became non-zero; fiat field text: '$(fiat_of "$1")'"
}

boot_to_portfolio() {
  log "launching $PKG"
  adb shell am start -n "$PKG/.MainActivity" >/dev/null
  wait_for "total balance" 180
  sleep 3
}

check_gates_and_language() {
  absent "welcome to ledger"
  absent "view your portfolio"
  absent "^get started$"
  no_forbidden_words
}

# ---------------------------------------------------------------------------

log "installing $APK"
adb uninstall "$PKG" >/dev/null 2>&1 || true
if ! adb install "$APK" 2>&1 | tee /tmp/adb-install.log; then
  echo "::error::adb install failed: $(tail -c 400 /tmp/adb-install.log | tr '\n' ' ')"
  exit 1
fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true

boot_to_portfolio
check_gates_and_language

# 2s long-press opens the sheet from the portfolio root.
long_press_center
wait_sheet_open
no_forbidden_words

# Countervalue chip: switch USD -> EUR and check the selected state. The
# portfolio behind the modal may also print "EUR", so tap the LAST matching
# node (modal window) and assert on the node that carries both attributes.
dump
if chip_selected "EUR"; then
  log "EUR already selected (unexpected default); continuing"
else
  # Tap EUR candidates in the lower half (the bottom-sheet chip row) until the
  # chip flips to selected — robust to window/dump ordering.
  screen_wh
  tapped=0
  while IFS= read -r chip_node; do
    [ -n "$chip_node" ] || continue
    b="$(bounds_of_node "$chip_node")"
    read -r x1 y1 x2 y2 <<<"$b"
    cy=$(((y1 + y2) / 2))
    [ "$cy" -gt $((H / 2)) ] || continue
    log "tap EUR candidate at $(( (x1 + x2) / 2 )),$cy"
    adb shell input tap "$(( (x1 + x2) / 2 ))" "$cy"
    tapped=1
    sleep 2
    dump
    chip_selected "EUR" && break
  done < <(grep -oE '<node[^>]*>' "$UI" | grep -F 'text="EUR"')
  [ "$tapped" = 1 ] || fail "no EUR chip node in the lower half of the dump"
  chip_selected "EUR" || fail "EUR chip did not become selected"
  log "EUR chip selected"
fi
close_sheet

# The chosen countervalue survives a relaunch (existing settings persistence).
adb shell am force-stop "$PKG"
sleep 2
boot_to_portfolio
long_press_center
wait_sheet_open
dump
chip_selected "EUR" || fail "EUR chip selection lost after relaunch"
log "EUR chip persisted across relaunch"

# Settings surface: same root wrapper, reached through the stock deeplink.
adb shell am start -a android.intent.action.VIEW -d "ledgerlive://settings" "$PKG" >/dev/null
wait_for "^settings$" 60
wait_absent "total balance" 60
long_press_center
wait_sheet_open
dump
no_forbidden_words
close_sheet
log "settings surface: 2s sheet OK"

check_gates_and_language
close_sheet

if [ "$MODE" = "phase1" ]; then
  log "phase1 complete"
  exit 0
fi

# ---------------------------------------------------------------- phase2 --
log "starting bridge server"
node "$(dirname "$0")/serve.mjs" > /tmp/bridge.log 2>&1 &
BRIDGE_PID=$!
for _ in $(seq 1 20); do
  grep -q "listening" /tmp/bridge.log 2>/dev/null && break
  sleep 1
done
grep -q "listening" /tmp/bridge.log || fail "bridge server did not start"
log "bridge up (pid $BRIDGE_PID)"

# Fresh install for the account phase; the bridge re-sends the fixture account
# on every connect, which mimics a sync overwriting the balance.
adb uninstall "$PKG" >/dev/null 2>&1 || true
if ! adb install "$APK" 2>&1 | tee /tmp/adb-install2.log; then
  echo "::error::phase2 adb install failed: $(tail -c 400 /tmp/adb-install2.log | tr '\n' ' ')"
  exit 1
fi
adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true
boot_to_portfolio

# The seeded account lands on the portfolio.
wait_for "bitcoin 1" 150
no_forbidden_words

long_press_center
wait_sheet_open
dump
node_line 'text="bitcoin 1"' >/dev/null || fail "seeded account row missing in the sheet"
node_line 'resource-id="[^"]*balance-editor-crypto' | grep -q . || fail "crypto field missing for the seeded account"
log "seeded Bitcoin row + crypto field present"

# Edit the held amount: select-all on tap, then type.
tap_node 'resource-id="[^"]*balance-editor-crypto'
sleep 1
adb shell input text "0.05"
sleep 2
dump
CRYPTO_RE='resource-id="[^"]*balance-editor-crypto'
crypto_val="$(fiat_of "$CRYPTO_RE")"
[ "$crypto_val" = "0.05" ] || fail "crypto field shows '$crypto_val' instead of 0.05"
log "crypto amount set to 0.05"

# Fiat field converts at a live (non-zero) rate.
wait_fiat_positive x 'resource-id="[^"]*balance-editor-fiat' 120
dump
f1="$(fiat_of 'resource-id="[^"]*balance-editor-fiat')"
log "fiat for 0.05 BTC: $f1"

# Doubling the crypto amount must grow the fiat amount (live conversion).
# Tap the fiat field first so the crypto field loses focus; tapping it again
# re-fires onFocus, whose select-all makes the typed value replace the old one.
tap_node 'resource-id="[^"]*balance-editor-fiat'
tap_node 'resource-id="[^"]*balance-editor-crypto'
sleep 1
adb shell input text "0.1"
sleep 2
dump
f2="$(fiat_of 'resource-id="[^"]*balance-editor-fiat')"
n1="$(printf '%s' "$f1" | tr -cd '0-9.')"; n1="${n1%%.*}"; n1="${n1:-0}"
n2="$(printf '%s' "$f2" | tr -cd '0-9.')"; n2="${n2%%.*}"; n2="${n2:-0}"
[ "$n2" -gt 0 ] && [ "$n2" -gt "$n1" ] || fail "fiat did not grow with the amount ($f1 -> $f2)"
log "fiat tracked the edit: $f1 -> $f2"
close_sheet

# Relaunch: the override must still win over the balance the bridge re-imports
# on reconnect (the read-only selector contract: sync never clobbers overrides).
adb shell am force-stop "$PKG"
sleep 2
boot_to_portfolio
wait_for "bitcoin 1" 120
long_press_center
wait_sheet_open
dump
crypto_val="$(fiat_of "$CRYPTO_RE")"
[ "$crypto_val" = "0.05" ] || fail "override lost after relaunch (crypto field: '$crypto_val')"
wait_fiat_positive x 'resource-id="[^"]*balance-editor-fiat' 60
log "override survived relaunch + bridge re-import"
no_forbidden_words
close_sheet

# Account-detail surface: stock deeplink keyed on the fixture's freshAddress.
ADDR="$(node -e "console.log(JSON.parse(require('fs').readFileSync(process.argv[1],'utf8'))[0].data.freshAddress)" "$(dirname "$0")/btc-accounts.json")"
log "account deeplink address=$ADDR"
adb shell am start -a android.intent.action.VIEW -d "ledgerlive://account?currency=bitcoin&address=$ADDR" "$PKG" >/dev/null
wait_absent "total balance" 60
long_press_center
wait_sheet_open
dump
node_line 'text="bitcoin 1"' >/dev/null || fail "account row missing in the sheet on account detail"
node_line 'resource-id="[^"]*balance-editor-crypto' | grep -q . || fail "crypto field missing on account detail"
log "account detail surface: 2s sheet OK"
close_sheet

log "phase2 complete"
