import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, access, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

test("preview_entorno_y_caches_aislados: excluye señuelos y conserva la configuración", async () => {
  const { createPreviewEnvironment, createPreviewWorkspace } = await import("./local-dev-preview/workspace.mjs");
  const root = await mkdtemp(join(tmpdir(), "preview-proyecto-"));
  let preview;
  try {
    for (const folder of ["src", "src/anidado", ".next", "node_modules", "public"]) await mkdir(join(root, folder));
    for (const file of ["package.json", "next.config.ts", "tsconfig.json", "postcss.config.mjs", "src/proxy.ts", "public/logo.svg"]) {
      await writeFile(join(root, file), file);
    }
    for (const file of [".env", ".ENV.local", "src/anidado/.env.local", "public/.envrc", ".next/normal", "no-copiar.txt"]) {
      await writeFile(join(root, file), "señuelo");
    }
    preview = await createPreviewWorkspace(root);
    for (const path of [".env", ".ENV.local", "src/anidado/.env.local", "public/.envrc", ".next", "no-copiar.txt"]) {
      await assert.rejects(access(join(preview.directory, path)), { code: "ENOENT" });
    }
    assert.equal(await readFile(join(preview.directory, "next.config.ts"), "utf8"), "next.config.ts");
    assert.equal(await readFile(join(preview.directory, "src/proxy.ts"), "utf8"), "src/proxy.ts");
    assert.equal(await readFile(join(preview.directory, "public/logo.svg"), "utf8"), "public/logo.svg");
    assert.equal(await readFile(join(root, ".next/normal"), "utf8"), "señuelo");
    const app = "http://127.0.0.1:49100";
    const backend = "http://127.0.0.1:49101";
    const env = createPreviewEnvironment(preview, { app, backend, publicKey: "public-preview", serviceKey: "demo-preview" }, {
      PATH: "system-path", HOME: "señuelo", TMP: "señuelo", NODE_OPTIONS: "señuelo",
      HTTPS_PROXY: "señuelo", ADMIN_CACHE_TOKEN: "señuelo", VERCEL: "señuelo",
      NEXT_PUBLIC_SUPABASE_URL: "señuelo", NEXT_PUBLIC_OTHER: "señuelo",
      MARKET_DATA_YAHOO_BASE_URL: "señuelo", MARKET_DATA_FX_BASE_URL: "señuelo",
    });
    assert.doesNotMatch(JSON.stringify(env), /señuelo/);
    assert.equal(env.PATH, "system-path");
    assert.equal(env.NEXT_PUBLIC_SUPABASE_URL, backend);
    assert.equal(env.NEXT_PUBLIC_SITE_URL, app);
    assert.equal(env.MARKET_DATA_YAHOO_BASE_URL, backend);
    assert.equal(env.MARKET_DATA_FX_BASE_URL, backend);
    assert.throws(() => createPreviewEnvironment(preview, { app, backend: "http://localhost:49101" }), /loopback/);
    await preview.dispose();
    await assert.rejects(access(preview.directory), { code: "ENOENT" });
  } finally {
    await preview?.dispose();
    await rm(root, { recursive: true, force: true });
  }
});

test("preview_rechaza_sesion_ajena y limita el acceso a lecturas sintéticas", async () => {
  const { startPreviewBackend } = await import("./local-dev-preview/backend.mjs");
  const first = await startPreviewBackend();
  let second;
  try {
    second = await startPreviewBackend();
    const request = (backend, path, token, method = "GET", body) => fetch(backend.origin + path, {
      method, headers: { apikey: backend.publicKey, ...(token && { authorization: `Bearer ${token}` }) }, body,
    });
    const token = first.session.access_token;
    for (const unwanted of [undefined, `${token}x`, second.session.access_token, first.publicKey, first.serviceKey]) {
      assert.equal((await request(first, "/auth/v1/user", unwanted)).status, 401);
    }
    assert.equal((await (await request(first, "/auth/v1/user", token)).json()).email, "owner@example.test");
    const members = await request(first, "/rest/v1/rpc/list_my_portfolio_memberships", token, "POST", "{}");
    const [portfolio] = await members.json();
    assert.equal(portfolio.role, "OWNER");
    assert.match(portfolio.portfolio_id, /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    const trades = `/rest/v1/trades?portfolio_id=eq.${portfolio.portfolio_id}`;
    const [trade] = await (await request(first, trades, token)).json();
    assert.equal(trade.assets.ticker, "SINT");
    assert.equal(trade.quantity, 2);
    assert.equal((await (await request(first, `${trades}&select=quantity::text`, token)).json())[0].quantity, "2");
    for (const method of ["POST", "PATCH", "DELETE"]) assert.notEqual((await request(first, trades, token, method)).status, 200);
    assert.notEqual((await request(first, trades, first.serviceKey)).status, 200);
  } finally {
    await Promise.all([first.close(), second?.close()]);
  }
});

test("preview_rechaza_acciones_fuera_de_alcance: servidor, protocolo y redirecciones", async () => {
  const { appMayRead, appMayUpgrade } = await import("./local-dev-preview/network.cjs");
  let attempted = 0;
  const decoy = createServer((_, response) => { attempted += 1; response.end("señuelo"); });
  const backend = createServer((_, response) => {
    response.writeHead(302, { location: `http://127.0.0.1:${decoy.address().port}/señuelo` });
    response.end();
  });
  try {
    for (const listener of [decoy, backend]) {
      listener.listen(0, "127.0.0.1");
      await once(listener, "listening");
    }
    const allowed = `http://127.0.0.1:${backend.address().port}`;
    const blocked = `http://127.0.0.1:${decoy.address().port}/señuelo`;
    const preload = fileURLToPath(new URL("./local-dev-preview/server-guard.cjs", import.meta.url));
    const { stdout } = await promisify(execFile)(process.execPath, ["--require", preload, "-e", `
      const { once } = require('node:events');
      (async () => {
        const hits = await Promise.all([
          fetch(${JSON.stringify(blocked)}).then(() => 1, () => 0),
          fetch(${JSON.stringify(allowed)}).then(() => 1, () => 0),
          once(require('node:http').get(${JSON.stringify(blocked)}), 'response').then(() => 1, () => 0),
        ]);
        process.stdout.write(hits.join(','));
      })().catch(() => process.exitCode = 1);`], {
      env: { PREVIEW_APP_ORIGIN: `http://127.0.0.1:49100`, PREVIEW_BACKEND_ORIGIN: allowed, PREVIEW_INSTANCE: "test", SystemRoot: process.env.SystemRoot },
      timeout: 5000,
    });
    assert.equal(stdout, "0,0,0");
    assert.equal(attempted, 0);
    for (const [method, path] of [["POST", "/api/v1/admin/sync/run"], ["POST", "/api/v1/admin/sync/benchmark-backfill"],
      ["GET", "/auth/callback"], ["POST", "/api/v1/trades"], ["GET", "/_next/image"]]) {
      assert.equal(appMayRead(method, path), false);
    }
    assert.equal(appMayRead("GET", "/trades"), true);
    assert.equal(appMayRead("GET", "/_next/static/chunks/app/trades/%5Bid%5D/edit/page.js"), true);
    assert.equal(appMayRead("GET", "/_next/static/%2f..%2fsync"), false);
    assert.equal(appMayUpgrade("/_next/hmr"), true);
    assert.equal(appMayUpgrade("/_next/webpack-hmr"), false);
  } finally {
    await Promise.all([backend, decoy].map((server) => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); })));
  }
});
