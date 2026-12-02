import { cp, lstat, mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";

const fonts = fileURLToPath(new URL("../public-demo/fonts.cjs", import.meta.url));
const sourceEntries = ["src", "public", "package.json", "next.config.ts", "postcss.config.mjs", "tsconfig.json"];
const systemKeys = new Set(["PATH", "SYSTEMROOT", "WINDIR", "SYSTEMDRIVE", "COMSPEC", "PATHEXT", "LANG", "LC_ALL"]);

export function loopbackOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || value !== url.origin) {
    throw new Error("Se requiere un origen HTTP exacto en loopback con puerto explícito.");
  }
  return url.origin;
}

export async function createPreviewWorkspace(projectRoot) {
  const temporary = await mkdtemp(join(tmpdir(), "investment-preview-"));
  const directory = join(temporary, "app");
  const profile = join(temporary, "chrome");
  const home = join(temporary, "home");
  const dispose = () => rm(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  try {
    await mkdir(directory);
    await mkdir(home);
    for (const entry of sourceEntries) {
      const origin = join(projectRoot, entry);
      try {
        await cp(origin, join(directory, entry), {
          recursive: true,
          filter: async (path) => !/^(?:\.env|\.git(?:\.|$)|\.next(?:\.|$)|node_modules$)/i.test(basename(path))
            && !(await lstat(path)).isSymbolicLink(),
        });
      } catch (error) {
        if (!(entry === "public" && error.code === "ENOENT")) throw error;
      }
    }
    await symlink(await realpath(join(projectRoot, "node_modules")), join(directory, "node_modules"), "junction");
    return { directory, profile, home, temporary, dispose };
  } catch (error) {
    await dispose();
    throw error;
  }
}

export function createProcessEnvironment({ home }, parent = process.env) {
  const env = Object.fromEntries(Object.entries(parent).filter(([key]) => systemKeys.has(key.toUpperCase())));
  return { ...env, HOME: home, USERPROFILE: home, APPDATA: home, LOCALAPPDATA: home, TMPDIR: home, TMP: home, TEMP: home };
}

export function createPreviewEnvironment(workspace, { app, backend, publicKey, serviceKey }, parent = process.env) {
  return {
    ...createProcessEnvironment(workspace, parent),
    NEXT_PUBLIC_SITE_URL: loopbackOrigin(app),
    NEXT_PUBLIC_SUPABASE_URL: loopbackOrigin(backend),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publicKey,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    MARKET_DATA_YAHOO_BASE_URL: backend,
    MARKET_DATA_FX_BASE_URL: backend,
    ANNUAL_HISTORY_FIXTURE_ORIGIN: backend,
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_DISABLE_SWC_WASM: "1",
    NEXT_FONT_GOOGLE_MOCKED_RESPONSES: fonts,
    // libuv en Windows no vigila de forma fiable el árbol con dependencias enlazadas.
    ...(process.platform === "win32" && { WATCHPACK_POLLING: "1000" }),
    LOG_LEVEL: "error",
  };
}
