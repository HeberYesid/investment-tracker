import assert from "node:assert/strict";
import { test } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkBaseFiles } from "../init-quick.mjs";
import { reviewVersion } from "./review-version.mjs";

for (const missing of ["README.md", "secrets-check.mjs", "vitest.config.ts"]) {
  test("bloquea el cierre si falta " + missing, () => {
    const issues = checkBaseFiles(path => !path.endsWith(missing));
    assert.ok(issues.some(issue => issue.level === "fail" && issue.msg.includes(missing)));
  });
}

test("la huella distingue cambios locales, archivos nuevos e ignorados", t => {
  const root = mkdtempSync(join(tmpdir(), "review-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync("git", args, { cwd: root });
  git("init", "-q");
  const write = (name, value) => writeFileSync(join(root, name), value);
  write(".gitignore", "privado\n");
  write("base", "uno");
  git("add", ".gitignore", "base");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid",
    "-c", "commit.gpgSign=false", "commit", "-qm", "base");
  const initial = reviewVersion(root);
  write("privado", "local");
  assert.deepEqual(reviewVersion(root), initial);
  write("nuevo", "dos");
  const next = reviewVersion(root);
  assert.notEqual(next.fingerprint, initial.fingerprint);
  write("base", "tres");
  assert.notEqual(reviewVersion(root).fingerprint, next.fingerprint);
});
