#!/usr/bin/env node
/**
 * Minimal e2e bridge server for CI emulator verification.
 *
 * Speaks the same protocol as e2e/mobile-v2/bridge/server.ts (app client in
 * apps/ledger-live-mobile/src/e2e/bridge/client.ts): on connection it sends the
 * `importAccounts` message with the stored-account fixture, which the app
 * decodes via accountModel and persists through saveAccounts (survives relaunch).
 *
 * Usage: node serve.mjs   (listens on 0.0.0.0:8099; the emulator reaches the
 * host through 10.0.2.2, which is where the app dials when wsPort is not set).
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const require = createRequire(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../apps/ledger-live-mobile/package.json"),
);
const { WebSocketServer } = require("ws");

const here = path.dirname(fileURLToPath(import.meta.url));
const accounts = JSON.parse(fs.readFileSync(path.join(here, "btc-accounts.json"), "utf8"));
const port = Number(process.env.BRIDGE_PORT || 8099);

const wss = new WebSocketServer({ host: "0.0.0.0", port });
console.log(`[bridge] listening on 0.0.0.0:${port}`);

wss.on("connection", (socket, req) => {
  console.log(`[bridge] app connected: ${req.url}`);
  socket.on("message", data => {
    console.log(`[bridge] from app: ${String(data).slice(0, 300)}`);
  });
  socket.on("close", () => console.log("[bridge] app disconnected"));

  const message = JSON.stringify({
    type: "importAccounts",
    id: `seed-${Date.now()}`,
    payload: accounts,
  });
  socket.send(message);
  console.log(`[bridge] sent importAccounts (${accounts.length} account(s))`);
});

// Keep the process alive; CI stops it with the job.
setInterval(() => {}, 1 << 30);
