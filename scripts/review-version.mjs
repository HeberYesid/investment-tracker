import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export function reviewVersion(root) {
  const git = (...args) => execFileSync("git", args, {
    cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
  });
  const commit = git("rev-parse", "HEAD").trim();
  const paths = git("ls-files", "-z", "--cached", "--others", "--exclude-standard");
  const hash = createHash("sha256").update(commit);
  for (const path of [...new Set(paths.split("\0").filter(Boolean))].sort()) {
    const file = join(root, path);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    hash.update(path + "\0");
    if (!stat) {
      hash.update("deleted\0");
      continue;
    }
    if (!stat.isFile() && !stat.isSymbolicLink()) throw Error("Revisar manualmente " + path);
    const bytes = stat.isSymbolicLink() ? Buffer.from(readlinkSync(file)) : readFileSync(file);
    hash.update(stat.mode + ":" + bytes.length + ":").update(bytes);
  }
  return { commit, fingerprint: hash.digest("hex") };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { commit, fingerprint } = reviewVersion(join(import.meta.dirname, ".."));
  console.log("Commit", commit);
  console.log("Huella local SHA-256", fingerprint);
  if (process.argv.length > 2 && process.argv[2] !== fingerprint) {
    console.error("[FAIL] La versión difiere de la revisada.");
    process.exitCode = 1;
  }
}
