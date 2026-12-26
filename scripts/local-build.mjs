import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Next embeds public configuration in the browser bundle at build time.
function fingerprint(root, env) {
  const hash = createHash("sha256").update(process.version);
  for (const key of Object.keys(env).filter((name) => name.startsWith("NEXT_PUBLIC_")).sort()) {
    hash.update(JSON.stringify([key, env[key]]));
  }
  const files = ["package.json", "pnpm-lock.yaml", "next.config.ts", "tsconfig.json",
    "postcss.config.mjs", ".env", ".env.local", ".env.production", ".env.production.local"];
  for (const dir of ["src", "public"]) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { recursive: true, withFileTypes: true })) {
      if (entry.isFile()) files.push(join(entry.parentPath, entry.name).slice(root.length + 1));
    }
  }
  for (const file of files.sort()) {
    const path = join(root, file);
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    hash.update(JSON.stringify([file, bytes.length])).update(bytes);
  }
  return hash.digest("hex");
}

export async function ensureLocalBuild(root, build, env = process.env) {
  const output = join(root, ".next");
  const marker = join(output, "local-build.json");
  const id = join(output, "BUILD_ID");
  const inputs = fingerprint(root, env);
  const signature = () => JSON.stringify({ inputs, id: readFileSync(id, "utf8").trim() });
  if (existsSync(marker) && existsSync(id) && existsSync(join(output, "server", "app", "page.js")) &&
      readFileSync(marker, "utf8") === signature()) return;
  await build();
  if (inputs !== fingerprint(root, env)) {
    throw new Error("Los archivos cambiaron durante la compilación. Vuelve a iniciar la aplicación.");
  }
  writeFileSync(marker, signature());
}
