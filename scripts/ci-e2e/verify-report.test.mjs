import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyRequiredTests, verifyEmailPasswordSignInTests, verifyMonthlySummaryTests } from "./verify-report.mjs";

const passed = (file, title) => ({ file: `tests/e2e/${file}.spec.ts`, title, tests: [{ status: "expected", results: [{ status: "passed" }] }] });

function report() {
  return {
    stats: { expected: 5, skipped: 0, unexpected: 0, flaky: 0 },
    suites: [
      { suites: [{ specs: [
        passed("home", "la portada es pública y muestra el portafolio demo"),
        passed("home", "la página privada solicita sesión"),
        passed("home", "la API privada responde 401 sin sesión"),
        passed("home", "el login ofrece el formulario de correo"),
      ] }] },
      { specs: [passed("csv-import", "confirma una compra por USD 20 y rechaza reconfirmar el mismo ID")] },
    ],
  };
}

test("acepta los cinco flujos obligatorios si todos pasan una vez", () => {
  assert.doesNotThrow(() => verifyRequiredTests(report()));
});

test("rechaza si desaparece el caso de CSV incluso con estadísticas verdes", () => {
  const incomplete = report();
  incomplete.suites.pop();
  assert.throws(() => verifyRequiredTests(incomplete), /resultados E2E obligatorios/);
});

test("rechaza una prueba omitida o fallida", () => {
  for (const status of ["skipped", "failed"]) {
    const invalid = report();
    invalid.suites[1].specs[0].tests[0].results[0].status = status;
    assert.throws(() => verifyRequiredTests(invalid), /prueba E2E obligatoria/);
  }
});

test("rechaza reemplazar un caso obligatorio por otro que también pasa", () => {
  const duplicate = report();
  const specs = duplicate.suites[0].suites[0].specs;
  specs[0] = specs[1];
  assert.throws(() => verifyRequiredTests(duplicate), /prueba E2E obligatoria/);
});

function emailPasswordReport() {
  const file = "email-password-sign-in";
  return {
    stats: { expected: 10, skipped: 0, unexpected: 0, flaky: 0 },
    suites: [{ specs: [
      passed(file, "entra con contraseña y el servidor y API ven la cuenta"),
      passed(file, "crea una cuenta con contraseña y conserva sus credenciales al repetir el registro"),
      passed(file, "el enlace mágico conserva el registro y acceso existentes"),
      passed(file, "la recuperación de un correo inexistente no crea una cuenta"),
      passed(file, "el correo vuelve al callback de recuperación y la Site URL conserva solo el flujo ordinario"),
      passed(file, "un formulario anterior no puede modificar otra cuenta o sesión"),
      passed(file, "establece y reemplaza una contraseña conservando identidad y permisos"),
      passed(file, "ofrece otro enlace si está vencido, reutilizado o se abre en otro navegador"),
      passed(file, "mantiene portada demo y protección web y API después de salir"),
      passed(file, "los formularios móviles funcionan con teclado y envían contraseñas solo por POST"),
    ] }],
  };
}

test("acepta los diez casos de contraseña y distingue los reportes de ambos modos", () => {
  assert.equal(verifyEmailPasswordSignInTests(emailPasswordReport()), 10);
  assert.throws(() => verifyEmailPasswordSignInTests(report()), /prueba E2E obligatoria/);
  assert.throws(() => verifyRequiredTests(emailPasswordReport()), /prueba E2E obligatoria/);
});

test("el modo de contraseña rechaza un caso ausente, repetido, omitido, fallido o reintentado", () => {
  const mutations = [
    (specs) => specs.pop(),
    (specs) => specs.push(specs[0]),
    (specs) => { specs[0].tests[0].status = "skipped"; },
    (specs) => { specs[0].tests[0].results[0].status = "failed"; },
    (specs) => { specs[0].tests[0].results.push({ status: "passed" }); },
  ];
  for (const mutate of mutations) {
    const invalid = emailPasswordReport();
    mutate(invalid.suites[0].specs);
    assert.throws(() => verifyEmailPasswordSignInTests(invalid), /resultados? E2E obligatorios?|prueba E2E obligatoria/);
  }
});

test("el modo de contraseña rechaza errores globales y totales incompatibles", () => {
  for (const field of ["skipped", "unexpected", "flaky"]) {
    const invalid = emailPasswordReport();
    invalid.stats[field] = 1;
    assert.throws(() => verifyEmailPasswordSignInTests(invalid), /resultados E2E obligatorios/);
  }
  const invalid = emailPasswordReport();
  invalid.errors = [{ message: "fallo global" }];
  assert.throws(() => verifyEmailPasswordSignInTests(invalid), /resultados E2E obligatorios/);
});

test("el resumen mensual exige sus cuatro flujos sin reintentos ni sustituciones", () => {
  const file = "monthly-portfolio-summary";
  const specs = [
    passed(file, "muestra solo el portafolio activo con historial"),
    passed(file, "conserva el resumen al aplicar y limpiar filtros"),
    passed(file, "mantiene lectura móvil y orden de teclado"),
    passed(file, "valora COP tras ejecutar y repetir la sincronización histórica local"),
  ];
  const monthly = {
    stats: { expected: 4, skipped: 0, unexpected: 0, flaky: 0 },
    suites: [{ specs }],
  };
  assert.equal(verifyMonthlySummaryTests(monthly), 4);
  for (const mutate of [
    (cases) => cases.pop(),
    (cases) => { cases[0] = cases[1]; },
    (cases) => { cases[0].file = "home.spec.ts"; },
    (cases) => { cases[0].tests[0].results.push({ status: "passed" }); },
  ]) {
    const invalid = structuredClone(monthly);
    mutate(invalid.suites[0].specs);
    assert.throws(() => verifyMonthlySummaryTests(invalid), /resultados E2E obligatorios|prueba E2E obligatoria/);
  }
});
