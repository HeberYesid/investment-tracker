import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ensureLocalBuild } from "./local-build.mjs";

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "tracker-build-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, value) => writeFileSync(join(root, file), value);
  mkdirSync(join(root, "src", "app"), { recursive: true });
  mkdirSync(join(root, ".next", "server", "app"), { recursive: true });
  let count = 0;
  function build() {
    write(".next/BUILD_ID", String(++count));
    write(".next/server/app/page.js", "page");
  }
  return { root, write, build, count: () => count };
}

test("reutiliza la compilación hasta que cambie el código, la configuración o la salida", async (t) => {
  const { root, write, build, count } = fixture(t);
  const env = { NEXT_PUBLIC_SITE_URL: "http://127.0.0.1:3000" };
  const start = () => ensureLocalBuild(root, build, env);
  await start();
  await start();
  assert.equal(count(), 1);
  for (const path of ["src/app/page.tsx", ".env.local", "pnpm-lock.yaml", ".next/BUILD_ID"]) {
    const previous = count();
    write(path, "updated");
    await start();
    await start();
    assert.equal(count(), previous + 1);
  }
  env.NEXT_PUBLIC_SITE_URL = "http://localhost:3000";
  await start();
  assert.equal(count(), 6);
});

test("no acredita una compilación fallida ni una que cambió mientras se preparaba", async (t) => {
  const { root, build, write, count } = fixture(t);
  await assert.rejects(ensureLocalBuild(root, () => { throw new Error("fallo"); }), /fallo/);
  await assert.rejects(ensureLocalBuild(root, () => {
    build();
    write("src/app/page.tsx", "changed");
  }), /cambiaron/);
  await ensureLocalBuild(root, build);
  assert.equal(count(), 2);
});
