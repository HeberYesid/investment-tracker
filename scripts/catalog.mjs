import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const states = new Set(["pending", "spec_ready", "in_progress", "done", "blocked", "cancelled"]);
const files = ["proposal.md", "design.md", "tasks.md"];

export function validateCatalog(root, data) {
  if (!Array.isArray(data?.features)) return ["Se esperaba una lista features"];
  const errors = [];
  const ids = new Set();
  const names = new Set();
  for (const feature of data.features) {
    const { id, name, status, sdd } = feature ?? {};
    if (!Number.isSafeInteger(id) || id < 1 || ids.has(id)) errors.push("ID inválido o repetido " + id);
    ids.add(id);
    if (typeof name !== "string" || !/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/.test(name) || names.has(name)) {
      errors.push("Nombre inválido o repetido " + name);
      continue;
    }
    names.add(name);
    if (!states.has(status)) errors.push(name + " tiene estado inválido");
    if (sdd !== undefined && typeof sdd !== "boolean") errors.push(name + " requiere sdd booleano");
    if (!sdd || !["spec_ready", "in_progress", "done"].includes(status)) continue;

    const changes = join(root, "openspec", "changes");
    const archive = join(changes, "archive");
    let dir = join(changes, name);
    if (!existsSync(dir) && existsSync(archive)) {
      const matches = readdirSync(archive, { withFileTypes: true }).filter(
        entry => entry.isDirectory() && entry.name.replace(/^\d{4}-\d{2}-\d{2}-/, "") === name
      );
      if (matches.length === 1) dir = join(archive, matches[0].name);
    }
    for (const file of files) {
      const path = join(dir, file);
      const content = existsSync(path) ? readFileSync(path, "utf8").trim() : "";
      if (!content) errors.push(name + " sin " + file + " válido");
      if (content && status === "done" && file === "tasks.md" &&
          (/^\s*(?:[-*+]|\d+[.)])\s+\[ \]/m.test(content) || !/\[x\]/i.test(content))) {
        errors.push(name + " sin tareas completas o con tareas abiertas");
      }
    }
    const note = join(root, "progress", "impl_" + name + ".md");
    if (status === "done" && (!existsSync(note) || !readFileSync(note, "utf8").trim())) {
      errors.push(name + " sin nota de implementación");
    }
  }
  return errors;
}
