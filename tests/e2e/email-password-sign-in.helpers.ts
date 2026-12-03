import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { expect, type APIRequestContext, type Page, type Response } from "playwright/test";

export const site = "http://localhost:3100";
export const signin = "/api/v1/auth/signin";
export const recovery = "/api/v1/auth/recovery";
export const update = "/api/v1/auth/recovery/update";
export const updatePage = "/auth/recovery/update";
export const verifierCookie = "it-recovery-verifier";
export const permitCookie = "it-recovery-permit";
export const recoveryTitle = "Configura o recupera tu contraseña";
export const updateTitle = "Elige una nueva contraseña";
export const neutralMessage = "Si la cuenta existe, recibirás un enlace. Ábrelo en este mismo navegador.";
export const invalidCredentials = "Correo electrónico o contraseña incorrectos.";

type Settings = { api: string; mail: string; dbContainer: string; publishableKey: string; serviceKey: string };

export function ephemeralSettings(baseURL: string | undefined): Settings {
  const portBase = Number(process.env.CI_E2E_SUPABASE_PORT_BASE ?? "55420");
  const api = `http://127.0.0.1:${portBase + 1}`;
  const mail = `http://127.0.0.1:${portBase + 4}`;
  const dbContainer = process.env.CI_E2E_EMAIL_PASSWORD_DB_CONTAINER;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const dockerHost = process.env.DOCKER_HOST ?? "";
  if (process.env.CI !== "true" || baseURL !== site || process.env.NEXT_PUBLIC_SITE_URL !== site ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== api || process.env.CI_E2E_MAIL_URL !== mail ||
      !Number.isInteger(portBase) || portBase < 1024 || portBase > 65531 || (portBase <= 3100 && portBase + 4 >= 3100) ||
      !dbContainer || !/^supabase_db_it-ci-[a-f0-9]{8}-[a-f0-9]{3}$/.test(dbContainer) ||
      !/^(?:unix:\/\/\/[^\r\n]+|npipe:\/\/\/\/\.\/pipe\/[^\r\n]+)$/.test(dockerHost) || process.env.DOCKER_CONTEXT ||
      !publishableKey || !serviceKey || !/^[a-f0-9]{64}$/.test(process.env.AUTH_RECOVERY_SECRET ?? "")) {
    throw new Error("Esta suite requiere el stack efímero en loopback: node scripts/ci-e2e/run.mjs --email-password-sign-in.");
  }
  return { api, mail, dbContainer, publishableKey, serviceKey };
}

export const testEmail = () => `auth-ci-${randomUUID()}@example.com`;
export const testPassword = () => ` A7!${randomUUID()}z `;

function admin(settings: Settings) {
  return createClient(settings.api, settings.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function createPasswordAccount(settings: Settings) {
  const email = testEmail();
  const password = testPassword();
  const { data, error } = await admin(settings).auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error("No se pudo crear la cuenta sintética en Auth.");
  return { id: data.user.id, email, password };
}

export async function accountIds(settings: Settings, email: string) {
  const query = new URLSearchParams({ filter: email, page: "1", per_page: "20" });
  const response = await fetch(`${settings.api}/auth/v1/admin/users?${query}`, {
    headers: { apikey: settings.serviceKey, Authorization: `Bearer ${settings.serviceKey}` },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`No se pudo comprobar el conjunto de cuentas sintéticas (${response.status}).`);
  const { users } = await response.json() as { users: { id: string; email: string }[] };
  expect(users.length).toBeLessThan(20);
  return users.filter((user) => user.email === email).map((user) => user.id);
}

export async function sessionAccessToken(page: Page, settings: Settings) {
  const cookies = await page.context().cookies(site);
  const client = createServerClient(settings.api, settings.publishableKey, { cookies: { getAll: () => cookies, setAll() {} } });
  const { data, error } = await client.auth.getSession();
  const token = data.session?.access_token;
  if (error || !token) throw new Error("El navegador no recibió una sesión SSR.");
  return token;
}

export async function markSessionForRefresh(page: Page, settings: Settings) {
  const storageKey = `sb-${new URL(settings.api).hostname.split(".")[0]}-auth-token`;
  const browserCookies = await page.context().cookies(site);
  const parts = browserCookies.filter(({ name }) => name === storageKey || name.startsWith(`${storageKey}.`))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const value = parts.map((part) => part.value).join("");
  if (!value.startsWith("base64-")) throw new Error("La cookie SSR local no tiene la codificación esperada.");
  const session = JSON.parse(Buffer.from(value.slice(7), "base64url").toString("utf8"));
  session.expires_at = Math.floor(Date.now() / 1000) - 1;
  const stale = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  const replacement = parts.map((part, index) => ({
    ...part,
    value: stale.slice(index * 3180, (index + 1) * 3180),
  }));
  if (replacement.map((part) => part.value).join("") !== stale) throw new Error("La cookie SSR local no cabe en sus fragmentos.");
  await page.context().addCookies(replacement);
}

export async function accountSnapshot(page: Page, settings: Settings) {
  const jwt = await sessionAccessToken(page, settings);
  const client = createClient(settings.api, settings.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: auth, error: authError } = await client.auth.getUser(jwt);
  if (authError || !auth.user) throw new Error("Auth no reconoce la sesión actual.");
  const { id, email } = auth.user;
  const [profiles, owned, memberships] = await Promise.all([
    client.from("profiles").select("id,full_name,locale,base_currency,created_at").eq("id", id),
    client.from("portfolios").select("id,name").eq("user_id", id).order("id"),
    client.rpc("list_my_portfolio_memberships"),
  ]);
  if (profiles.error || owned.error || memberships.error) throw new Error("No se pudo leer la identidad y membresías de la sesión.");
  return {
    id, email, profiles: profiles.data, owned: owned.data,
    memberships: memberships.data as { portfolio_id: string; name: string; role: string; base_currency: string }[],
  };
}

export async function revokeSession(page: Page, settings: Settings) {
  const token = await sessionAccessToken(page, settings);
  const headers = { apikey: settings.publishableKey, Authorization: `Bearer ${token}` };
  const revoked = await fetch(`${settings.api}/auth/v1/logout?scope=local`, {
    method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(10_000),
  });
  expect(revoked.status).toBe(204);
  const user = await fetch(`${settings.api}/auth/v1/user`, { headers, redirect: "error", signal: AbortSignal.timeout(10_000) });
  expect(user.status).toBe(403);
  expect(user.headers.get("x-sb-error-code")).toBe("session_not_found");
}

export function expireRecoveryMail(settings: Settings, email: string) {
  if (!/^auth-ci-[a-f0-9-]{36}@example\.com$/.test(email)) throw new Error("La cuenta debe ser sintética.");
  // Cambiar la fecha de emisión conserva el token y prueba la expiración en Auth,
  // sin acortar la vigencia de los demás flujos ni esperar una hora.
  let updated: string;
  try {
    updated = execFileSync("docker", ["exec", "-i", settings.dbContainer, "psql", "-XAtq", "-v", "ON_ERROR_STOP=1", "-h", "/var/run/postgresql", "-U", "postgres", "-d", "postgres"], {
      encoding: "utf8", timeout: 10_000, stdio: ["pipe", "pipe", "pipe"],
      input: `update auth.users set recovery_sent_at = now() - interval '2 days'
              where email = '${email}' and recovery_sent_at is not null returning 'expired';`,
    }).trim();
  } catch {
    throw new Error("No se pudo expirar el correo en el PostgreSQL efímero.");
  }
  expect(updated).toBe("expired");
}

type MailSummary = { ID: string; To: { Address: string }[] };

async function messages(settings: Settings, email: string) {
  const response = await fetch(`${settings.mail}/api/v1/messages?limit=100`, { redirect: "error", signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error("Mailpit no devolvió los mensajes esperados.");
  const { messages } = await response.json() as { messages: MailSummary[] | null };
  return (messages ?? []).filter(({ To }) => To.some(({ Address }) => Address === email));
}

async function receiveLink(page: Page, settings: Settings, email: string, flow: "magic" | "recovery" | "signup", send: () => Promise<void>) {
  const linkTypes = flow === "magic" ? ["signup", "magiclink"] : [flow];
  const previous = new Set((await messages(settings, email)).map(({ ID }) => ID));
  await send();
  let link: URL | undefined;
  await expect.poll(async () => {
    for (const message of await messages(settings, email)) {
      if (previous.has(message.ID)) continue;
      const response = await fetch(`${settings.mail}/api/v1/message/${encodeURIComponent(message.ID)}`, {
        redirect: "error", signal: AbortSignal.timeout(5_000),
      });
      expect(response.status).toBe(200);
      const { HTML } = await response.json() as { HTML: string };
      const href = await page.evaluate((html) => [...new DOMParser().parseFromString(html, "text/html").links]
        .map((anchor) => anchor.getAttribute("href"))
        .find((value) => value?.includes("/auth/v1/verify?")), HTML);
      if (!href || !URL.canParse(href)) continue;
      const verify = new URL(href);
      if (verify.origin !== settings.api || verify.pathname !== "/auth/v1/verify") {
        throw new Error("El enlace de Mailpit apunta fuera de Auth efímero.");
      }
      if (!linkTypes.some((type) => verify.searchParams.get("type") === type)) continue;
      const target = verify.searchParams.get("redirect_to") ?? "";
      if (!URL.canParse(target)) throw new Error("El correo no indica una redirección válida.");
      const callback = new URL(target);
      expect(callback.origin).toBe(site);
      expect(callback.pathname).toBe("/auth/callback");
      expect(callback.searchParams.getAll("flow")).toEqual(flow === "recovery" ? ["recovery"] : []);
      link = verify;
      return true;
    }
    return false;
  }, { message: "Mailpit entrega un enlace nuevo del flujo esperado", timeout: 12_000 }).toBe(true);
  if (!link) throw new Error("Mailpit no recibió el enlace del flujo esperado.");
  return link;
}

export async function verifyMailLink(link: URL) {
  let response: globalThis.Response;
  try {
    response = await fetch(link, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new Error("Auth efímero no respondió al abrir el correo de prueba.");
  }
  expect(response.status).toBe(303);
  const location = response.headers.get("location") ?? "";
  if (!URL.canParse(location) || new URL(location).origin !== site) {
    throw new Error("Auth no devolvió una redirección al sitio de prueba.");
  }
  const callback = new URL(location);
  expect(callback.pathname).toBe("/auth/callback");
  return callback;
}

export async function visitCallback(page: Page, callback: URL) {
  if (callback.origin !== site || !["/", "/auth/callback"].includes(callback.pathname)) {
    throw new Error("La verificación no volvió al callback del sitio efímero.");
  }
  return page.goto(callback.href).catch(() => { throw new Error("Falló la navegación desde el callback local."); });
}

export function withNext(next?: string) {
  return next === undefined ? "/login" : `/login?${new URLSearchParams({ next })}`;
}

export function magicMail(page: Page, settings: Settings, email: string, next?: string) {
  return receiveLink(page, settings, email, "magic", async () => {
    await page.goto(withNext(next));
    await page.getByLabel("Correo electrónico", { exact: true }).fill(email);
    await page.getByRole("button", { name: "Enviar enlace mágico" }).click();
    await expect(page.getByRole("heading", { name: "Revisa tu bandeja" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Si podemos enviar un enlace");
  });
}

export async function magicSignIn(page: Page, settings: Settings, email: string, next?: string) {
  const callback = await verifyMailLink(await magicMail(page, settings, email, next));
  expect(callback.searchParams.has("code")).toBe(true);
  await visitCallback(page, callback);
}

export function signupMail(page: Page, settings: Settings, email: string, submit: () => Promise<void>) {
  return receiveLink(page, settings, email, "signup", submit);
}

export function watchPost(page: Page, path: string) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === site && url.pathname === path && response.request().method() === "POST";
  });
}

export async function submitRecovery(page: Page, email: string) {
  await page.goto("/auth/recovery");
  await page.getByLabel("Correo electrónico", { exact: true }).fill(email);
  const response = watchPost(page, recovery);
  await page.getByRole("button", { name: "Enviar enlace de recuperación" }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  expect(await result.json()).toEqual({ message: neutralMessage });
  await expect(page.getByRole("status").filter({ hasText: neutralMessage })).toBeVisible();
  return result;
}

export function recoveryMail(page: Page, settings: Settings, email: string) {
  return receiveLink(page, settings, email, "recovery", async () => { await submitRecovery(page, email); });
}

export async function recoveryForm(page: Page, settings: Settings, email: string) {
  const callback = await verifyMailLink(await recoveryMail(page, settings, email));
  expect(callback.searchParams.getAll("flow")).toEqual(["recovery"]);
  expect(callback.searchParams.has("code")).toBe(true);
  await visitCallback(page, callback);
  return expectRecoveryForm(page, email);
}

export async function expectRecoveryForm(page: Page, email: string) {
  await expect(page).toHaveURL(`${site}${updatePage}`);
  await expect(page.getByRole("heading", { name: updateTitle })).toBeVisible();
  await expect(page.getByText(email, { exact: false })).toBeVisible();
  const attemptId = await page.locator('input[type="hidden"][name="attemptId"]').inputValue();
  expect(/^[a-f0-9-]{36}$/i.test(attemptId)).toBe(true);
  return attemptId;
}

export async function expectNoRecoveryForm(page: Page) {
  await expect(page.getByRole("link", { name: "Solicitar otro enlace" })).toHaveAttribute("href", "/auth/recovery");
  await expect(page.getByLabel("Nueva contraseña", { exact: true })).toHaveCount(0);
}

export async function post(request: APIRequestContext, path: string, data: object) {
  return request.post(path, { data, headers: { Origin: site }, maxRedirects: 0 });
}

export async function expectUpdateRejected(page: Page, attemptId: string, password: string) {
  const response = await post(page.request, update, { attemptId, password });
  expect(response.status()).toBe(403);
  expect(await response.json()).toEqual({ error: { code: "FORBIDDEN", message: expect.any(String) } });
}

export async function expectCurrentPassword(settings: Settings, email: string, password: string, id: string) {
  const client = createClient(settings.api, settings.publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  expect(error === null).toBe(true);
  expect(data.user?.id).toBe(id);
  const logout = await client.auth.signOut({ scope: "local" });
  expect(logout.error === null).toBe(true);
}

export async function savePassword(page: Page, password: string) {
  await page.getByLabel("Nueva contraseña", { exact: true }).fill(password);
  const response = watchPost(page, update);
  await page.getByRole("button", { name: "Guardar contraseña" }).click();
  await expectPasswordSaved(page, await response);
}

export async function expectPasswordSaved(page: Page, response: Response) {
  expect(response.status()).toBe(200);
  expect(await response.headerValue("cache-control")).toMatch(/no-store/i);
  await expect(page).toHaveURL(`${site}/`);
  expect((await page.context().cookies(site)).some(({ name }) => name === permitCookie)).toBe(false);
}

export async function expectPasswordRejected(page: Page, email: string, password: string) {
  const response = await post(page.request, signin, { email, password });
  expect(response.status()).toBe(401);
  const body = await response.json();
  expect(body).toEqual({ error: { code: expect.any(String), message: invalidCredentials } });
  await expectGuestApi(page);
  return body;
}

export async function expectGuestApi(page: Page) {
  const response = await page.request.get("/api/v1/trades", { maxRedirects: 0 });
  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: { code: "UNAUTHORIZED", message: "No autenticado." } });
}

export async function signOut(page: Page) {
  const result = await post(page.request, "/api/v1/auth/signout", {});
  expect(result.status()).toBe(200);
}
