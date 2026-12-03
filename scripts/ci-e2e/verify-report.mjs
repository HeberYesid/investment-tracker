const pilot = new Map([
  ["home.spec.ts", new Set([
    "la portada es pública y muestra el portafolio demo",
    "la página privada solicita sesión",
    "la API privada responde 401 sin sesión",
    "el login ofrece el formulario de correo",
  ])],
  ["csv-import.spec.ts", new Set([
    "confirma una compra por USD 20 y rechaza reconfirmar el mismo ID",
  ])],
]);

const emailPassword = new Map([
  ["email-password-sign-in.spec.ts", new Set([
    "entra con contraseña y el servidor y API ven la cuenta",
    "crea una cuenta con contraseña y conserva sus credenciales al repetir el registro",
    "el enlace mágico conserva el registro y acceso existentes",
    "la recuperación de un correo inexistente no crea una cuenta",
    "el correo vuelve al callback de recuperación y la Site URL conserva solo el flujo ordinario",
    "un formulario anterior no puede modificar otra cuenta o sesión",
    "establece y reemplaza una contraseña conservando identidad y permisos",
    "ofrece otro enlace si está vencido, reutilizado o se abre en otro navegador",
    "mantiene portada demo y protección web y API después de salir",
    "los formularios móviles funcionan con teclado y envían contraseñas solo por POST",
  ])],
]);

const monthly = new Map([
  ["monthly-portfolio-summary.spec.ts", new Set([
    "muestra solo el portafolio activo con historial",
    "conserva el resumen al aplicar y limpiar filtros",
    "mantiene lectura móvil y orden de teclado",
    "valora COP tras ejecutar y repetir la sincronización histórica local",
  ])],
]);

function verifySuite(report, required) {
  const seen = new Set();
  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      const file = spec.file.split(/[\\/]/).at(-1);
      const key = `${file}:${spec.title}`;
      const [test] = spec.tests;
      if (!required.get(file)?.has(spec.title) || seen.has(key) || spec.tests.length !== 1 ||
          test?.status !== "expected" || test.results.length !== 1 || test.results[0].status !== "passed") {
        throw new Error("Una prueba E2E obligatoria falta, no aprobó o se ejecutó más de una vez.");
      }
      seen.add(key);
    }
    for (const nested of suite.suites ?? []) visit(nested);
  }
  for (const suite of report.suites ?? []) visit(suite);
  const expected = [...required.values()].reduce((total, tests) => total + tests.size, 0);
  if (seen.size !== expected || report.stats?.expected !== expected || report.stats?.skipped !== 0 ||
      report.stats?.unexpected !== 0 || report.stats?.flaky !== 0 || report.errors?.length) {
    throw new Error("El reporte no contiene todos los resultados E2E obligatorios sin omisiones.");
  }
  return expected;
}

export function verifyRequiredTests(report) {
  return verifySuite(report, pilot);
}

export function verifyEmailPasswordSignInTests(report) {
  return verifySuite(report, emailPassword);
}

export function verifyMonthlySummaryTests(report) {
  return verifySuite(report, monthly);
}
