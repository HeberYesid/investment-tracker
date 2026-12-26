#!/usr/bin/env node
// init-quick.mjs — Verificación rápida del arnés (inicio de sesión)
//
// Solo lectura: no instala, no ejecuta tests, no escanea secrets.
// Tarda milisegundos. Salida: una línea por paso; detalle solo si hay problemas.
// Ejecutar con: node init-quick.mjs
// Para la verificación completa (antes de `done`): node init-full.mjs

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { spawnSync } from "node:child_process";

import { validateCatalog } from "./scripts/catalog.mjs";

export const ROOT = dirname(fileURLToPath(import.meta.url));

const C = { red: "\x1b[0;31m", green: "\x1b[0;32m", yellow: "\x1b[0;33m", nc: "\x1b[0m" };

const BASE_FILES = [
  "AGENTS.md",
  "README.md",
  "feature_list.json",
  "docs/architecture.md",
  "docs/conventions.md",
  "docs/verification.md",
  "CHECKPOINTS.md",
  "docs/specs.md",
  "docs/guia-agentes.md",
  "docs/revision-agentes.md",
  "docs/agentic-engineering-loop.md",
  "secrets-check.mjs",
  "vitest.config.ts",
];


// ── Reporte ────────────────────────────────────────────────
// Cada check devuelve una lista de issues: { level: "fail" | "warn", msg }.
// Un check sin issues imprime una sola línea [OK].

export function report(name, issues = []) {
  const failed = issues.some((i) => i.level === "fail");
  const tag = failed
    ? `${C.red}[FAIL]${C.nc}`
    : issues.length > 0
      ? `${C.yellow}[WARN]${C.nc}`
      : `${C.green}[OK]${C.nc}  `;
  console.log(`${tag} ${name}`);
  for (const i of issues) console.log(`         - ${i.msg}`);
  return !failed;
}

const fail = (msg) => ({ level: "fail", msg });
const warn = (msg) => ({ level: "warn", msg });

// ── Checks ─────────────────────────────────────────────────

export function runPnpm(action) {
  // Solo se aceptan los argumentos fijos del arnés, nunca entrada del usuario.
  if (!["--version", "install", "test:run"].includes(action)) {
    throw new Error(`Acción de pnpm no admitida: ${action}`);
  }
  const options = { cwd: ROOT, encoding: "utf-8" };
  // En Windows, pnpm suele estar disponible como un lanzador .cmd.
  return process.platform === "win32"
    ? spawnSync(process.env.ComSpec || "cmd.exe", ["/d", "/c", "pnpm", action], options)
    : spawnSync("pnpm", [action], options);
}

export function checkEnvironment() {
  const issues = [];
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) issues.push(fail(`Se requiere Node.js >= 22.13 (actual: ${process.version})`));

  const pnpm = runPnpm("--version");
  if (pnpm.status !== 0) {
    issues.push(fail(`No se pudo ejecutar pnpm --version (${pnpm.error?.code ?? pnpm.status ?? pnpm.signal}). Revisa la instalación y el PATH.`));
  }

  if (!existsSync(join(ROOT, "node_modules"))) {
    issues.push(warn("node_modules/ no existe. Ejecuta `pnpm install`"));
  }
  return issues;
}

export function checkBaseFiles(exists = existsSync) {
  return BASE_FILES.filter((f) => !exists(join(ROOT, f))).map((f) =>
    fail(`Falta archivo base: ${f}`),
  );
}

export function checkFeatureList() {
  const path = join(ROOT, "feature_list.json");
  if (!existsSync(path)) return [fail("feature_list.json no existe")];

  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf-8"));
  } catch (e) {
    return [fail(`feature_list.json inválido: ${e.message}`)];
  }
  return validateCatalog(ROOT, data).map(fail);
}

// ── Orquestación ───────────────────────────────────────────

export function runQuick() {
  // `every` no corta en el primer error: se ejecutan todos los checks.
  const results = [
    report("Entorno (Node, pnpm, node_modules)", checkEnvironment()),
    report("Archivos base del arnés", checkBaseFiles()),
    report("feature_list.json y specs", checkFeatureList()),
  ];
  return results.every(Boolean);
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    const ok = runQuick();
    console.log(ok ? "Arnés listo." : "Arnés NO listo. Resuelve los errores antes de avanzar.");
    process.exit(ok ? 0 : 1);
  } catch (e) {
    console.log(`${C.red}[FAIL]${C.nc} Error inesperado: ${e.message}`);
    process.exit(1);
  }
}
