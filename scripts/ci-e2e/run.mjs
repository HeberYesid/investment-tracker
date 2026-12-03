import { spawn, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyEmailPasswordSignInTests, verifyMonthlySummaryTests, verifyRequiredTests } from "./verify-report.mjs";

const root = fileURLToPath(new URL("../../", import.meta.url));
const project = `it-ci-${randomUUID().slice(0, 12)}`;
const site = "http://localhost:3100";
const portBase = Number(process.env.CI_E2E_SUPABASE_PORT_BASE ?? "55420");
const api = `http://127.0.0.1:${portBase + 1}`;
const mailbox = `http://127.0.0.1:${portBase + 4}`;
const recoveryCallback = `${site}/auth/callback?flow=recovery`;
const pilotSpecs = ["tests/e2e/home.spec.ts", "tests/e2e/csv-import.spec.ts"];
const emailPasswordSpecs = ["tests/e2e/email-password-sign-in.spec.ts"];
const monthlySpecs = ["tests/e2e/monthly-portfolio-summary.spec.ts"];
const env = { ...process.env, CI: "true", NEXT_TELEMETRY_DISABLED: "1" };
for (const key of Object.keys(env)) {
  if (/^(SUPABASE_|NEXT_PUBLIC_)/i.test(key)) delete env[key];
}
delete env.FEE_E2E_LOCALHOST;
delete env.CI_E2E_EMAIL_PASSWORD_DB_CONTAINER;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: root,
    env,
    encoding: "utf8",
    stdio: [options.input === undefined ? "inherit" : "pipe", options.capture ? "pipe" : "inherit", options.capture ? "pipe" : "inherit"],
    input: options.input,
    timeout: options.timeout ?? 120_000,
    maxBuffer: 8 * 1024 * 1024,
    shell: process.platform === "win32" && command === "pnpm",
  });
  if (result.error || result.status !== 0) {
    if (options.migrations) {
      const output = `${result.stderr ?? ""}\n${result.stdout ?? ""}`;
      const migrations = output.match(/\b\d{4}_[a-z0-9_]+\.sql\b/gi) ?? [];
      const sqlstate = output.match(/\bSQLSTATE\s+([\dA-Z]{5})\b/i)?.[1];
      const reason = output.match(/\b(?:must be able to SET ROLE ["']?asset_(?:catalog|metadata)_writer["']?|must be (?:a )?superuser|permission denied (?:to create role|for table assets|for schema public)|asset_catalog_unexpected_(?:internal_role|privileges))/i)?.[0];
      const runtime = output.match(/\b(?:address already in use|port is already allocated|invalid (?:config|Docker host)|cannot connect to the docker daemon|failed to connect to docker|failed to parse config|health check failed|is not healthy|unsupported protocol scheme|unknown scheme|no such file or directory)\b/i)?.[0];
      if (migrations.length || sqlstate) {
        console.error(`Última migración reportada: ${migrations.at(-1) ?? "sin nombre"}; SQLSTATE: ${sqlstate ?? "no disponible"}.`);
      }
      if (reason) console.error(`Diagnóstico: ${reason}.`);
      if (runtime) console.error(`Diagnóstico de arranque: ${runtime}.`);
    }
    throw new Error(`${options.label ?? command} falló (${result.error?.code ?? result.status ?? result.signal}).`);
  }
  return result.stdout;
}

function localOrigin(value) {
  if (typeof value !== "string") throw new Error("El stack local no devolvió la URL esperada.");
  const url = new URL(value);
  if (!["127.0.0.1", "localhost"].includes(url.hostname) || url.protocol !== "http:") {
    throw new Error("El stack devolvió una URL no local; no se ejecutarán pruebas.");
  }
  url.hostname = "127.0.0.1";
  return url.origin;
}

async function healthy(url) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Servicio de prueba no disponible (${response.status}).`);
}

function reportE2eFailure(reportFile, specs) {
  if (!existsSync(reportFile)) return;
  try {
    const { stats, suites } = JSON.parse(readFileSync(reportFile, "utf8"));
    console.error(`Playwright: ${Number(stats.expected)} aprobadas, ${Number(stats.unexpected)} fallidas, ${Number(stats.skipped)} omitidas.`);
    function reportLocation(suite) {
      for (const spec of suite.specs ?? []) {
        if (!spec.tests.some((test) => test.status === "unexpected")) continue;
        for (const test of spec.tests) {
          for (const result of test.results ?? []) {
            const line = result.error?.location?.line ?? spec.line;
            const file = spec.file.split(/[\\/]/).at(-1);
            if (specs.includes(`tests/e2e/${file}`) && Number.isInteger(line)) {
              console.error(`Prueba fallida: tests/e2e/${file}:${line}.`);
            }
          }
        }
      }
      for (const nested of suite.suites ?? []) reportLocation(nested);
    }
    for (const suite of suites ?? []) reportLocation(suite);
  } catch {
    console.error("No se pudo leer el resumen de Playwright.");
  }
}

const catalogMigration = "supabase/migrations/0015_secure_shared_asset_catalog.sql";
const dispatchMigration = "supabase/migrations/0019_authorize_price_history_dispatch.sql";
const dbContainer = `supabase_db_${project}`;

function containerIds() {
  return run("docker", ["ps", "-aq", "--filter", `name=^/${dbContainer}$`], { capture: true }).trim();
}

function postgres(container, sql, label, role = "postgres") {
  return run("docker", ["exec", "-i", container, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-h", "/var/run/postgresql", "-U", role, "-d", "postgres"], {
    capture: true, input: sql, label,
  }).trim();
}

async function verifyConcurrentCopInserts(container) {
  const id = postgres(container, "select id from public.assets where yahoo_symbol = 'ECOPETROL.CL'", "Referencia COP local");
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error("No se encontró la referencia COP local.");
  const insert = `insert into public.monthly_cop_prices
    (asset_id, yahoo_symbol, quote_date, price_cop, trm, trm_valid_from, trm_valid_to)
    values ('${id}', 'ECOPETROL.CL', '2000-01-01', 4000, 3000, '2000-01-01', '2000-01-02')
    on conflict (asset_id, yahoo_symbol, quote_date) do nothing;`;
  const first = spawn("docker", ["exec", "-i", container, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], {
    stdio: ["pipe", "pipe", "pipe"], timeout: 15_000,
  });
  console.log(`${new Date().toISOString()} · conexión de concurrencia PostgreSQL · PID ${first.pid} · docker exec psql`);
  const closed = new Promise((resolve) => first.once("close", resolve));
  const ready = new Promise((resolve, reject) => {
    first.once("error", reject);
    first.once("close", (code) => reject(new Error(`Primera conexión PostgreSQL terminó antes de insertar (${code}).`)));
    first.stdout.once("data", () => resolve());
  });
  first.stdin.on("error", () => {});
  first.stdin.write(`begin; set local role service_role; ${insert} select 'insertada'; select pg_sleep(2); commit;\n`);
  first.stdin.end();
  try {
    await ready;
    postgres(container, `set statement_timeout = '5s'; set role service_role; ${insert}`, "Segunda conexión y reintento concurrente");
    if (await closed !== 0) throw new Error("La primera escritura concurrente no terminó correctamente.");
    const condition = `asset_id = '${id}' and quote_date = '2000-01-01'`;
    const result = postgres(container, `set role authenticated; select count(*) || ':' || min(price_usd) from public.monthly_cop_prices where ${condition};`, "Lectura autenticada del cierre único");
    if (result !== "1:1.33333333") throw new Error("La escritura concurrente no dejó un único cierre válido.");
    postgres(container, `delete from public.monthly_cop_prices where ${condition};`, "Limpieza de la cotización de concurrencia");
    console.log("Serie COP: escritura concurrente deduplicada y lectura autenticada verificada.");
  } finally {
    await closed;
  }
}

function assertMigrationHistory(container, files) {
  const expected = files.map((file) => file.split("/").at(-1).split("_")[0]).join("\n");
  const applied = postgres(container, "select version from supabase_migrations.schema_migrations order by version;", "Lectura del historial de migraciones");
  if (applied.replace(/\r\n/g, "\n") !== expected) throw new Error("El historial del stack efímero no coincide con las migraciones esperadas.");
}

const args = process.argv.slice(2);
const prepareOnly = args.length === 1 && args[0] === "--prepare-only";
const emailPassword = args.length === 1 && args[0] === "--email-password-sign-in";
const monthly = args.length === 1 && args[0] === "--monthly-summary";
const specs = emailPassword ? emailPasswordSpecs : monthly ? monthlySpecs : pilotSpecs;
let workdir;
let started = false;
try {
  if (args.length && !prepareOnly && !emailPassword && !monthly) {
    throw new Error("Uso: node scripts/ci-e2e/run.mjs [--prepare-only | --email-password-sign-in | --monthly-summary]");
  }
  if (!Number.isInteger(portBase) || portBase < 1024 || portBase > 65531 || (portBase <= 3100 && portBase + 4 >= 3100)) {
    throw new Error("CI_E2E_SUPABASE_PORT_BASE no define un bloque de puertos válido.");
  }
  if (!prepareOnly && [".env", ".env.local", ".env.production", ".env.production.local"].some((file) => existsSync(join(root, file)))) {
    throw new Error("Ejecuta el piloto en un checkout limpio, sin archivos .env locales.");
  }
  const dockerHost = env.DOCKER_HOST ?? run("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], { capture: true }).trim();
  if (!/^(?:unix:\/\/\/[^\r\n]+|npipe:\/\/\/\/\.\/pipe\/[^\r\n]+)$/.test(dockerHost)) {
    throw new Error("El piloto requiere un motor Docker local (socket Unix o canal de Windows).");
  }
  // Ambos CLIs deben hablar con el mismo motor, no con un contexto alternativo.
  delete env.DOCKER_CONTEXT;
  env.DOCKER_HOST = dockerHost;
  run("docker", ["info", "--format", "{{.ServerVersion}}"], { capture: true, label: "Preflight Docker" });
  if (containerIds()) throw new Error("Ya existe un contenedor con el nombre del stack de prueba.");
  workdir = mkdtempSync(join(tmpdir(), "investment-tracker-ci-"));
  const configDir = join(workdir, "supabase");
  mkdirSync(join(configDir, "migrations"), { recursive: true });
  const migrations = run("git", ["ls-files", "--cached", "--others", "--exclude-standard", "--", "supabase/migrations"], { capture: true }).trim().split(/\r?\n/).sort();
  const split = migrations.indexOf(catalogMigration);
  if (split < 1 || migrations.some((file) => !/^supabase\/migrations\/\d{4}_[a-z0-9_]+\.sql$/i.test(file)) ||
    new Set(migrations.map((file) => file.split("/").at(-1).split("_")[0])).size !== migrations.length) {
    throw new Error("No se detectó el conjunto esperado de migraciones versionadas.");
  }
  const earlier = migrations.slice(0, split);
  for (const file of earlier) {
    copyFileSync(join(root, file), join(workdir, file));
  }
  const config = readFileSync(join(root, "supabase", "config.toml"), "utf8");
  const seedSetting = /(\[db\.seed\]\r?\n)enabled = true\b/;
  if (!seedSetting.test(config)) throw new Error("No se pudo desactivar el seed automático del stack temporal.");
  let stackConfig = config
    .replace(/^project_id = .*$/m, `project_id = "${project}"`)
    .replace(seedSetting, "$1enabled = false")
    .replaceAll("http://127.0.0.1:3100", site)
    .replace(/^(port|shadow_port) = (5542[0124])(\r?)$/gm, (_, key, port, cr) => `${key} = ${portBase + Number(port) - 55420}${cr}`);
  if (emailPassword) {
    const allowlist = `additional_redirect_urls = ["${site}/auth/callback**"]`;
    const emailConfirmation = /(^\[auth\.email\]\r?\n[^[]*?^enable_confirmations = )false\b/m;
    const authLines = stackConfig.split(/^\[/m).find((section) => section.startsWith("auth]"))?.split(/\r?\n/);
    if (!authLines?.includes(allowlist) || !authLines.includes(`site_url = "${site}"`) ||
        !emailConfirmation.test(stackConfig)) {
      throw new Error("La configuración temporal de Auth no permite preparar confirmación y recuperación.");
    }
    stackConfig = stackConfig.replace(allowlist, `additional_redirect_urls = ["${site}/auth/callback**", "${recoveryCallback}"]`)
      .replace(emailConfirmation, "$1true")
      .replace(/^(\[auth\.email\])(\r?\n)/m, '$1$2max_frequency = "1ms"$2');
  }
  writeFileSync(join(configDir, "config.toml"), stackConfig);
  console.log(`${new Date().toISOString()} · Supabase efímero ${project} · puertos ${portBase + 1}, ${portBase + 2}, ${portBase + 4}`);
  started = true;
  run("supabase", ["start", "--workdir", workdir, "-x", "storage-api,imgproxy,postgres-meta,supavisor", "-o", "json"], {
    capture: true, timeout: 420_000, label: "Arranque de Supabase y migraciones", migrations: true,
  });
  const status = JSON.parse(run("supabase", ["status", "--workdir", workdir, "-o", "json"], { capture: true }));
  const values = status.env ?? status;
  if (localOrigin(values.API_URL) !== api || localOrigin(values.MAILPIT_URL ?? values.INBUCKET_URL) !== mailbox ||
      typeof values.ANON_KEY !== "string" || typeof values.SERVICE_ROLE_KEY !== "string") {
    throw new Error("Los endpoints o las claves del stack no corresponden al proyecto efímero.");
  }
  const container = containerIds();
  if (!/^[a-f0-9]{12}$/.test(container)) throw new Error("No se identificó el contenedor PostgreSQL del stack efímero.");
  assertMigrationHistory(container, earlier);
  // El migrador normal no puede transferir las funciones a sus roles sin LOGIN.
  postgres(container, readFileSync(join(root, catalogMigration), "utf8"), "Aplicación local de 0015", "supabase_admin");
  const owners = postgres(container, `select pg_get_userbyid(proowner) from pg_proc where oid in (
    'public.resolve_asset_references(uuid,text,uuid,jsonb)'::regprocedure,
    'public.fill_missing_asset_metadata(uuid,jsonb,text,text)'::regprocedure
  ) order by proname;`, "Verificación de propietarios del catálogo");
  if (owners.replace(/\r\n/g, "\n") !== "asset_metadata_writer\nasset_catalog_writer") {
    throw new Error("Los propietarios de las funciones del catálogo no son los esperados.");
  }
  for (const file of migrations.slice(split).filter((file) => file !== dispatchMigration)) copyFileSync(join(root, file), join(workdir, file));
  run("supabase", ["migration", "repair", "0015", "--status", "applied", "--workdir", workdir], { capture: true, label: "Registro local de 0015" });
  if (migrations.length > split + 1) {
    run("supabase", ["migration", "up", "--workdir", workdir], { capture: true, label: "Migraciones posteriores a 0015", migrations: true });
  }
  if (migrations.includes(dispatchMigration)) {
    // El migrador ordinario no es propietario de la cola instalada por pg_net.
    postgres(container, readFileSync(join(root, dispatchMigration), "utf8"), "Aplicación local de 0019", "supabase_admin");
    copyFileSync(join(root, dispatchMigration), join(workdir, dispatchMigration));
    run("supabase", ["migration", "repair", "0019", "--status", "applied", "--workdir", workdir], { capture: true, label: "Registro local de 0019" });
  }
  assertMigrationHistory(container, migrations);
  postgres(container, readFileSync(join(root, "supabase", "seed_demo.sql"), "utf8"), "Seed local de la demo");
  postgres(container, "notify pgrst, 'reload schema';", "Recarga del esquema de PostgREST");
  console.log(`Migraciones verificadas: ${migrations.length}; propietarios del catálogo y seed local comprobados.`);
  await healthy(`${api}/auth/v1/health`);
  await healthy(`${mailbox}/api/v1/messages`);
  console.log("Supabase listo: Auth y correo locales.");
  if (!prepareOnly) {
    Object.assign(env, {
      NEXT_PUBLIC_SUPABASE_URL: api,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: values.ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
      NEXT_PUBLIC_SITE_URL: site,
      CI_E2E_APP_HOST: "localhost",
      CI_E2E_MAIL_URL: mailbox,
      PLAYWRIGHT_JSON_OUTPUT_FILE: join(workdir, emailPassword ? "playwright-email-password-sign-in.json" : "playwright.json"),
    });
    if (emailPassword) {
      env.AUTH_RECOVERY_SECRET = randomBytes(32).toString("hex");
      env.CI_E2E_EMAIL_PASSWORD_DB_CONTAINER = dbContainer;
    }
    if (monthly) {
      await verifyConcurrentCopInserts(container);
      const readsQueue = postgres(container, `select bool_or(
        has_table_privilege(role, 'net.http_request_queue', 'SELECT')
        or has_any_column_privilege(role, 'net.http_request_queue', 'SELECT')
      ) from unnest(array['anon', 'authenticated']) as role;`, "Permisos de la cola de pg_net");
      if (readsQueue !== "f") throw new Error("Un rol web puede leer la cola de pg_net.");
      env.MONTHLY_E2E_ISOLATED = "1";
      env.MONTHLY_E2E_DB_CONTAINER = dbContainer;
      const denoPathExpression = "console.log(Deno.execPath())";
      env.MONTHLY_E2E_DENO = run("pnpm", ["dlx", "deno@2.1.13", "eval",
        process.platform === "win32" ? `"${denoPathExpression}"` : denoPathExpression], { capture: true }).trim().split(/\r?\n/).at(-1);
    }
    run("pnpm", ["build"], { timeout: 240_000 });
    try {
      run("pnpm", ["test:e2e", ...specs, "--reporter=json"], { capture: true, timeout: 240_000 });
    } catch (error) {
      reportE2eFailure(env.PLAYWRIGHT_JSON_OUTPUT_FILE, specs);
      throw error;
    }
    const report = JSON.parse(readFileSync(env.PLAYWRIGHT_JSON_OUTPUT_FILE, "utf8"));
    const passed = monthly ? verifyMonthlySummaryTests(report) : emailPassword ? verifyEmailPasswordSignInTests(report) : verifyRequiredTests(report);
    console.log(`E2E: ${passed} pruebas obligatorias aprobadas; ninguna omitida.`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  if (emailPassword && env.PLAYWRIGHT_JSON_OUTPUT_FILE && workdir) {
    rmSync(join(workdir, "playwright-email-password-sign-in.json"), { force: true });
  }
  let stopped = !started;
  if (started) {
    try {
      run("supabase", ["stop", "--project-id", project, "--workdir", workdir, "--no-backup"], { capture: true, timeout: 30_000 });
      const remaining = run("docker", ["ps", "-a", "--filter", `name=${project}`, "--format", "{{.ID}}"], { capture: true });
      if (remaining.trim()) throw new Error("Quedaron contenedores del stack efímero.");
      stopped = true;
      console.log(`Supabase efímero detenido: ${project}.`);
    } catch (error) {
      console.error(`No se confirmó la limpieza del stack ${project}: ${error.message}`);
      process.exitCode = 1;
    }
  }
  if (workdir && stopped) rmSync(workdir, { recursive: true, force: true });
}
