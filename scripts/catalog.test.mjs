import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { validateCatalog } from "./catalog.mjs";

const item = { id: 1, name: "filtro", status: "pending", sdd: true };

test("rechaza duplicados, rutas y estados desconocidos", () => {
  const errors = validateCatalog(".", { features: [item, item,
    { id: 2, name: "../otra" }, { id: 3, name: "otra", status: "lista" }] });
  assert.equal(errors.length, 4);
  assert.deepEqual(validateCatalog(".", { features: [item] }), []);
});

test("exige evidencia de cierre y admite una especificación archivada", t => {
  const root = mkdtempSync(join(tmpdir(), "catalog-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const check = () => validateCatalog(root, { features: [{ ...item, status: "done" }] });
  assert.equal(check().length, 4);
  const dir = join(root, "openspec", "changes", "archive", "2026-12-01-filtro");
  mkdirSync(dir, { recursive: true });
  for (const file of ["proposal.md", "design.md"]) writeFileSync(join(dir, file), "R1");
  writeFileSync(join(dir, "tasks.md"), "- [x] R1\n  - [ ] R2");
  assert.equal(check().length, 2);
  mkdirSync(join(root, "progress"));
  writeFileSync(join(root, "progress", "impl_filtro.md"), "R1 comprobado");
  writeFileSync(join(dir, "tasks.md"), "- [x] R1");
  assert.deepEqual(check(), []);
});
