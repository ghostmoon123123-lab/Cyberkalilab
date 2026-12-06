import express from "express";
import fs from "node:fs";
import path from "node:path";
import { router, agent, bridgeFiles, errorHandler, BRIDGE_VERSION } from "./routes";
import { DATA_FILE, flush } from "./store";
import { instructorStatus, MODEL } from "./instructor/claude";

const PORT = Number(process.env.CYBERLAB_PORT ?? 7331);
const HOST = process.env.CYBERLAB_HOST ?? "127.0.0.1";
const ALLOW_REMOTE_UI = process.env.CYBERLAB_ALLOW_REMOTE_UI === "1";
const WEB_DIR = path.resolve("dist/web");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "8mb" }));

const isLoopback = (addr: string | undefined) =>
  !!addr && (addr === "::1" || addr.startsWith("127.") || addr.startsWith("::ffff:127."));

// The UI and its API answer loopback only. When CyberLab listens on a LAN
// address (Kali in a VM, CyberLab on the host), only the token-authenticated
// bridge endpoints are reachable remotely.
app.use((req, res, next) => {
  if (ALLOW_REMOTE_UI || isLoopback(req.socket.remoteAddress)) return next();
  if (req.path.startsWith("/api/agent/") || req.path.startsWith("/bridge/")) return next();
  res.status(403).json({ error: "The CyberLab UI is only served to this machine. Use an SSH tunnel to reach it remotely." });
});

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

app.use("/api/agent", agent);
app.use("/api", router);
app.use("/bridge", bridgeFiles);

if (fs.existsSync(WEB_DIR)) {
  app.use(express.static(WEB_DIR, { index: false, maxAge: "1h" }));
  app.get(/^\/(?!api\/|bridge\/).*/, (_req, res) => res.sendFile(path.join(WEB_DIR, "index.html")));
}

app.use(errorHandler);

const server = app.listen(PORT, HOST, async () => {
  const status = await instructorStatus();
  const url = `http://${HOST === "0.0.0.0" ? "127.0.0.1" : HOST}:${PORT}`;
  console.log(`\n  CYBERLAB  ·  workstation online`);
  console.log(`  ─────────────────────────────────────────────`);
  console.log(`  UI          ${fs.existsSync(WEB_DIR) ? url : `${url} (API only — run \`npm run build\` or use \`npm run dev\`)`}`);
  console.log(`  Data        ${DATA_FILE}`);
  console.log(`  Instructor  ${status.online ? `online · ${MODEL}` : `offline · ${status.detail}`}`);
  console.log(`  Bridge      v${BRIDGE_VERSION} · ${HOST === "127.0.0.1" ? "local only" : `listening on ${HOST}`}\n`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    flush();
    server.close();
    process.exit(0);
  });
}
