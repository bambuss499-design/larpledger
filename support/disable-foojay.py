#!/usr/bin/env python3
"""Disable the foojay toolchain resolver plugin in React Native's gradle settings.

The Gradle Plugin Portal intermittently (and, in one window, persistently)
fails to serve `org.gradle.toolchains.foojay-resolver-convention`, which is
the only portal-sourced plugin in the RN settings file. It only auto-downloads
JDKs; CI already runs on Zulu 17, so removing it keeps the build fully
independent of plugins.gradle.org.

Usage: disable-foojay.py <path-to-settings.gradle.kts>
"""
import re
import sys

NEEDLE = 'id("org.gradle.toolchains.foojay-resolver-convention")'


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: disable-foojay.py <settings.gradle.kts>", file=sys.stderr)
        return 2
    path = sys.argv[1]
    with open(path) as fh:
        source = fh.read()
    if NEEDLE not in source:
        print("foojay not present - nothing to do")
        return 0
    pattern = re.compile(re.escape(NEEDLE) + r'\s*version\s*"[^"]*"')
    updated, count = pattern.subn(
        "// disabled in CI: foojay resolver "
        "(plugin portal unavailable; JDK preinstalled)",
        source,
    )
    if count == 0:
        updated = source.replace(
            NEEDLE, "// disabled in CI: foojay resolver (JDK preinstalled)"
        )
    with open(path, "w") as fh:
        fh.write(updated)
    print(f"disabled foojay resolver in {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
