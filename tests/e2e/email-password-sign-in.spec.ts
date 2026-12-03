import { randomUUID } from "node:crypto";
import { expect, test as base, type Locator, type Page, type Request } from "playwright/test";
import { EXPECTED_PORTFOLIO_HEADER } from "../../src/lib/portfolio-context";
import {
  accountIds, accountSnapshot, createPasswordAccount, ephemeralSettings, expireRecoveryMail, expectCurrentPassword,
  expectGuestApi, expectNoRecoveryForm, expectPasswordRejected, expectPasswordSaved, expectRecoveryForm,
  expectUpdateRejected, invalidCredentials, magicMail, magicSignIn, markSessionForRefresh, neutralMessage, permitCookie, post, recovery,
  recoveryForm, recoveryMail, recoveryTitle, revokeSession, savePassword, signin, signOut, signupMail, site, submitRecovery,
  testEmail, testPassword, update, updatePage, verifierCookie, verifyMailLink, visitCallback, watchPost, withNext,
} from "./email-password-sign-in.helpers";

const test = base.extend<{ ephemeral: ReturnType<typeof ephemeralSettings> }>({
  ephemeral: [async ({ baseURL, request }, use) => {
    const settings = ephemeralSettings(baseURL);
    // El proxy cuenta la IP de loopback para todo el worker. Dar a cada caso
    // presupuesto suficiente conserva el límite real durante sus peticiones;
    // el recorrido de identidad y permisos supera las 20 llamadas a la API.
    await expect.poll(async () => {
      const probe = await request.get("/api/v1/health", { maxRedirects: 0 });
      const remaining = Number(probe.headers()["x-ratelimit-remaining"] ?? "0");
      await probe.dispose();
      return remaining;
    }, { intervals: [1_000, 2_000, 5_000], timeout: 65_000 }).toBeGreaterThanOrEqual(35);
    await use(settings);
  }, { auto: true, timeout: 70_000 }],
});

const destination = "/trades?ticker=AAPL&filtro=Valor%2FUSD%2Bbase";
const hostileDestination = "https://example.invalid/ajeno";
const emailField = (page: Page) => page.getByLabel("Correo electrónico", { exact: true });
const passwordField = (page: Page) => page.getByLabel("Contraseña", { exact: true });
const newPasswordField = (page: Page) => page.getByLabel("Nueva contraseña", { exact: true });
const submitLogin = (page: Page) => page.getByRole("button", { name: "Iniciar sesión", exact: true });
const signup = "/api/v1/auth/signup";

async function expectAuthError(page: Page) {
  await expect(page).toHaveURL(/^http:\/\/localhost:3100\/auth\/error(?:\?|$)/);
  await expect(page.getByRole("heading", { name: "No pudimos iniciar sesión" })).toBeVisible();
  await expectNoRecoveryForm(page);
}

async function expectNoPermit(page: Page) {
  expect((await page.context().cookies(site)).some(({ name }) => name === permitCookie)).toBe(false);
}

async function expectSignedIn(page: Page, path = "/trades") {
  await expect(page).toHaveURL(`${site}${path}`);
  await expect(page.getByRole("heading", { name: "Operaciones", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Salir", exact: true })).toBeVisible();
}

test("entra con contraseña y el servidor y API ven la cuenta", async ({ page, ephemeral }) => {
  const account = await createPasswordAccount(ephemeral);
  await page.goto(withNext(destination));
  await expect(emailField(page)).toHaveCount(1);
  await expect(page.getByRole("button", { name: "Enviar enlace mágico" })).toBeVisible();
  await emailField(page).fill(account.email);
  await passwordField(page).fill(account.password);
  const completed = watchPost(page, signin);
  await passwordField(page).press("Enter");
  const response = await completed;
  expect(response.status()).toBe(200);
  expect(await response.headerValue("cache-control")).toMatch(/no-store/i);
  expect((await response.headerValues("set-cookie")).some((value) => /^sb-.+-auth-token(?:\.\d+)?=/.test(value))).toBe(true);
  await expectSignedIn(page, destination);
  const identity = await accountSnapshot(page, ephemeral);
  expect(identity).toMatchObject({ id: account.id, email: account.email });
  const api = await page.request.get("/api/v1/trades");
  expect(api.status()).toBe(200);
  expect(await api.json()).toMatchObject({ data: [], meta: { total: 0 } });

  await signOut(page);
  for (const next of [undefined, hostileDestination]) {
    const result = await post(page.request, signin, { email: account.email, password: account.password, next });
    expect(result.status()).toBe(200);
    expect(await result.json()).toEqual({ next: "/" });
    if (next === undefined) await signOut(page);
  }
});

test("crea una cuenta con contraseña y conserva sus credenciales al repetir el registro", async ({ page, ephemeral }, testInfo) => {
  test.setTimeout(45_000);
  const email = testEmail();
  const password = testPassword();
  expect(await accountIds(ephemeral, email)).toEqual([]);
  await page.goto(withNext(destination));
  await page.getByRole("link", { name: "Crear cuenta", exact: true }).click();
  const signupForm = page.getByRole("form", { name: "Crea tu cuenta" });
  const signupEmail = signupForm.getByLabel("Correo electrónico", { exact: true });
  const signupPassword = signupForm.getByLabel("Contraseña", { exact: true });
  await expect(signupEmail).toHaveAttribute("autocomplete", "username");
  await expect(signupPassword).toHaveAttribute("autocomplete", "new-password");
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: viewport.height });
  await signupEmail.focus();
  await signupEmail.fill(email);
  await page.keyboard.press("Tab");
  await expect(signupPassword).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await signupEmail.clear();
  await page.screenshot({ path: testInfo.outputPath("registro-320.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: testInfo.outputPath("registro-1280.png"), fullPage: true });
  await page.setViewportSize({ width: 320, height: viewport.height });
  await signupEmail.fill(email);
  const link = await signupMail(page, ephemeral, email, async () => {
    await signupPassword.fill(password);
    const completed = watchPost(page, signup);
    await signupPassword.press("Enter");
    const response = await completed;
    expect(response.status()).toBe(200);
    expect(await response.headerValue("cache-control")).toContain("no-store");
    await expect(page.getByRole("status")).toContainText("Ábrelo en este mismo navegador");
    await expectGuestApi(page);
  });
  await visitCallback(page, await verifyMailLink(link));

  await expectSignedIn(page, destination);
  const account = await accountSnapshot(page, ephemeral);
  expect(account.email).toBe(email);
  expect(account.profiles).toEqual([expect.objectContaining({ id: account.id })]);
  expect(account.owned).toEqual([{ id: expect.any(String), name: "Mi portafolio" }]);
  expect(account.memberships).toEqual([expect.objectContaining({ portfolio_id: account.owned[0].id, role: "OWNER" })]);
  await signOut(page);

  const differentPassword = testPassword();
  const repeated = await post(page.request, signup, { email, password: differentPassword });
  expect(repeated.status()).toBe(200);
  expect(await repeated.json()).toEqual({ message: expect.any(String) });
  expect(repeated.headersArray().some(({ name, value }) =>
    name.toLowerCase() === "set-cookie" && value.includes("-code-verifier"))).toBe(false);
  await expectPasswordRejected(page, email, differentPassword);

  await page.goto(withNext(destination));
  await emailField(page).fill(email);
  await passwordField(page).fill(password);
  await submitLogin(page).click();
  await expectSignedIn(page, destination);
  expect(await accountSnapshot(page, ephemeral)).toEqual(account);
  expect(await accountIds(ephemeral, email)).toEqual([account.id]);
});

test("el enlace mágico conserva el registro y acceso existentes", async ({ page, ephemeral }) => {
  test.setTimeout(45_000);
  const email = testEmail();
  expect(await accountIds(ephemeral, email)).toEqual([]);
  await magicSignIn(page, ephemeral, email, destination);
  await expectSignedIn(page, destination);
  const [id] = await accountIds(ephemeral, email);
  expect(Boolean(id)).toBe(true);
  expect(await accountSnapshot(page, ephemeral)).toMatchObject({ id, email });

  await signOut(page);
  await magicSignIn(page, ephemeral, email, hostileDestination);
  await expect(page).toHaveURL(`${site}/`);
  expect(await accountIds(ephemeral, email)).toEqual([id]);
  expect(await accountSnapshot(page, ephemeral)).toMatchObject({ id, email });
  await expectNoPermit(page);
});

test("la recuperación de un correo inexistente no crea una cuenta", async ({ page, ephemeral }) => {
  const known = await createPasswordAccount(ephemeral);
  const unknown = testEmail();
  const existing = await submitRecovery(page, known.email);
  const absent = await submitRecovery(page, unknown);
  expect(absent.status()).toBe(existing.status());
  expect(await absent.json()).toEqual(await existing.json());
  const cookies = (await page.context().cookies(site)).filter(({ name }) => name.startsWith("it-recovery-"));
  expect(cookies.map(({ name, httpOnly, sameSite }) => ({ name, httpOnly, sameSite })))
    .toEqual([{ name: verifierCookie, httpOnly: true, sameSite: "Lax" }]);
  expect(await accountIds(ephemeral, unknown)).toEqual([]);
  await expectGuestApi(page);
  await page.goto(updatePage);
  await expectNoRecoveryForm(page);
});

test("el correo vuelve al callback de recuperación y la Site URL conserva solo el flujo ordinario", async ({ page, ephemeral }) => {
  test.setTimeout(60_000);
  const recoveryAccount = await createPasswordAccount(ephemeral);
  const magicEmail = testEmail();
  const comeback = await verifyMailLink(await recoveryMail(page, ephemeral, recoveryAccount.email));
  expect(comeback.searchParams.getAll("flow")).toEqual(["recovery"]);
  const recoveryCode = comeback.searchParams.get("code");
  expect(Boolean(recoveryCode)).toBe(true);

  // Cuentas distintas permiten conservar ambos verificadores sin que Auth reemplace el correo anterior.
  const ordinary = await verifyMailLink(await magicMail(page, ephemeral, magicEmail));
  const magicCode = ordinary.searchParams.get("code");
  expect(Boolean(magicCode)).toBe(true);
  const fallback = (code: string) => new URL(`/?${new URLSearchParams({ code })}`, site);
  await visitCallback(page, fallback(recoveryCode!));
  await expectAuthError(page);
  await expectNoPermit(page);
  await expectGuestApi(page);

  await visitCallback(page, fallback(magicCode!));
  await expect(page).toHaveURL(`${site}/`);
  expect(await accountSnapshot(page, ephemeral)).toMatchObject({ email: magicEmail });
  await expectNoPermit(page);
  await signOut(page);

  const originalMagicVerifier = (await page.context().cookies(site)).filter(({ name }) => name.endsWith("-code-verifier"));
  await magicMail(page, ephemeral, testEmail());
  const pendingMagicVerifier = (await page.context().cookies(site)).filter(({ name }) => name.endsWith("-code-verifier"));
  expect(originalMagicVerifier).toHaveLength(0);
  expect(pendingMagicVerifier).toHaveLength(1);
  expect((await post(page.request, signin, { email: recoveryAccount.email, password: recoveryAccount.password })).status()).toBe(200);
  await page.context().addCookies(pendingMagicVerifier);
  const directCallback = await verifyMailLink(await recoveryMail(page, ephemeral, recoveryAccount.email));
  await markSessionForRefresh(page, ephemeral);

  const staleUpdate = await post(page.request, update, { attemptId: randomUUID(), password: testPassword() });
  expect(staleUpdate.status()).toBe(403);
  expect(staleUpdate.headers()["set-cookie"]).toBeUndefined();
  const callbackResponse = page.waitForResponse((response) => response.url() === directCallback.href);
  const view = await visitCallback(page, directCallback);
  expect(await view?.headerValue("cache-control")).toMatch(/private.*no-store/i);
  const cookieHeaders = await (await callbackResponse).headerValues("set-cookie");
  expect(cookieHeaders.some((value) => value.includes("-code-verifier="))).toBe(false);
  expect((await page.context().cookies(site)).filter(({ name }) => name.endsWith("-code-verifier"))).toEqual(pendingMagicVerifier);
  await expectRecoveryForm(page, recoveryAccount.email);
});

test("un formulario anterior no puede modificar otra cuenta o sesión", async ({ page, ephemeral }) => {
  test.setTimeout(60_000);
  const owner = await createPasswordAccount(ephemeral);
  const other = await createPasswordAccount(ephemeral);
  const rejectedPassword = testPassword();
  const oldAttempt = await recoveryForm(page, ephemeral, owner.email);
  const previous = await page.context().cookies(site);
  expect(previous.some(({ name }) => name === permitCookie)).toBe(true);
  const previousJwt = await accountSnapshot(page, ephemeral);
  expect(previousJwt.id).toBe(owner.id);

  for (const account of [other, owner]) {
    const switched = await post(page.request, signin, { email: account.email, password: account.password });
    expect(switched.status()).toBe(200);
    expect((await accountSnapshot(page, ephemeral)).id).toBe(account.id);
    await page.reload();
    await expectNoRecoveryForm(page);
    await expectUpdateRejected(page, oldAttempt, rejectedPassword);
  }

  const currentAttempt = await recoveryForm(page, ephemeral, owner.email);
  expect(currentAttempt === oldAttempt).toBe(false);
  await expectUpdateRejected(page, oldAttempt, rejectedPassword);
  expect(await expectRecoveryForm(page, owner.email)).toBe(currentAttempt);
  await revokeSession(page, ephemeral);
  expect((await page.context().cookies(site)).some(({ name }) => name === permitCookie)).toBe(true);
  await page.reload();
  await expectNoRecoveryForm(page);
  await expectUpdateRejected(page, currentAttempt, rejectedPassword);

  await expectCurrentPassword(ephemeral, owner.email, owner.password, owner.id);
  await expectCurrentPassword(ephemeral, other.email, other.password, other.id);
});

const sampleTrade = {
  trade_type: "BUY", trade_date: "2025-01-15", ticker: "AAPL", broker_code: "ETORO", quantity: 1,
  price_original: "20", commission_original: "0", currency_original: "USD", fx_rate_to_usd: "1",
  asset_reference: { kind: "existing", asset_id: "a0000000-0000-0000-0000-000000000001" },
};

test("establece y reemplaza una contraseña conservando identidad y permisos", async ({ page, browser, ephemeral }) => {
  test.setTimeout(75_000);
  const email = testEmail();
  const firstPassword = testPassword();
  const newPassword = testPassword();
  await magicSignIn(page, ephemeral, email, "/trades");
  await expectSignedIn(page);
  const original = await accountSnapshot(page, ephemeral);
  expect(original.profiles).toEqual([{ id: original.id, locale: "es", base_currency: "USD", full_name: null, created_at: expect.any(String) }]);
  expect(original.owned).toHaveLength(1);
  expect(original.memberships).toEqual([{ portfolio_id: original.owned[0].id, name: "Mi portafolio", base_currency: "USD", role: "OWNER" }]);

  const owner = await createPasswordAccount(ephemeral);
  const ownerContext = await browser.newContext({ baseURL: site });
  let viewPortfolio: string;
  let tradeId: string;
  try {
    const ownerPage = await ownerContext.newPage();
    expect((await post(ownerPage.request, signin, { email: owner.email, password: owner.password })).status()).toBe(200);
    const snapshot = await accountSnapshot(ownerPage, ephemeral);
    viewPortfolio = snapshot.memberships[0].portfolio_id;
    const invitation = await post(ownerPage.request, "/api/v1/portfolio/members", { email, role: "VIEWER" });
    expect(invitation.status()).toBe(201);
    const trade = await post(ownerPage.request, "/api/v1/trades", sampleTrade);
    expect(trade.status()).toBe(201);
    ({ id: tradeId } = await trade.json() as { id: string });
  } finally {
    await ownerContext.close();
  }

  const selected = await post(page.request, "/api/v1/portfolio/active", { portfolio_id: viewPortfolio });
  expect(selected.status()).toBe(204);
  const baseline = await accountSnapshot(page, ephemeral);
  expect(baseline.memberships).toHaveLength(2);
  expect(baseline.memberships).toContainEqual({ portfolio_id: viewPortfolio, name: "Mi portafolio", base_currency: "USD", role: "VIEWER" });

  async function verifyIdentityAndPermissions() {
    await page.goto("/trades");
    await expectSignedIn(page);
    await expect(page.getByLabel("Portafolio activo")).toHaveValue(viewPortfolio);
    await expect(page.getByRole("option", { name: "Mi portafolio · Solo lectura" })).toHaveAttribute("value", viewPortfolio);
    await expect(page.getByRole("link", { name: "Nueva Operación" })).toHaveCount(0);
    expect(await accountSnapshot(page, ephemeral)).toEqual(baseline);
    expect(await accountIds(ephemeral, email)).toEqual([original.id]);
    const trades = await page.request.get("/api/v1/trades");
    expect(trades.status()).toBe(200);
    expect(await trades.json()).toMatchObject({ data: [{ id: tradeId, portfolio_id: viewPortfolio }], meta: { total: 1 } });
    const denied = await page.request.post("/api/v1/trades", {
      headers: { Origin: site, [EXPECTED_PORTFOLIO_HEADER]: viewPortfolio }, data: sampleTrade,
    });
    expect(denied.status()).toBe(403);
    expect(await denied.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
  }

  await verifyIdentityAndPermissions();
  await signOut(page);
  const noPassword = await expectPasswordRejected(page, email, firstPassword);
  expect(await expectPasswordRejected(page, testEmail(), firstPassword)).toEqual(noPassword);
  await recoveryForm(page, ephemeral, email);
  await savePassword(page, firstPassword);
  await verifyIdentityAndPermissions();
  await signOut(page);
  expect((await post(page.request, signin, { email, password: firstPassword })).status()).toBe(200);
  await verifyIdentityAndPermissions();

  await recoveryForm(page, ephemeral, email);
  await savePassword(page, newPassword);
  await signOut(page);
  expect(await expectPasswordRejected(page, email, firstPassword)).toEqual(noPassword);
  expect((await post(page.request, signin, { email, password: newPassword })).status()).toBe(200);
  await verifyIdentityAndPermissions();
  await signOut(page);
  await magicSignIn(page, ephemeral, email, "/trades");
  await verifyIdentityAndPermissions();
});

test("ofrece otro enlace si está vencido, reutilizado o se abre en otro navegador", async ({ page, browser, ephemeral }) => {
  test.setTimeout(65_000);
  const account = await createPasswordAccount(ephemeral);
  const candidate = testPassword();
  const expiredLink = await recoveryMail(page, ephemeral, account.email);
  expireRecoveryMail(ephemeral, account.email);
  const expired = await verifyMailLink(expiredLink);
  expect(expired.searchParams.get("error_code")).toBe("otp_expired");
  await visitCallback(page, expired);
  await expectAuthError(page);
  await expectNoPermit(page);
  await expectUpdateRejected(page, randomUUID(), candidate);

  const freshLink = await recoveryMail(page, ephemeral, account.email);
  const invalid = new URL(`/auth/callback?${new URLSearchParams({ code: randomUUID(), flow: "recovery" })}`, site);
  await visitCallback(page, invalid);
  await expectAuthError(page);
  await expectNoPermit(page);
  const verifier = (await page.context().cookies(site)).find(({ name }) => name === verifierCookie);
  if (!verifier) throw new Error("La solicitud vigente no dejó su verificador en el navegador.");

  const otherBrowser = await browser.newContext({ baseURL: site });
  try {
    const otherPage = await otherBrowser.newPage();
    const valid = await verifyMailLink(freshLink);
    expect(valid.searchParams.has("code")).toBe(true);
    await visitCallback(otherPage, valid);
    await expectAuthError(otherPage);
    await expectNoPermit(otherPage);
    await expectGuestApi(otherPage);
    await expectUpdateRejected(otherPage, randomUUID(), candidate);

    await visitCallback(page, valid);
    const attempt = await expectRecoveryForm(page, account.email);

    // Reabrir el correo vuelve a pasar por Auth, mientras que repetir el callback solo reutiliza el código.
    const reopened = await verifyMailLink(freshLink);
    expect(reopened.searchParams.get("error_code")).toBe("otp_expired");
    await visitCallback(otherPage, reopened);
    await expectAuthError(otherPage);
    await expectNoPermit(otherPage);

    await otherBrowser.addCookies([verifier]);
    await visitCallback(otherPage, valid);
    await expectAuthError(otherPage);
    await expectNoPermit(otherPage);
    await expectUpdateRejected(otherPage, attempt, candidate);
    await expectCurrentPassword(ephemeral, account.email, account.password, account.id);
  } finally {
    await otherBrowser.close();
  }

  await page.goto(updatePage);
  await page.getByRole("link", { name: "Solicitar otro enlace" }).click();
  await expect(page.getByRole("heading", { name: recoveryTitle })).toBeVisible();
  await recoveryForm(page, ephemeral, account.email);
  await savePassword(page, candidate);
  await expectCurrentPassword(ephemeral, account.email, candidate, account.id);
});

test("mantiene portada demo y protección web y API después de salir", async ({ page, ephemeral }) => {
  test.setTimeout(45_000);
  const account = await createPasswordAccount(ephemeral);
  async function verifyGuest() {
    await page.goto("/");
    await expect(page).toHaveURL(`${site}/`);
    await expect(page.getByTestId("demo-banner")).toBeVisible();
    await page.goto(destination);
    const login = new URL(page.url());
    expect(login.origin).toBe(site);
    expect(login.pathname).toBe("/login");
    expect(login.searchParams.getAll("next")).toEqual([destination]);
    await expect(page.getByRole("heading", { name: "Inicia sesión", exact: true })).toBeVisible();
    await expectGuestApi(page);
    await page.goto("/auth/recovery");
    await expect(page.getByRole("heading", { name: recoveryTitle })).toBeVisible();
  }
  await verifyGuest();

  const attempt = await recoveryForm(page, ephemeral, account.email);
  await submitRecovery(page, testEmail());
  const before = await page.context().cookies(site);
  expect(before.map(({ name }) => name)).toEqual(expect.arrayContaining([verifierCookie, permitCookie, expect.stringMatching(/^sb-.+-auth-token/)]));
  await page.goto("/trades");
  await expectSignedIn(page);
  const signout = watchPost(page, "/api/v1/auth/signout");
  await page.getByRole("button", { name: "Salir", exact: true }).click();
  expect((await signout).status()).toBe(200);
  await expect(page).toHaveURL(`${site}/login`);
  expect((await page.context().cookies(site)).map(({ name }) => name)
    .filter((name) => name === verifierCookie || name === permitCookie || /^sb-.+-auth-token/.test(name))).toEqual([]);
  await verifyGuest();

  await page.goto(updatePage);
  await expectNoRecoveryForm(page);
  await expectUpdateRejected(page, attempt, testPassword());
});

async function expectKeyboardFocus(control: Locator) {
  await expect(control).toBeFocused();
  const focusPainted = await control.evaluate((element) => {
    const style = getComputedStyle(element);
    return (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== "none";
  });
  expect(focusPainted, "el control enfocado tiene un indicador visible").toBe(true);
}

async function tabTo(page: Page, control: Locator) {
  await page.keyboard.press("Tab");
  await expectKeyboardFocus(control);
}

async function pastePassword(page: Page, input: Locator, password: string) {
  await page.evaluate((value) => navigator.clipboard.writeText(value), password);
  await input.press("ControlOrMeta+V");
  await expect.poll(async () => (await input.inputValue()) === password).toBe(true);
}

async function togglePasswordWithKeyboard(page: Page, input: Locator) {
  await expect(input).toHaveAttribute("type", "password");
  await tabTo(page, page.getByRole("button", { name: "Mostrar contraseña" }));
  await page.keyboard.press("Space");
  await expect(input).toHaveAttribute("type", "text");
  await expectKeyboardFocus(page.getByRole("button", { name: "Ocultar contraseña" }));
  await page.keyboard.press("Space");
  await expect(input).toHaveAttribute("type", "password");
}

test("los formularios móviles funcionan con teclado y envían contraseñas solo por POST", async ({ page, context, ephemeral, isMobile }) => {
  test.setTimeout(55_000);
  expect(isMobile).toBe(true);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: site });
  const account = await createPasswordAccount(ephemeral);
  const wrong = testPassword();
  const changed = testPassword();
  const requests: Request[] = [];
  page.on("request", (request) => { requests.push(request); });
  await page.goto("/login");
  const email = emailField(page);
  const password = passwordField(page);
  await expect(email).toHaveCount(1);
  await expect(email).toHaveAttribute("autocomplete", "username");
  await expect(password).toHaveAttribute("autocomplete", "current-password");
  await tabTo(page, email);
  await page.keyboard.type(account.email);
  await tabTo(page, password);
  await pastePassword(page, password, wrong);
  await togglePasswordWithKeyboard(page, password);
  await tabTo(page, submitLogin(page));
  const failure = watchPost(page, signin);
  await page.keyboard.press("Enter");
  expect((await failure).status()).toBe(401);
  await expect(page.locator("main").getByRole("alert")).toHaveText(invalidCredentials);
  await expectKeyboardFocus(submitLogin(page));
  await tabTo(page, page.getByRole("button", { name: "Enviar enlace mágico" }));
  await tabTo(page, page.getByRole("link", { name: "Configurar o recuperar contraseña" }));
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: recoveryTitle })).toBeVisible();
  const recoveryEmail = emailField(page);
  await expect(recoveryEmail).toHaveAttribute("autocomplete", "email");
  await page.reload();
  await tabTo(page, recoveryEmail);
  await page.keyboard.type(account.email);
  const send = page.getByRole("button", { name: "Enviar enlace de recuperación" });
  await tabTo(page, send);
  const sent = watchPost(page, recovery);
  await page.keyboard.press("Enter");
  expect((await sent).status()).toBe(200);
  await expect(page.getByRole("status")).toHaveText(neutralMessage);
  await expectKeyboardFocus(send);

  const attemptId = await recoveryForm(page, ephemeral, account.email);
  const newPassword = newPasswordField(page);
  await expect(newPassword).toHaveAttribute("autocomplete", "new-password");
  await tabTo(page, newPassword);
  await pastePassword(page, newPassword, account.password);
  await togglePasswordWithKeyboard(page, newPassword);
  const save = page.getByRole("button", { name: "Guardar contraseña" });
  await tabTo(page, save);
  const unchanged = watchPost(page, update);
  await page.keyboard.press("Enter");
  expect((await unchanged).status()).toBe(400);
  await expect(page.locator("main").getByRole("alert")).toHaveText("Elige una contraseña diferente de la anterior.");
  await expectKeyboardFocus(save);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await expectKeyboardFocus(newPassword);
  await newPassword.press("ControlOrMeta+A");
  await pastePassword(page, newPassword, changed);
  const saved = watchPost(page, update);
  await newPassword.press("Enter");
  await expectPasswordSaved(page, await saved);

  const submissions = requests.filter((request) => [signin, update].includes(new URL(request.url()).pathname));
  expect(submissions).toHaveLength(3);
  for (const [index, expectedPassword] of [wrong, account.password, changed].entries()) {
    const request = submissions[index];
    expect(request.method()).toBe("POST");
    expect(new URL(request.url()).origin).toBe(site);
    expect(new URL(request.url()).search).toBe("");
    expect(await request.headerValue("origin")).toBe(site);
    expect(request.postDataJSON().password === expectedPassword).toBe(true);
    if (index !== 0) expect(request.postDataJSON().attemptId === attemptId).toBe(true);
  }
  expect(requests.some((request) => {
    const url = decodeURIComponent(request.url());
    return [wrong, account.password, changed].some((value) => url.includes(value));
  })).toBe(false);
});
