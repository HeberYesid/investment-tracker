import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const dockerAsync = promisify(execFile);
const root = new URL("../../", import.meta.url);
const name = `csv-integrity-${randomUUID().slice(0, 8)}`;
const apiName = `${name}-api`;
const pgImage = "postgres:17.12-alpine";
const apiImage = "public.ecr.aws/supabase/postgrest:v16.5";
const secret = randomBytes(32).toString("hex");
const password = randomBytes(24).toString("hex");
const owner = randomUUID();
const editor = randomUUID();
const viewer = randomUUID();
const outsider = randomUUID();
const portfolio = randomUUID();
const other = randomUUID();
const asset = randomUUID();
const dailyLegacyAsset = randomUUID();
const dailyLegacyPoints = [20, 21].map((day) => ({ observedAt: `2025-02-${day}T20:00:00Z`, price: 40000, currency: "COP" }));
const rowsFixture = (count, { invalidAt, currency = "USD", ticker = "CSVTEST" } = {}) => Array.from({ length: count }, (_, index) => ({
  id: randomUUID(), row_number: index + 1, raw_data_json: { ticker },
  parsed_data_json: index + 1 === invalidAt ? null : {
    ticker, trade_type: "BUY", trade_date: "2025-01-03", quantity: 1,
    price_original: index + 1, commission_original: 0, fx_rate_to_usd: 1, currency_original: currency,
  },
  validation_status: index + 1 === invalidAt ? "INVALID" : "VALID",
  validation_error: index + 1 === invalidAt ? "Fila ilegible" : null,
}));

function docker(args, options = {}) {
  const result = spawnSync("docker", args, { encoding: "utf8", timeout: 12_000, maxBuffer: 8 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw new Error(`${args[0]}: ${result.error?.message ?? result.stderr?.trim()}`);
  return result.stdout.trim();
}

const sqlArgs = ["exec", "-i", name, "psql", "-XAtq", "-U", "postgres", "-v", "ON_ERROR_STOP=1"];
const sql = (input) => docker(sqlArgs, { input });
const literal = (value) => `'${String(value).replaceAll("'", "''")}'`;
const jsonLiteral = (value) => `${literal(JSON.stringify(value))}::jsonb`;
const assertEqual = (query, expected) => assert.equal(sql(query), String(expected));

function asUser(user, statement) {
  return `set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false); ${statement}`;
}

function commitArgs(id, snapshot, approved = snapshot.import.valid_rows, reference = { kind: "existing", asset_id: asset }) {
  const rows = snapshot.rows.filter(({ validation_status }) => validation_status === "VALID");
  const batches = [];
  for (let start = 0; start < approved; start += 500) {
    batches.push([{ key: "ref", ticker: rows[start].parsed_data_json.ticker, decision: reference,
      row_ids: rows.slice(start, Math.min(approved, start + 500)).map(({ id: rowId }) => rowId) }]);
  }
  return { p_portfolio_id: portfolio, p_import_id: id, p_candidates: { revision: snapshot.revision,
    rows: rows.map(({ id: rowId }, index) => index < approved
      ? { id: rowId, ready: true }
      : { id: rowId, error: "Falta decisión." }) }, p_asset_batches: batches };
}

const commitSql = (args) => `select public.confirm_csv_import('${args.p_portfolio_id}', '${args.p_import_id}',
  ${jsonLiteral(args.p_candidates)}, ${jsonLiteral(args.p_asset_batches)});`;

let api;
function jwt(user) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ role: "authenticated", sub: user })}`;
  return `${token}.${createHmac("sha256", secret).update(token).digest("base64url")}`;
}

async function request(path, { user, args, profile } = {}) {
  const response = await fetch(`${api}/${path}`, {
    method: args ? "POST" : "GET",
    headers: { ...(user ? { Authorization: `Bearer ${jwt(user)}` } : {}),
      ...(args ? { "Content-Type": "application/json" } : {}), ...(profile ? { "Accept-Profile": profile } : {}) },
    body: args ? JSON.stringify(args) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  return { status: response.status, data: await response.json() };
}

const rpc = (fn, args, user = owner) => request(`rpc/${fn}`, { user, args });
const read = (id, user) => rpc("read_csv_import_rows", { p_import_id: id, p_portfolio_id: portfolio }, user);
const commit = (args, user) => rpc("confirm_csv_import", args, user);
const readOk = async (id) => {
  const response = await read(id);
  assert.equal(response.status, 200, JSON.stringify(response.data));
  return response.data;
};

async function save(rows, file = `${randomUUID()}.xlsx`, user = owner) {
  const args = { p_portfolio_id: portfolio, p_broker_id: broker, p_file_name: file, p_rows: rows };
  return rpc("save_csv_import_preview", args, user);
}
async function saveOk(rows, user) {
  const response = await save(rows, undefined, user);
  assert.equal(response.status, 200, JSON.stringify(response.data));
  assert.equal(response.data.status, "PREVIEWED");
  assert.equal(response.data.total_rows, rows.length);
  return response.data.id;
}

async function eventually(description, check, timeout = 6_000) {
  const deadline = Date.now() + timeout;
  do {
    if (await check()) return;
    await delay(50);
  } while (Date.now() < deadline);
  throw new Error(description);
}

function openSession() {
  const process = spawn("docker", sqlArgs, { stdio: ["pipe", "pipe", "pipe"], timeout: 20_000 });
  let stdout = "";
  let stderr = "";
  process.stdout.on("data", (data) => { stdout += String(data); });
  process.stderr.on("data", (data) => { stderr += String(data); });
  process.stdin.on("error", () => {});
  const finished = new Promise((resolve, reject) => {
    process.on("error", reject);
    process.on("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(stderr || `psql: ${code}`)));
  });
  finished.catch(() => {});
  return { process, finished, output: () => stdout };
}

async function whileBlocked(firstSql, secondSql, checkSecond, { release = "commit;" } = {}) {
  const first = openSession();
  const secondName = randomUUID();
  let secondOutcome;
  try {
    first.process.stdin.write(`begin; ${firstSql}\n\\echo FIRST_READY\n`);
    await eventually("la primera conexión no adquirió el bloqueo", () => first.output().includes("FIRST_READY"));
    secondOutcome = dockerAsync("docker", ["exec", "-e", `PGAPPNAME=${secondName}`, name,
      "psql", "-XAtq", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `\\set VERBOSITY verbose`, "-c", secondSql], { timeout: 14_000 });
    secondOutcome.catch(() => {});
    await eventually("la segunda conexión no esperó un lock de PostgreSQL", () => sql(
      `select count(*) from pg_stat_activity where application_name = '${secondName}' and wait_event_type = 'Lock';`,
    ) === "1");
    first.process.stdin.end(`${release}\n`);
    await first.finished;
    await checkSecond(secondOutcome);
    return first.output();
  } finally {
    if (first.process.exitCode === null) first.process.stdin.end("rollback;\n");
    await first.finished.catch(() => {});
    await secondOutcome?.catch(() => {});
  }
}

let broker;
let pgStarted = false;
let apiStarted = false;
let networkCreated = false;
const cleanupIssues = [];
try {
  const host = docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
  assert.match(process.env.DOCKER_HOST ?? host, /^(?:npipe:\/\/\/\/\.\/pipe\/[^\r\n]+|unix:\/\/\/[^\r\n]+)$/);
  assert.equal(docker(["ps", "-aq", "--filter", `name=^/${name}(-api)?$`]), "");
  docker(["network", "create", name]);
  networkCreated = true;
  console.log(`${new Date().toISOString()} · docker run --pull never ${pgImage} · ${name} (sin puerto publicado)`);
  pgStarted = true;
  docker(["run", "--pull", "never", "-d", "--name", name, "--network", name,
    "-e", `POSTGRES_PASSWORD=${password}`, pgImage, "-c", "statement_timeout=12s", "-c", "idle_in_transaction_session_timeout=15s"]);
  await eventually("PostgreSQL no está listo", () => {
    try { return sql("select 1") === "1"; } catch { return false; }
  }, 25_000);

  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create role authenticator login noinherit password '${password}'; grant anon, authenticated, service_role to authenticator;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create schema auth; create schema extensions; create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$ select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid $$;
    grant usage on schema auth to anon, authenticated;`);
  const migrations = readdirSync(new URL("supabase/migrations/", root)).filter((file) => /^\d{4}_[\w-]+\.sql$/.test(file)).sort();
  for (const file of migrations) {
    sql(readFileSync(new URL(`supabase/migrations/${file}`, root), "utf8"));
    if (file.startsWith("0017_")) {
      sql(`insert into public.assets (id,ticker,yahoo_symbol,asset_type,currency)
        values ('${dailyLegacyAsset}','COPLEGACY','COPLEGACY.CL','STOCK','COP');
        insert into public.fx_rates (from_currency,to_currency,rate,source,observed_at)
        values ('COP','USD',0.0003,'fixture','2025-02-19T06:00:00Z');`);
      assert.deepEqual(JSON.parse(sql(`set role service_role; select public.insert_verified_price_history(
        '${dailyLegacyAsset}','COPLEGACY.CL',${jsonLiteral(dailyLegacyPoints)});`)), { inserted: 2, rejected: 0 });
    }
  }
  console.log(`Migraciones: ${migrations.map((file) => file.slice(0, 4)).join(", ")}`);

  sql(`insert into auth.users (id) values ('${owner}'), ('${editor}'), ('${viewer}'), ('${outsider}');
    insert into public.portfolios (id,user_id,name) values ('${portfolio}','${owner}','CSV propio'), ('${other}','${outsider}','CSV ajeno');
    insert into public.portfolio_members (portfolio_id,user_id,role) values
      ('${portfolio}','${owner}','OWNER'), ('${portfolio}','${editor}','EDITOR'), ('${portfolio}','${viewer}','VIEWER'), ('${other}','${outsider}','OWNER');
    insert into public.assets (id,ticker,asset_type,exchange) values ('${asset}','CSVTEST','STOCK','NASDAQ');`);
  broker = sql("select id from public.brokers where code = 'XTB'");
  const databaseUrl = new URL(`postgres://${name}:5432/postgres`);
  databaseUrl.username = "authenticator";
  databaseUrl.password = password;
  apiStarted = true;
  docker(["run", "--pull", "never", "-d", "--name", apiName, "--network", name, "-p", "127.0.0.1::3000",
    "-e", `PGRST_DB_URI=${databaseUrl.href}`, "-e", "PGRST_DB_SCHEMAS=public",
    "-e", "PGRST_DB_ANON_ROLE=anon", "-e", "PGRST_DB_MAX_ROWS=1000", "-e", `PGRST_JWT_SECRET=${secret}`, apiImage]);
  const endpoint = docker(["port", apiName, "3000/tcp"]);
  assert.match(endpoint, /^127\.0\.0\.1:\d+$/);
  api = `http://${endpoint}`;
  console.log(`${new Date().toISOString()} · docker run --pull never ${apiImage} · ${apiName} · ${endpoint}`);
  await eventually("PostgREST no está listo", async () => {
    try { return (await request("brokers?select=id", { user: owner })).status === 200; } catch { return false; }
  }, 25_000);

  const mixed = rowsFixture(1002, { invalidAt: 401 });
  const complete = await saveOk(mixed, editor);
  const snapshot = await readOk(complete);
  assert.equal(snapshot.import.valid_rows, 1001);
  assert.equal(snapshot.import.invalid_rows, 1);
  assert.deepEqual(snapshot.rows.map(({ id, row_number }) => [id, row_number]), mixed.map(({ id, row_number }) => [id, row_number]));
  assert.equal(snapshot.rows[400].validation_status, "INVALID");
  const capped = await request(`csv_import_rows?select=id&import_id=eq.${complete}`, { user: owner });
  assert.equal(capped.status, 200);
  assert.equal(capped.data.length, 1000);
  const all = await commit(commitArgs(complete, snapshot), editor);
  assert.deepEqual(all, { status: 200, data: { import_id: complete, status: "COMMITTED", imported: 1001, errors: [] } });
  assertEqual(`select count(*) from public.trades where source_file_id = '${complete}' and portfolio_id = '${portfolio}' and broker_id = '${broker}' and source = 'CSV';`, 1001);
  assertEqual(`select actor_user_id from public.audit_events where entity_id = '${complete}';`, editor);
  const book = await rpc("read_dashboard_trades", { p_portfolio_id: portfolio }, viewer);
  assert.equal(book.data.count, 1001);
  assert.equal(book.data.rows.length, 1001);
  assert.equal(book.data.rows.at(-1).quantity, "1.00000000");
  assert.deepEqual((await rpc("read_dashboard_trades", { p_portfolio_id: portfolio }, outsider)).data, { count: 0, rows: [] });
  assert.equal((await request("rpc/read_dashboard_trades", { args: { p_portfolio_id: portfolio } })).status, 401);
  console.log("R10–R12: límite real de 1.000, detalle mixto íntegro y 1.001 decisiones persistidas.");

  const short = await saveOk(rowsFixture(1001));
  const partial = await commit(commitArgs(short, await readOk(short), 1000));
  assert.deepEqual(partial, { status: 200, data: { import_id: short, status: "COMMITTED", imported: 1000, errors: ["Fila 1001: Falta decisión."] } });
  assertEqual(`select count(*) from public.trades where source_file_id in ('${complete}', '${short}');`, 2001);
  console.log("R3, R4, R12: omisión explícita de decisión y dos archivos independientes con operaciones iguales.");

  const derivedRows = rowsFixture(2, { currency: "COP" });
  Object.assign(derivedRows[0].parsed_data_json, { quantity: 3, price_original: 40000, commission_original: 2000, fx_rate_to_usd: 0.00025 });
  Object.assign(derivedRows[1].parsed_data_json, { trade_type: "SELL", quantity: 1, price_original: 48000, commission_original: 4000, fx_rate_to_usd: 0.00025 });
  const derived = await saveOk(derivedRows);
  assert.equal((await commit(commitArgs(derived, await readOk(derived)))).data.imported, 2);
  assertEqual(`select string_agg(trade_type || ':' || price_usd || '/' || commission_usd || '/' || total_invested_usd, ',' order by trade_type)
    from public.trades where source_file_id = '${derived}';`, "BUY:10.00000000/0.50000000/30.50000000,SELL:12.00000000/1.00000000/-11.00000000");

  const failing = rowsFixture(1001);
  failing[500].id = failing[0].id;
  const saveError = await save(failing, "fallo-segundo-lote.xlsx");
  assert.equal(saveError.data.code, "23505");
  assertEqual("select count(*) from public.csv_imports where file_name = 'fallo-segundo-lote.xlsx';", 0);
  assertEqual(`select count(*) from public.csv_import_rows where id = '${failing[0].id}';`, 0);
  console.log("R10: error del segundo lote revierte encabezado y primeras 500 filas.");

  const incomplete = randomUUID();
  sql(`insert into public.csv_imports (id,portfolio_id,broker_id,file_name,status,total_rows,valid_rows,invalid_rows)
    values ('${incomplete}','${portfolio}','${broker}','legado-incompleto','PREVIEWED',2,2,0);
    insert into public.csv_import_rows (id,import_id,row_number,raw_data_json,parsed_data_json,validation_status)
    values ('${randomUUID()}','${incomplete}',1,'{}','{}','VALID');`);
  assert.equal((await read(incomplete)).data.code, "CI001");
  assert.equal((await commit({ p_portfolio_id: portfolio, p_import_id: incomplete, p_candidates: {}, p_asset_batches: [] })).data.code, "CI001");
  assertEqual(`select status from public.csv_imports where id = '${incomplete}';`, "PREVIEWED");
  const completeLegacy = randomUUID();
  const [legacyValid, legacyInvalid] = rowsFixture(2, { invalidAt: 2 });
  sql(`insert into public.csv_imports (id,portfolio_id,broker_id,file_name,status,total_rows,valid_rows,invalid_rows)
    values ('${completeLegacy}','${portfolio}','${broker}','legado-integro','PREVIEWED',2,1,1);
    insert into public.csv_import_rows (id,import_id,row_number,raw_data_json,parsed_data_json,validation_status,validation_error)
    values ('${legacyValid.id}','${completeLegacy}',1,'{}',${jsonLiteral(legacyValid.parsed_data_json)},'VALID',null),
      ('${legacyInvalid.id}','${completeLegacy}',2,'{}',null,'INVALID','Fila ilegible');`);
  const legacySnapshot = await readOk(completeLegacy);
  assert.deepEqual(legacySnapshot.rows.map(({ id, validation_status }) => [id, validation_status]),
    [[legacyValid.id, "VALID"], [legacyInvalid.id, "INVALID"]]);
  assert.equal((await commit(commitArgs(completeLegacy, legacySnapshot))).data.imported, 1);
  const confirmationSnapshot = { p_import_id: incomplete, p_portfolio_id: portfolio, p_for_confirmation: true };
  sql(`insert into public.trades (portfolio_id, broker_id, asset_id, trade_date, trade_type, quantity,
      price_original, currency_original, price_usd, total_invested_usd, source, source_file_id)
    values ('${portfolio}','${broker}','${asset}','2025-01-03','BUY',1,1,'USD',1,1,'CSV','${incomplete}');`);
  assert.equal((await rpc("read_csv_import_rows", confirmationSnapshot, owner)).data.code, "CI002");
  sql(`update public.csv_imports set status = 'COMMITTED' where id = '${incomplete}';`);
  assert.equal((await rpc("read_csv_import_rows", confirmationSnapshot, owner)).data.code, "CI003");
  assert.equal((await read(incomplete)).data.code, "CI001");

  const hardCase = await saveOk(rowsFixture(3));
  const hardArgs = commitArgs(hardCase, await readOk(hardCase));
  const tampered = structuredClone(hardArgs);
  tampered.p_candidates.rows[2] = tampered.p_candidates.rows[1];
  assert.equal((await commit(tampered)).data.code, "CI001");
  tampered.p_candidates.rows[2] = { ...hardArgs.p_candidates.rows[2], id: snapshot.rows[0].id };
  assert.equal((await commit(tampered)).data.code, "CI001");
  tampered.p_candidates.rows.pop();
  assert.equal((await commit(tampered)).data.code, "CI001");
  assertEqual(`select count(*) from public.trades where source_file_id = '${hardCase}';`, 0);
  console.log("R13: faltantes, duplicados y UUID de otro archivo rompen la integridad sin escrituras.");

  const legacy = await saveOk(rowsFixture(1));
  const legacyTrade = (targetPortfolio) => `insert into public.trades (portfolio_id, broker_id, asset_id, trade_date, trade_type,
      quantity, price_original, currency_original, price_usd, total_invested_usd, source, source_file_id, deleted_at)
    values ('${targetPortfolio}','${broker}','${asset}','2025-01-03','BUY',1,1,'USD',1,1,'CSV','${legacy}',now());`;
  sql(legacyTrade(portfolio));
  assertEqual(asUser(editor, `select count(*) from public.trades where source_file_id = '${legacy}' and deleted_at is not null;`), `${editor}\n1`);
  assert.equal((await commit(commitArgs(legacy, await readOk(legacy)), editor)).data.code, "CI002");
  assertEqual(`select status from public.csv_imports where id = '${legacy}';`, "PREVIEWED");
  assertEqual(`select count(*) from public.trades where source_file_id = '${legacy}';`, 1);
  sql(`update public.trades set portfolio_id = '${other}' where source_file_id = '${legacy}';`);
  assert.equal((await commit(commitArgs(legacy, await readOk(legacy)))).data.imported, 1);
  console.log("R5: legado con borrado lógico mantiene sus datos y se bloquea; referencia de otro portafolio no lo bloquea.");

  for (const user of [viewer, outsider]) assert.equal((await commit(hardArgs, user)).status, 403);
  assert.equal((await request("rpc/confirm_csv_import", { args: hardArgs })).status, 401);
  assert.equal((await request("rpc/save_csv_import_preview", { args: {
    p_portfolio_id: portfolio, p_broker_id: broker, p_file_name: "ajena.xlsx", p_rows: rowsFixture(1),
  }, user: viewer })).status, 403);
  assert.deepEqual(await read(hardCase, outsider), { status: 200, data: null });
  assert.equal((await commit({ ...hardArgs, p_portfolio_id: other })).status, 403);
  assert.equal((await commit({ ...hardArgs, p_portfolio_id: other }, outsider)).data.code, "P0002");
  assertEqual(`select count(*) from public.trades where source_file_id = '${hardCase}';`, 0);
  console.log("R4: aislamiento de VIEWER, sesión anónima y portafolio ajeno.");

  const race = await saveOk(rowsFixture(1));
  const raceArgs = commitArgs(race, await readOk(race));
  const first = await whileBlocked(asUser(owner, commitSql(raceArgs)), asUser(editor, commitSql(raceArgs)), async (second) => {
    await assert.rejects(second, /CI003/);
  });
  assert.match(first, /"status": "COMMITTED"/);
  assert.equal((await commit(raceArgs)).data.code, "CI003");
  assertEqual(`select count(*) from public.trades where source_file_id = '${race}';`, 1);
  assertEqual(`select count(*) from public.audit_events where entity_id = '${race}';`, 1);
  console.log("R1: rival bloqueado, un solo cierre y reintento tras pérdida de respuesta sin escrituras adicionales.");

  const modified = await saveOk(rowsFixture(1));
  const prepared = await readOk(modified);
  await whileBlocked(`update public.csv_import_rows set parsed_data_json = jsonb_set(parsed_data_json, '{price_original}', '555')
    where import_id = '${modified}';`, asUser(owner, commitSql(commitArgs(modified, prepared))), async (second) => {
    await assert.rejects(second, /CI001/);
  });
  assertEqual(`select count(*) from public.trades where source_file_id = '${modified}';`, 0);
  const refreshed = await readOk(modified);
  assert.equal(refreshed.rows[0].parsed_data_json.price_original, 555);
  assert.equal((await commit(commitArgs(modified, refreshed))).data.imported, 1);

  const deleting = await saveOk(rowsFixture(1));
  await whileBlocked(asUser(owner, commitSql(commitArgs(deleting, await readOk(deleting)))), asUser(editor,
    `delete from public.csv_imports where id = '${deleting}' and portfolio_id = '${portfolio}' and status <> 'COMMITTED' returning id;`), async (second) => {
    const { stdout } = await second;
    assert.equal(stdout.trim(), editor);
  });
  assertEqual(`select status from public.csv_imports where id = '${deleting}';`, "COMMITTED");
  const deleted = await saveOk(rowsFixture(1));
  const deletedArgs = commitArgs(deleted, await readOk(deleted));
  await whileBlocked(asUser(editor, `delete from public.csv_imports where id = '${deleted}' and status <> 'COMMITTED';`),
    asUser(owner, commitSql(deletedArgs)), async (second) => { await assert.rejects(second, /P0002/); });
  assertEqual(`select count(*) from public.trades where source_file_id = '${deleted}';`, 0);
  console.log("R1, R13: ambos órdenes de DELETE y edición previa de una fila bloqueada se vuelven a evaluar.");

  const fatal = await saveOk(rowsFixture(501, { ticker: "CSVNEW" }));
  const fatalArgs = commitArgs(fatal, await readOk(fatal), 501, { kind: "new", exchange: "NASDAQ", currency: "USD", asset_type: "STOCK" });
  sql(`create function public.test_fail_csv_audit() returns trigger language plpgsql as $$ begin
    if new.entity_id = '${fatal}' then
      if (select count(*) from public.trades where source_file_id = '${fatal}') <> 501 then
        raise exception 'no se insertaron los dos lotes antes del fallo';
      end if;
      raise exception using errcode = 'XX000', message = 'fallo fatal de auditoría';
    end if; return new; end; $$;
    create trigger test_fail_csv_audit before insert on public.audit_events for each row execute function public.test_fail_csv_audit();`);
  const fatalError = await commit(fatalArgs);
  assert.equal(fatalError.data.code, "XX000", JSON.stringify(fatalError));
  assertEqual(`select status from public.csv_imports where id = '${fatal}';`, "PREVIEWED");
  assertEqual(`select (select count(*) from public.trades where source_file_id = '${fatal}') +
    (select count(*) from public.audit_events where entity_id = '${fatal}') + (select count(*) from public.assets where ticker = 'CSVNEW');`, 0);
  sql("drop trigger test_fail_csv_audit on public.audit_events");
  assert.equal((await commit(fatalArgs)).data.imported, 501);
  assertEqual(`select count(*) from public.trades where source_file_id = '${fatal}';`, 501);
  console.log("R2: fallo fatal después de dos lotes revierte catálogo, trades, estado y auditoría; reintento correcto.");

  const recover = rowsFixture(502, { invalidAt: 501 });
  recover[501].parsed_data_json.currency_original = "EUR";
  const recoverId = await saveOk(recover);
  const recovered = await commit(commitArgs(recoverId, await readOk(recoverId)));
  assert.deepEqual(recovered, { status: 200, data: { import_id: recoverId, status: "COMMITTED", imported: 500,
    errors: ["Filas 502: No se pudo guardar este lote de operaciones."] } });
  assertEqual(`select count(*) from public.trades where source_file_id = '${recoverId}';`, 500);
  assertEqual(`select after_json->>'error_count' from public.audit_events where entity_id = '${recoverId}';`, 1);
  const fail = await saveOk(rowsFixture(2));
  const failArgs = commitArgs(fail, await readOk(fail), 1, { kind: "existing", asset_id: randomUUID() });
  const failed = await commit(failArgs);
  assert.equal(failed.data.imported, 0);
  assert.equal(failed.data.status, "FAILED");
  assert.match(failed.data.errors[0], /^Fila 1: Elige/);
  assert.equal(failed.data.errors[1], "Fila 2: Falta decisión.");
  assert.equal((await commit(failArgs)).data.code, "CI004");
  assertEqual(`select count(*) from public.audit_events where entity_id = '${fail}';`, 1);
  console.log("R3: error recuperable de catálogo, fallo de lote con ordinal real y FAILED terminal.");

  const legacyCop = randomUUID();
  const legacyUsd = randomUUID();
  const doubtful = randomUUID();
  const fx = randomUUID();
  const historicAsset = randomUUID();
  sql(`insert into public.assets (id,ticker,yahoo_symbol,asset_type) values ('${historicAsset}','ECOTEST','ECOTEST','STOCK');
    insert into public.market_prices (id,asset_id,price,currency,price_usd,source,observed_at) values
      ('${legacyCop}','${historicAsset}',40000,'USD',40000,'PRICE_HISTORY','2025-02-14T20:00:00Z'),
      ('${legacyUsd}','${historicAsset}',15,'USD',15,'PRICE_HISTORY','2025-02-13T20:00:00Z'),
      ('${doubtful}','${historicAsset}',40000,'USD',40000,'PRICE_HISTORY','2025-02-19T20:00:00Z');
    insert into public.fx_rates (id,from_currency,to_currency,rate,source,observed_at) values
      ('${fx}','COP','USD',0.00025,'fixture','2025-02-14T06:00:00Z'),
      (gen_random_uuid(),'USD','COP',4000,'fixture','2025-02-15T06:00:00Z'),
      (gen_random_uuid(),'COP','USD',0.0005,'fixture','2025-02-16T21:00:00Z');`);
  const points = [15, 16, 17].map((day) => ({ observedAt: `2025-02-${day}T20:00:00Z`, price: 40000 }));
  const write = `set role service_role; select public.save_verified_price_history('${historicAsset}','PRICE_HISTORY','COP','ECOTEST',${jsonLiteral(points)});`;
  assert.deepEqual(JSON.parse(sql(write)), { inserted: 1, skipped: 2, invalid_values: 0,
    missing_fx: ["2025-02-16T20:00:00+00:00", "2025-02-17T20:00:00+00:00"] });
  assert.equal(JSON.parse(sql(write)).inserted, 0);
  assertEqual(`select price::text || '/' || price_usd::text || '/' || currency from public.market_prices
    where asset_id = '${historicAsset}' and history_evidence is not null;`, "40000.00000000/10.00000000/COP");
  const manifest = `create temporary table history_manifest (id uuid, asset_id uuid, symbol text, observed_at timestamptz,
    currency text, price numeric, fx_id uuid, evidence text);
    insert into history_manifest values
      ('${legacyUsd}','${historicAsset}','ECOTEST','2025-02-13T20:00:00Z','USD',15,null,'fixture USD'),
      ('${legacyCop}','${historicAsset}','ECOTEST','2025-02-14T20:00:00Z','COP',40000,'${fx}','fixture COP'),
      ('${doubtful}','${historicAsset}','ECOTEST','2025-02-19T20:00:00Z','USD',40000,null,'');\n`;
  const recovery = readFileSync(new URL("scripts/recover-local-price-history.sql", root), "utf8");
  const runRecovery = (apply) => docker([...sqlArgs, "-v", `apply=${apply}`], { input: manifest + recovery });
  assert.match(runRecovery(false), /rehabilitable/);
  assertEqual(`select count(*) from public.market_prices where asset_id = '${historicAsset}' and history_evidence is not null;`, 1);
  assert.match(runRecovery(true), /reemplazable/);
  assert.match(runRecovery(true), /verificado/);
  assertEqual(`select count(*) from public.market_prices where asset_id = '${historicAsset}' and history_evidence is not null;`, 3);
  assertEqual(`select count(*) from public.market_prices where id in ('${legacyCop}', '${doubtful}') and price = 40000 and history_evidence is null;`, 2);
  assertEqual(`select price_usd from public.get_latest_market_prices(array['${historicAsset}']::uuid[]);`, "10.00000000");
  assertEqual(`select public.read_dashboard_price_history(array['${historicAsset}']::uuid[], '2025-02-01', '2025-03-01')->>'count';`, 3);
  const conflictingUsd = randomUUID();
  const conflictingCop = randomUUID();
  sql(`insert into public.market_prices (id,asset_id,price,currency,price_usd,source,observed_at) values
      ('${conflictingUsd}', '${historicAsset}', 22, 'USD', 22, 'PRICE_HISTORY', '2025-02-18T20:00:00Z'),
      ('${conflictingCop}', '${historicAsset}', 40000, 'USD', 40000, 'PRICE_HISTORY', '2025-02-15T20:00:00Z');
    select public.save_verified_price_history('${historicAsset}','PRICE_HISTORY','USD','ECOTEST',
      '[{"observedAt":"2025-02-18T20:00:00Z","price":23}]');`);
  const conflictManifest = manifest + `insert into history_manifest values
    ('${conflictingUsd}','${historicAsset}','ECOTEST','2025-02-18T20:00:00Z','USD',22,null,'fixture discrepante USD'),
    ('${conflictingCop}','${historicAsset}','ECOTEST','2025-02-15T20:00:00Z','COP',44000,
       (select id from public.fx_rates where observed_at = '2025-02-15T06:00:00Z'),'fixture discrepante COP');\n`;
  for (const apply of [false, true]) {
    const result = docker([...sqlArgs, "-v", `apply=${apply}`], { input: conflictManifest + recovery });
    for (const id of [conflictingUsd, conflictingCop]) assert.match(result, new RegExp(`${id}\\|dudoso\\|`));
  }
  assertEqual(`select count(*) from public.market_prices where id in ('${conflictingUsd}', '${conflictingCop}') and history_evidence is null;`, 2);

  assertEqual(`select count(*) from public.get_latest_market_prices(array['${dailyLegacyAsset}']::uuid[]);`, 0);
  const dailyHistory = `select public.read_dashboard_price_history(array['${dailyLegacyAsset}']::uuid[], '2025-02-20', '2025-02-22')->>'count';`;
  assertEqual(dailyHistory, 0);
  const dailyFx = randomUUID();
  sql(`insert into public.fx_rates (id,from_currency,to_currency,rate,source,observed_at) values
    ('${dailyFx}','COP','USD',0.00025,'fixture','2025-02-20T06:00:00Z'),
    (gen_random_uuid(),'COP','USD',0.00025,'fixture','2025-02-21T06:00:00Z');`);
  const dailyLegacyId = sql(`select id from public.market_prices where asset_id = '${dailyLegacyAsset}'
    and observed_at = '2025-02-20T20:00:00Z';`);
  const dailyManifest = `create temporary table history_manifest (id uuid, asset_id uuid, symbol text, observed_at timestamptz,
    currency text, price numeric, fx_id uuid, evidence text);
    insert into history_manifest values ('${dailyLegacyId}','${dailyLegacyAsset}','COPLEGACY.CL',
      '2025-02-20T20:00:00Z','COP',40000.000019999,'${dailyFx}','fixture Yahoo COP');\n`;
  const recoverDailyLegacy = (apply) => docker([...sqlArgs, "-v", `apply=${apply}`], { input: dailyManifest + recovery });
  assert.match(recoverDailyLegacy(false), /reemplazable/);
  assertEqual(dailyHistory, 0);
  assert.match(recoverDailyLegacy(true), /reemplazable/);
  assert.match(recoverDailyLegacy(true), /verificado/);
  assertEqual(`select price::text || '/' || price_usd::text from public.market_prices
    where asset_id = '${dailyLegacyAsset}' and history_fx_rate_id = '${dailyFx}';`, "40000.00002000/10.00000000");
  assertEqual(dailyHistory, 1);
  const writeDaily = `set role service_role; select public.insert_verified_price_history(
    '${dailyLegacyAsset}','COPLEGACY.CL',${jsonLiteral(dailyLegacyPoints)});`;
  await whileBlocked(writeDaily, writeDaily, async (secondOutcome) => {
    assert.deepEqual(JSON.parse((await secondOutcome).stdout), { inserted: 0, rejected: 0 });
  });
  assertEqual(dailyHistory, 2);
  assertEqual(`select price_usd from public.get_latest_market_prices(array['${dailyLegacyAsset}']::uuid[]);`, "10.00000000");
  assertEqual(`select count(*) from public.market_prices where asset_id = '${dailyLegacyAsset}'
    and source = 'PRICE_HISTORY_VERIFIED' and history_evidence is null and price_usd = 12;`, 2);

  sql(`insert into public.market_prices (asset_id,price,currency,price_usd,source,observed_at,history_evidence)
    select '${historicAsset}', 10, 'USD', 10, 'PRICE_HISTORY', '2025-04-01T00:00:00Z'::timestamptz + n * interval '1 minute', 'Fixture: cierre USD'
    from generate_series(0, 1000) n;`);
  const history = JSON.parse(sql(`set role service_role; select public.read_dashboard_price_history(
    array['${historicAsset}']::uuid[], '2025-04-01T00:00:00Z', '2025-04-02T00:00:00Z');`));
  assert.equal(history.count, 1001);
  assert.equal(history.rows.length, 1001);
  assert.equal(history.rows.at(-1).observed_at, "2025-04-01T16:40:00+00:00");
  console.log("R6, R14–R18: libro íntegro con RLS, FX histórica, legado aislado y recuperación local repetible.");
} finally {
  for (const [started, container] of [[apiStarted, apiName], [pgStarted, name]]) {
    if (!started || !docker(["ps", "-aq", "--filter", `name=^/${container}$`])) continue;
    try {
      docker(["stop", "--time", "5", container]);
      docker(["rm", "-v", container]);
      assert.equal(docker(["ps", "-aq", "--filter", `name=^/${container}$`]), "");
    } catch (error) { cleanupIssues.push(String(error)); }
  }
  if (networkCreated) {
    try {
      docker(["network", "rm", name]);
      assert.equal(docker(["network", "ls", "-q", "--filter", `name=^${name}$`]), "");
    } catch (error) { cleanupIssues.push(String(error)); }
  }
  if (api) {
    try { await fetch(api, { signal: AbortSignal.timeout(2_000) }); cleanupIssues.push(`Puerto aún disponible: ${api}`); }
    catch { /* Puerto ya cerrado. */ }
  }
  if (cleanupIssues.length) throw new Error(cleanupIssues.join("\n"));
  console.log(`Recursos propios cerrados y eliminados: ${name}, ${apiName}.`);
}
