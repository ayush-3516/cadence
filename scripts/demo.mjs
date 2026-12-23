#!/usr/bin/env node
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { spawn } from "node:child_process";

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/demo.js", ["demo.js", "text/javascript; charset=utf-8"]],
  ["/scenario.mjs", ["scenario.mjs", "text/javascript; charset=utf-8"]],
]);

export function createDemoServer() {
  return createServer(async (request, response) => {
    const headers = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.writeHead(405, { ...headers, Allow: "GET, HEAD" }); response.end("Method not allowed"); return;
    }
    const route = new URL(request.url, "http://localhost").pathname;
    const asset = files.get(route);
    if (!asset) { response.writeHead(404, headers); response.end("Page not found"); return; }
    try {
      const body = await readFile(new URL(`../demo/${asset[0]}`, import.meta.url));
      response.writeHead(200, { ...headers, "Content-Type": asset[1], "Content-Length": body.length });
      response.end(request.method === "HEAD" ? undefined : body);
    } catch {
      response.writeHead(500, { ...headers, "Content-Type": "text/plain; charset=utf-8" });
      response.end("The demo files could not be loaded. Run this from a complete Cadence checkout.");
    }
  });
}

export function parseArgs(args) {
  let port = 3020;
  let open = false;
  let help = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--open") open = true;
    else if (args[i] === "--help" || args[i] === "-h") help = true;
    else if (args[i] === "--port") {
      const value = args[++i];
      if (!value || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) throw new Error("Use --port with a number from 1 to 65535.");
      port = Number(value);
    } else throw new Error(`Unknown option: ${args[i]}. Use --help for instructions.`);
  }
  return { port, open, help };
}

function openBrowser(url) {
  const [command, args] = process.platform === "darwin" ? ["open", [url]]
    : process.platform === "win32" ? ["rundll32", ["url.dll,FileProtocolHandler", url]] : ["xdg-open", [url]];
  const child = spawn(command, args, { detached: true, stdio: "ignore" });
  child.on("error", () => console.log(`Open ${url} in your browser.`));
  child.unref();
}

async function main() {
  const { port, open, help } = parseArgs(process.argv.slice(2));
  if (help) {
    console.log(`Cadence guided walkthrough\n\nUsage: node scripts/demo.mjs [--open] [--port 3020]\n       pnpm demo --open\n\nAn interactive, nontechnical explanation using sample data.\nNo wallet, backend services, or real payment is needed.\n\n--open       Open the walkthrough in your default browser.\n--port N     Choose another local port.\n--help       Show these instructions.\n\nPresenter script: docs/demo-guide.md`);
    return;
  }
  const server = createDemoServer();
  server.on("error", (error) => {
    console.error(error.code === "EADDRINUSE" ? `Port ${port} is already in use. Try: pnpm demo --port ${port < 65535 ? port + 1 : 3020}` : `Could not start the walkthrough: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${port}`;
    console.log(`\nCadence — a guided walkthrough\n\n  Open ${url}\n\n  Follow one $40 membership from signup to cancellation.\n  Use “Show presenter notes” for a ready-to-read script.\n  This example uses sample data; no payment or email is sent.\n\n  Press Ctrl+C to stop.\n`);
    if (open) openBrowser(url);
  });
  let stopping = false;
  function stop() {
    if (stopping) return;
    stopping = true;
    server.close(() => console.log("\nWalkthrough stopped."));
    server.closeIdleConnections();
  }
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
