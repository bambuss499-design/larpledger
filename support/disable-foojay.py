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
    # RN writes it one-lined: plugins { id("...").version("1.0.0") }.
    # Removing the whole plugins block is safest — a trailing "//" comment
    # would swallow the closing brace on the same line. An empty plugins
    # block (or none at all) is valid settings for this project.
    pattern = re.compile(
        r"plugins\s*\{[^{}]*" + re.escape(NEEDLE) + r"[^{}]*\}"
    )
    updated, count = pattern.subn(
        "// foojay toolchain resolver disabled in CI "
        "(plugin portal unavailable; JDK preinstalled)\n",
        source,
    )
    if count == 0:
        # Fallback: drop just the line that calls the plugin.
        updated = "".join(
            line for line in source.splitlines(keepends=True) if NEEDLE not in line
        )
    with open(path, "w") as fh:
        fh.write(updated)
    print(f"disabled foojay resolver in {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
