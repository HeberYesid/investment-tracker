import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { checkBaseFiles } from "../init-quick.mjs";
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

const demo = readFileSync(new URL("../docs/demo-agentes.html", import.meta.url), "utf8");
const cases = JSON.parse(demo.match(/<script type="application\/json" id="cases">([\s\S]+?)<\/script>/)[1]);

test("la demo contiene decisiones completas y controles verificables", () => {
  assert.equal(new Set(cases.map(c => c[1])).size, cases.length);
  assert.ok(cases.some(c => c[5]?.base));
  assert.ok(cases.some(c => c[5] && !c[5].base));
  for (const entry of cases) {
    assert.ok(entry.slice(0, 4).every(value => typeof value === "string" && value.trim()));
    assert.equal(typeof entry[4], "boolean");
  }
});

for (const [, question, , , expected, options] of cases) {
  if (!options) continue;
  test("demo · " + question, t => {
    if (options.base) {
      const errors = checkBaseFiles(path => !path.endsWith(options.base));
      assert.equal(!errors.some(e => e.level === "fail" && e.msg.includes(options.base)), expected);
      return;
    }
    const root = mkdtempSync(join(tmpdir(), "demo-agentes-"));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const feature = {
      id: 1, name: options.name ?? "alerta-cop",
      sdd: options.sdd ?? true, status: options.status ?? "done",
    };
    const features = [feature];
    if (options.duplicate === "id") features.push({ ...item, name: "otra" });
    if (options.duplicate === "name") features.push({ ...item, id: 2, name: feature.name });
    const write = (dir, file, content, key = file) => {
      if (options.missing === "all" || options.missing === key) return;
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, file), options.empty === key ? " " : content);
    };
    const changes = join(root, "openspec", "changes");
    for (let n = 1; n <= (options.archive ?? 1); n++) {
      const dir = options.archive
        ? join(changes, "archive", "2026-12-0" + n + "-alerta-cop")
        : join(changes, "alerta-cop");
      write(dir, "proposal.md", "R1");
      write(dir, "design.md", "Umbral inclusivo");
      write(dir, "tasks.md", options.tasks ?? "- [x] R1");
    }
    write(join(root, "progress"), "impl_alerta-cop.md", "R1 verificado", "note");
    const errors = validateCatalog(root, { features: options.invalidList ? {} : features });
    assert.equal(errors.length === 0, expected, errors.join(", "));
  });
}
