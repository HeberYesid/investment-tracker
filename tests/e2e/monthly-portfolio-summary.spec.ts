import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "playwright/test";

const utcDate = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
const summaryHeading = (page: Page) => page.getByRole("heading", { name: "Resumen mensual", exact: true });
const summaryCard = (page: Page) => page.getByTestId("monthly-summary");

function localClients(baseURL: string | undefined) {
  const port = Number(process.env.CI_E2E_SUPABASE_PORT_BASE ?? "55420") + 1;
  const origin = `http://127.0.0.1:${port}`;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const appOrigin = "http://localhost:3100";
  if (process.env.MONTHLY_E2E_ISOLATED !== "1" || process.env.NEXT_PUBLIC_SUPABASE_URL !== origin ||
      baseURL !== appOrigin || !serviceKey || !publishableKey) {
    throw new Error("La prueba requiere un stack Supabase efímero en loopback y MONTHLY_E2E_ISOLATED=1.");
  }
  const fetchLocal: typeof fetch = (input, init) => {
    const request = new Request(input, init);
    if (new URL(request.url).origin !== origin) throw new Error("Destino fuera del Supabase local.");
    return fetch(request, { redirect: "error" });
  };
  return {
    admin: createClient(origin, serviceKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetchLocal } }),
    signIn: async (page: Page, email: string, password: string) => {
      const cookies = new Map<string, string>();
      const client = createServerClient(origin, publishableKey, {
        global: { fetch: fetchLocal },
        cookies: {
          getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
          setAll: (updates) => { for (const { name, value } of updates) cookies.set(name, value); },
        },
      });
      const { error } = await client.auth.signInWithPassword({ email, password });
      if (error || cookies.size === 0) throw new Error("No se pudo crear la sesión de prueba local.");
      await page.context().addCookies([...cookies].map(([name, value]) => ({ name, value, url: baseURL, sameSite: "Lax" })));
    },
  };
}

const monthlyTest = test.extend<{
  portfolioFixture: {
    opening: string; start: string; end: string; emptyId: string; firstId: string; secondId: string;
    futureId: string; partialId: string; addCopPosition: () => Promise<string>; signInWithoutPortfolio: () => Promise<void>;
  };
}>({
  portfolioFixture: async ({ page, baseURL }, provide) => {
    const { admin, signIn } = localClients(baseURL);
    const cleanupUsers: string[] = [];
    const quoteIds = [randomUUID(), randomUUID(), randomUUID()];
    const fxIds = [randomUUID(), randomUUID()];
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const opening = utcDate(year, month - 1, 0);
    const start = utcDate(year, month - 1, 1);
    const end = utcDate(year, month, 0);
    const current = utcDate(year, month, 1);
    async function syntheticAccount() {
      const email = `monthly-${randomUUID()}@example.com`;
      const password = randomUUID();
      const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
      if (error || !data.user) throw new Error("No se pudo crear una cuenta de prueba local.");
      cleanupUsers.push(data.user.id);
      const { data: membership, error: membershipError } = await admin.from("portfolio_members")
        .select("portfolio_id").eq("user_id", data.user.id).single();
      if (membershipError || !membership) throw new Error("No se creó el portafolio inicial de prueba.");
      return { email, password, id: data.user.id, portfolioId: membership.portfolio_id as string };
    }
    try {
      const account = await syntheticAccount();
      const firstId = account.portfolioId;
      const secondId = randomUUID();
      const emptyId = randomUUID();
      const futureId = randomUUID();
      const partialId = randomUUID();
      const additional = [[secondId, "Cartera B"], [emptyId, "Cartera vacía"], [futureId, "Cartera posterior"], [partialId, "Cartera con apertura sin datos"]];
      expect((await admin.from("portfolios").insert(additional.map(([id, name]) => ({ id, name, user_id: account.id })))).error).toBeNull();
      expect((await admin.from("portfolio_members").insert(additional.map(([portfolio_id]) => ({ portfolio_id, user_id: account.id, role: "OWNER" })))).error).toBeNull();
      const { data: asset, error: assetError } = await admin.from("assets").select("id").eq("ticker", "AAPL").eq("exchange", "NASDAQ").single();
      const { data: broker, error: brokerError } = await admin.from("brokers").select("id").eq("code", "ETORO").single();
      if (assetError || brokerError || !asset || !broker) throw new Error("Faltan referencias en la semilla local.");
      const buy = (portfolio_id: string, trade_date: string, quantity: number) => ({
        portfolio_id, trade_date, quantity, trade_type: "BUY", asset_id: asset.id, broker_id: broker.id,
        price_original: 80, currency_original: "USD", price_usd: 80, total_invested_usd: quantity * 80, source: "MANUAL",
      });
      expect((await admin.from("trades").insert([
        buy(firstId, opening, 10), buy(firstId, start, 2), buy(secondId, opening, 3),
        buy(futureId, current, 5), buy(partialId, start, 1),
      ])).error).toBeNull();
      expect((await admin.from("market_prices").insert([
        { id: quoteIds[0], asset_id: asset.id, price: 100, price_usd: 100, source: "PRICE_HISTORY", currency: "USD", observed_at: `${opening}T23:59:59Z`, history_evidence: "Fixture E2E: cierre USD" },
        { id: quoteIds[1], asset_id: asset.id, price: 110, price_usd: 110, source: "PRICE_HISTORY", currency: "USD", observed_at: `${end}T23:59:59Z`, history_evidence: "Fixture E2E: cierre USD" },
        { id: quoteIds[2], asset_id: asset.id, price: 120, price_usd: 120, source: "YAHOO", currency: "USD", observed_at: now.toISOString() },
      ])).error).toBeNull();

      // No encolar sincronizaciones reales si se activa el intento automático del dashboard.
      await page.route("**/api/v1/admin/sync/run", (route) => route.abort());
      await signIn(page, account.email, account.password);
      await provide({ opening, start, end, firstId, secondId, emptyId, futureId, partialId,
        addCopPosition: async () => {
          const { data: cop, error } = await admin.from("assets").select("id").eq("yahoo_symbol", "ECOPETROL.CL").single();
          if (error || !cop) throw new Error("Falta la referencia COP de la semilla local.");
          expect((await admin.from("trades").insert({
            ...buy(secondId, opening, 10), asset_id: cop.id, price_original: 4000, currency_original: "COP",
            fx_rate_to_usd: 0.00025, price_usd: 1, total_invested_usd: 10,
          })).error).toBeNull();
          expect((await admin.from("fx_rates").insert([opening, end].map((date, index) => ({
            id: fxIds[index], from_currency: "COP", to_currency: "USD", rate: 0.00025,
            source: "TEST", observed_at: `${date}T12:00:00Z`,
          })))).error).toBeNull();
          return cop.id as string;
        },
        signInWithoutPortfolio: async () => {
          const other = await syntheticAccount();
          expect((await admin.from("portfolios").delete().eq("id", other.portfolioId).eq("user_id", other.id)).error).toBeNull();
          await page.context().clearCookies();
          await signIn(page, other.email, other.password);
        },
      });
    } finally {
      const result = await admin.from("market_prices").delete().in("id", quoteIds);
      const failures = result.error ? [`cotizaciones: ${result.error.code}`] : [];
      const dependent = await admin.from("market_prices").delete().in("history_fx_rate_id", fxIds);
      if (dependent.error) failures.push(`cierres COP: ${dependent.error.code}`);
      const fx = await admin.from("fx_rates").delete().in("id", fxIds);
      if (fx.error) failures.push(`tasas: ${fx.error.code}`);
      for (const id of cleanupUsers) {
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) failures.push(`cuenta: ${error.code ?? error.status}`);
      }
      if (failures.length) throw new Error(`No se pudieron limpiar todas las filas del stack efímero (${failures.join(", ")}).`);
    }
  },
});

async function switchPortfolio(page: Page, id: string) {
  const selector = page.getByLabel("Portafolio activo");
  await expect(selector).toBeEnabled();
  await selector.selectOption(id);
  await Promise.all([
    page.waitForEvent("framenavigated", { predicate: (frame) => frame === page.mainFrame() }),
    page.getByRole("button", { name: "Cambiar portafolio" }).click(),
  ]);
  await expect(selector).toHaveValue(id);
}

function amount(page: Page, expectedUsd: number, signed = false) {
  const expected = new Intl.NumberFormat("es-CO", { style: "currency", currency: "USD", currencyDisplay: "code", signDisplay: signed ? "exceptZero" : "auto" }).format(expectedUsd);
  return summaryCard(page).getByText(expected, { exact: true });
}

monthlyTest("muestra solo el portafolio activo con historial", async ({ page, browser, baseURL, portfolioFixture }) => {
  const { firstId, secondId, emptyId, futureId, signInWithoutPortfolio } = portfolioFixture;
  const anonymous = await browser.newContext({ baseURL });
  try {
    const demo = await anonymous.newPage();
    await demo.goto("/");
    await expect(demo.getByTestId("demo-banner")).toBeVisible();
    await expect(summaryHeading(demo)).toHaveCount(0);
  } finally {
    await anonymous.close();
  }
  await page.goto("/");
  // Seleccionar de forma explícita: todas las carteras creadas en una misma transacción pueden compartir fecha.
  if (await page.getByLabel("Portafolio activo").inputValue() !== firstId) await switchPortfolio(page, firstId);
  await expect(summaryHeading(page)).toHaveCount(1);
  await expect(amount(page, 1_000)).toBeVisible();
  await expect(amount(page, 1_320)).toBeVisible();
  await expect(amount(page, 320, true)).toBeVisible();
  await switchPortfolio(page, secondId);
  await expect(summaryHeading(page)).toHaveCount(1);
  await expect(amount(page, 330)).toBeVisible();
  await expect(amount(page, 30, true)).toBeVisible();
  await expect(amount(page, 1_320)).toHaveCount(0);
  await switchPortfolio(page, emptyId);
  await expect(page.getByTestId("dashboard-empty")).toBeVisible();
  await expect(summaryHeading(page)).toHaveCount(0);
  await switchPortfolio(page, futureId);
  await expect(page.getByTestId("dashboard-ready")).toBeVisible();
  await expect(summaryHeading(page)).toHaveCount(0);
  await signInWithoutPortfolio();
  await page.goto("/");
  await expect(page.getByText("No tienes un portafolio activo.")).toBeVisible();
  await expect(summaryHeading(page)).toHaveCount(0);
});

monthlyTest("conserva el resumen al aplicar y limpiar filtros", async ({ page, portfolioFixture }) => {
  const traffic: string[] = [];
  page.on("request", (request) => {
    if (!["fetch", "xhr"].includes(request.resourceType())) return;
    const url = new URL(request.url());
    const isNavigation = url.origin === "http://localhost:3100" && request.headers().rsc === "1";
    if (isNavigation || request.method() !== "GET") return;
    traffic.push(url.pathname);
  });
  await page.goto("/");
  if (await page.getByLabel("Portafolio activo").inputValue() !== portfolioFixture.firstId) await switchPortfolio(page, portfolioFixture.firstId);
  const card = summaryCard(page);
  await expect(amount(page, 320, true)).toBeVisible();
  const chart = page.getByTestId("evolution-chart");
  const period = chart.getByTestId("evolution-period");
  const metrics = page.getByRole("region", { name: "Valoración actual" });
  await expect(metrics.getByRole("term")).toHaveText(["Valor actual del portafolio", "Capital invertido", "Ganancia / pérdida", "Rentabilidad simple"]);
  expect(await metrics.evaluate((element) => ["evolution-chart", "monthly-summary"].every((id) =>
    element.compareDocumentPosition(document.querySelector(`[data-testid="${id}"]`)!) & Node.DOCUMENT_POSITION_FOLLOWING,
  ))).toBe(true);
  await expect(period).toBeVisible();
  const originalPeriod = await period.innerText();
  const before = await card.innerText();
  await page.getByLabel("Hasta", { exact: true }).fill(portfolioFixture.opening);
  await expect(page).toHaveURL(new RegExp(`to=${portfolioFixture.opening}`));
  await expect(period).not.toHaveText(originalPeriod);
  await expect(chart.getByText(/corte parcial/)).toHaveCount(0);
  await expect(card).toHaveText(before, { useInnerText: true });
  await expect(summaryHeading(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Limpiar", exact: true }).click();
  await expect(page).not.toHaveURL(/to=/);
  await expect(period).toHaveText(originalPeriod);
  await expect(card).toHaveText(before, { useInnerText: true });
  expect(traffic).toEqual([]);
});

monthlyTest("mantiene lectura móvil y orden de teclado", async ({ page, portfolioFixture }, info) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto("/");
  if (await page.getByLabel("Portafolio activo").inputValue() !== portfolioFixture.partialId) await switchPortfolio(page, portfolioFixture.partialId);
  const card = summaryCard(page);
  await expect(card.getByText("No disponible", { exact: true })).toHaveCount(2);
  await expect(amount(page, 110)).toBeVisible();
  await expect(card.getByText("Compras", { exact: true })).toBeVisible();
  await expect(card.locator(`time[datetime="${portfolioFixture.start}"]`).first()).toBeVisible();
  await expect(card.locator(`time[datetime="${portfolioFixture.end}"]`).first()).toBeVisible();
  await expect(card.locator("[tabindex], a, button, input, select")).toHaveCount(0);
  const sync = page.getByRole("button", { name: /Sincronizar ahora/ });
  const previousControl = await sync.isVisible() ? sync : page.getByRole("button", { name: "Cambiar portafolio" });
  await previousControl.focus();
  await page.keyboard.press("Tab");
  const from = page.getByLabel("Desde", { exact: true });
  await expect(from).toBeFocused();
  expect(await from.evaluate((element) => element.matches(":focus-visible"))).toBe(true);
  expect(await card.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await card.screenshot({ path: info.outputPath("resumen-movil.png") });
  await page.setViewportSize({ width: 1280, height: 850 });
  await switchPortfolio(page, portfolioFixture.firstId);
  await expect(amount(page, 320, true)).toBeVisible();
  expect(await summaryCard(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await summaryCard(page).screenshot({ path: info.outputPath("resumen-escritorio.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await summaryCard(page).screenshot({ path: info.outputPath("resumen-oscuro.png") });
});

monthlyTest("valora COP tras ejecutar y repetir la sincronización histórica local", async ({ page, baseURL, portfolioFixture }, info) => {
  const { admin } = localClients(baseURL);
  const { opening, end, firstId, secondId, addCopPosition } = portfolioFixture;
  const assetId = await addCopPosition();
  const origin = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const runtime = process.env.MONTHLY_E2E_DENO;
  const container = process.env.MONTHLY_E2E_DB_CONTAINER;
  if (!runtime || !container || !/^supabase_db_it-ci-[0-9a-f-]+$/.test(container)) {
    throw new Error("Falta el runtime Deno o el contenedor del piloto local.");
  }
  const sync = () => {
    // Capturar el trabajo de pg_net dentro de la transacción para entregarlo solo al handler local.
    const dispatch = execFileSync("docker", ["exec", "-i", container, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], {
      input: `begin;
        insert into public.sync_settings (key, value) values
          ('EDGE_FUNCTION_BASE', 'http://127.0.0.1'), ('SUPABASE_ANON_KEY', 'sb_publishable_test') on conflict (key) do nothing;
        set local role service_role;
        select public.enqueue_sync_run('PRICES_HISTORY') as run_id \\gset
        reset role;
        delete from net.http_request_queue
        where url = 'http://127.0.0.1/functions/v1/sync-asset-prices-history'
          and convert_from(body, 'UTF8')::jsonb = '{"event":"history-ready"}'::jsonb
          and not (headers ? 'x-sync-dispatch-token')
        returning json_build_object('runId', :'run_id', 'signal', convert_from(body, 'UTF8')::jsonb);
        commit;`, encoding: "utf8", timeout: 10_000, stdio: ["pipe", "pipe", "pipe"],
    }).trim();
    if (!dispatch) throw new Error("Postgres no produjo el despacho histórico local.");
    const output = execFileSync(runtime, ["run", "--no-lock", "--node-modules-dir=manual", "--allow-env",
      `--allow-net=${new URL(origin).host}`, "tests/e2e/fixtures/monthly-history.ts", origin, opening, end], {
      env: {
        ...process.env, SUPABASE_URL: origin, APP_URL: "", ADMIN_CACHE_TOKEN: "",
        MARKET_DATA_YAHOO_BASE_URL: "http://yahoo.test", MARKET_DATA_TRM_BASE_URL: "http://trm.test",
      }, input: dispatch, encoding: "utf8", timeout: 40_000,
    });
    return JSON.parse(output) as { runId: string };
  };
  const providerRequests: string[] = [];
  page.on("request", (request) => {
    const { hostname } = new URL(request.url());
    if (/(?:yahoo\.com|datos\.gov\.co|yahoo\.test|trm\.test)$/.test(hostname)) providerRequests.push(hostname);
  });
  await page.goto("/");
  if (await page.getByLabel("Portafolio activo").inputValue() !== secondId) await switchPortfolio(page, secondId);
  await expect(summaryCard(page).getByText("No disponible", { exact: true })).toHaveCount(3);
  await expect(summaryCard(page).getByText(/Falta una cotización histórica verificable/)).toHaveCount(2);

  for (const attempt of [1, 2]) {
    const { runId } = sync();
    const result = await admin.from("market_sync_runs").select("kind,status,history_dispatch_pending,error").eq("id", runId).single();
    expect(result).toMatchObject({
      data: { kind: "PRICES_HISTORY", status: "SUCCESS", history_dispatch_pending: false }, error: null,
    });
    const errors: Array<{ assetId: string | null }> = JSON.parse(result.data?.error ?? "[]");
    expect(errors.filter(({ assetId: failedAsset }) => failedAsset === assetId || failedAsset === null)).toEqual([]);
    expect(await admin.from("monthly_cop_prices").select("quote_date,price_usd::text").eq("asset_id", assetId).order("quote_date")).toMatchObject({
      data: [{ quote_date: opening, price_usd: "1.00000000" }, { quote_date: end, price_usd: "2.00000000" }], error: null,
    });
    expect(await admin.from("market_prices").select("price,price_usd::text").eq("asset_id", assetId)
      .eq("source", "PRICE_HISTORY_VERIFIED").order("observed_at")).toMatchObject({
      data: [{ price: 4100, price_usd: "1.02500000" }, { price: 6100, price_usd: "1.52500000" }], error: null,
    });
    await page.reload();
    for (const [value, signed] of [[310, false], [350, false], [40, true]] as const) {
      await expect(amount(page, value, signed)).toBeVisible();
    }
    await summaryCard(page).getByText("Ver fechas de cierre y actividad").click();
    await expect(summaryCard(page).getByText(/TRM de la Superintendencia Financiera de Colombia/)).toBeVisible();
    await expect(summaryCard(page).getByText("Compras", { exact: true }).locator("+ dd")).toHaveText("0");
    if (attempt === 2) await summaryCard(page).screenshot({ path: info.outputPath("resumen-cop.png") });
  }
  await switchPortfolio(page, firstId);
  await expect(amount(page, 1_320)).toBeVisible();
  await expect(amount(page, 350)).toHaveCount(0);
  await expect(summaryCard(page).getByText(/TRM de la Superintendencia/)).toHaveCount(0);
  expect(providerRequests).toEqual([]);
});
