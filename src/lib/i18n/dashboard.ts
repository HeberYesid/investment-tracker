export const dashboardLabels = {
  es: {
    pageTitle: "Tu portafolio consolidado",
    pageSubtitle:
      "Registra operaciones, importa CSV y mide tu rentabilidad en USD.",
    pageTitleAdvanced: "An\u00e1lisis avanzado del portafolio",
    annualBenchmark: {
      title: "Rendimiento anual en USD",
      year: "Año",
      portfolio: "Mi portafolio",
      sp500: "S&P 500",
      nasdaq: "Nasdaq-100",
      partial: "Parcial",
      currentCutoff: "Corte vigente",
      noStart: "Sin corte inicial verificado",
      noEnd: "Sin corte final verificado",
      loading: "Cargando comparación anual…",
      error: "No se pudo cargar la comparación anual.",
      methodology: "Ambos índices reinvierten dividendos brutos. El portafolio incluye los dividendos en su fecha registrada y las comisiones registradas. El cálculo encadena el rendimiento de las posiciones en USD, sin saldo de efectivo, aportes de cuenta ni compras de reinversión.",
    },
    newTrade: "Registrar operaci\u00f3n",
    importCsv: "Importar CSV",

    estimatedBanner: "Valores estimados",
    estimatedBannerDescription:
      "Los precios se calculan a partir de tus operaciones. Sincroniza para obtener cotizaciones de mercado.",

    staleBanner: "Precio desactualizado",
    staleLastSync: "Última actualización: {time}",
    staleNextSync: "Próximo intento: {time}",
    staleReasons: {
      MARKET_CLOSED: "Mercado cerrado",
      UPSTREAM_NULL: "El proveedor no devolvió precio",
      RATE_LIMITED: "Proveedor con límite de peticiones",
      NETWORK_ERROR: "Error de red con el proveedor",
      PARTIAL_FAILURE: "Sincronización parcial: algunos activos no se actualizaron",
      TOTAL_FAILURE: "La última sincronización falló",
      NONE: "",
    },
    quoteAt: "Cotización del {date}",
    quoteSource: "Fuente: {source}",
    quoteSources: { YAHOO: "Yahoo", STOOQ: "Stooq", BENCHMARK: "Benchmark", PRICE_HISTORY: "Histórico", PRICE_HISTORY_VERIFIED: "Histórico verificado", BENCHMARK_HISTORY: "Histórico del benchmark" },
    staleBannerDescription:
      "Una o m\u00e1s cotizaciones tienen m\u00e1s de 2 horas sin actualizarse. Los totales podr\u00edan no reflejar el precio m\u00e1s reciente.",
    staleBannerDetail:
      "{tickers} \u2014 estas cotizaciones tienen m\u00e1s de 2 horas sin actualizarse. Los totales podr\u00edan no reflejar el precio m\u00e1s reciente.",

    kpiEquity: "Equity total",
    kpiInvested: "Capital invertido",
    kpiPnl: "Ganancia / P\u00e9rdida",
    kpiReturn: "Rentabilidad",
    metricUnavailable: "No disponible",
    ledgerUnavailable: "No se puede calcular con los datos disponibles.",
    ledgerPartial: "Las filas disponibles no representan el total de la cartera.",
    ledgerIssues: {
      AMBIGUOUS_DAY_ORDER: "No se conoce el orden de algunas operaciones del mismo día.",
      INSUFFICIENT_QUANTITY: "Una salida supera la cantidad de títulos registrada.",
      INVALID_TRADE: "Hay operaciones con datos incompletos o no válidos.",
    },
    monthly: {
      title: "Resumen mensual",
      period: "Período (UTC)",
      openingValue: "Valor inicial",
      closingValue: "Valor final",
      atClose: "Cierre del",
      change: "Cambio de valor",
      activity: "Actividad registrada",
      tradeTypes: {
        BUY: "Compras",
        SELL: "Ventas",
        TRANSFER_IN: "Transferencias entrantes de títulos",
        TRANSFER_OUT: "Transferencias salientes de títulos",
        DIVIDEND: "Dividendos",
        FEE: "Comisiones",
      },
      sourceNote: "Valoración con cotizaciones históricas en USD; no es un cierre contable de tu extracto.",
      trmNote: "Los precios en COP se convierten con la TRM de la Superintendencia Financiera de Colombia vigente el día de cada cotización.",
      historyUnverified: "No se pudo comprobar el historial del resumen mensual",
      reasons: {
        NO_HISTORY: "No hay operaciones registradas hasta esa fecha.",
        INVALID_LEDGER: "Hay operaciones que impiden verificar las posiciones al cierre.",
        UNSUPPORTED_CURRENCY: "Hay posiciones abiertas con moneda desconocida o no admitida en el catálogo.",
        NO_PRICE: "Falta una cotización histórica verificable para al menos una posición abierta.",
        PRICE_READ_FAILED: "No se pudieron consultar los precios históricos del corte.",
        INCOMPLETE_TRADES: "Los datos de operaciones están incompletos.",
        UNCLASSIFIABLE_ACTIVITY: "No se pudo clasificar la actividad por fecha o tipo de operación.",
      },
    },
    noOpenCost: "Sin costo abierto",
    simpleReturnHint: "Porcentaje simple sobre el costo abierto. No equivale al retorno anual ni al TWR.",
    noValue: "—",

    evolutionTitle: "Evoluci\u00f3n del portafolio",
    evolutionEmpty: "A\u00fan no hay datos de evoluci\u00f3n.",
    evolutionPartial: "Mes en curso · corte parcial",
    evolutionGap: "Hay cortes sin valoración disponible.",
    evolutionMarket: "Cotización de mercado",
    evolutionEstimated: "Estimación con precios de operaciones",
    evolutionValue: "Valor del portafolio",
    evolutionFootnote:
      "Valores estimados a partir de los precios de tus operaciones.",
    evolutionFootnoteHistorical:
      "Cierres valorados con cotizaciones de mercado.",

    distributionTitle: "Distribuci\u00f3n",
    distributionEmpty: "Sin datos de distribuci\u00f3n.",
    dimBroker: "Br\u00f3ker",
    dimSector: "Sector",
    dimCountry: "Pa\u00eds",
    distributionLoadError: "No se pudo cambiar la dimensión. Se muestran los datos anteriores.",
    distributionUnclassifiedTooltip:
      "Faltan metadatos para esta dimensión en algunas posiciones.",
    unclassifiedLabel: "Sin clasificar",
    distributionStaleTooltip:
      "Cotizaci\u00f3n desactualizada (>2h). El valor puede no reflejar el precio actual.",
    distributionEstimatedTooltip:
      "Valor estimado a partir de tus operaciones. No hay precio de mercado disponible.",

    returnsTitle: "Rentabilidad",
    returnsEmpty: "Sin datos de rentabilidad.",
    groupYear: "Anual",
    groupYearHint: "Rentabilidad ajustada por flujos (Dietz modificado). Las compras, ventas y transferencias se descuentan; los dividendos y comisiones afectan el resultado.",
    groupStock: "Por activo",
    groupBroker: "Por br\u00f3ker",
    returnsLabel: "Etiqueta",
    returnsInvested: "Invertido",
    returnsActual: "Actual",
    returnsRealized: "Realizado",
    returnsUnrealized: "Latente",
    returnsCost: "Costo abierto",
    returnsPositionValue: "Valor de posiciones",
    returnsTotal: "P/L total",
    returnsLoadError: "No se pudo cambiar la agrupación. Se muestran los datos anteriores.",
    returnsPct: "Rentabilidad %",
    returnsRealizedHint: "Ganancia ya concretada por ventas y dividendos",
    returnsUnrealizedHint: "Ganancia de posiciones abiertas, a\u00fan no concretada",

    lastUpdated: "\u00daltima actualizaci\u00f3n: {date}",
    noTradesYet: "A\u00fan no hay operaciones registradas",

    benchmarkTitle: "Comparaci\u00f3n contra S&P 500",
    benchmarkSubtitle: "Tu portafolio vs. S&P 500 (\u00edndice base 100)",
    benchmarkAvailable: "Comparaci\u00f3n contra S&P 500",
    benchmarkDescription:
      "Compara la rentabilidad de tu portafolio contra el S&P 500.",
    benchmarkEmpty:
      "A\u00fan no hay datos de benchmark. Se actualizar\u00e1n diariamente tras el primer sincronizado.",
    benchmarkNoOverlap: "Se necesitan al menos dos cierres comunes con datos verificables para comparar.",
    benchmarkCoverage: (from: string, to: string) => `Período común: ${from} al ${to}.`,
    benchmarkPoints: (value: string) => `${value} pp`,
    benchmarkReturnsThrough: "Hasta",
    chartExportError: "No se pudo descargar la gráfica. Inténtalo de nuevo.",
    chartExporting: "Exportando…",
    chartDownload: "Descargar gráfico",
    benchmarkStaleBadge: "Benchmark desactualizado",
    benchmarkStaleTooltip:
      "La \u00faltima cotizaci\u00f3n del benchmark tiene m\u00e1s de 7 d\u00edas. La comparaci\u00f3n puede no reflejar el valor actual.",
    benchmarkPortfolioLegend: "Mi portafolio",
    benchmarkPortfolioReturn: "Rentabilidad del portafolio",
    benchmarkIndexValue: "\u00cdndice",
    benchmarkDeltaVsBenchmark: "Diferencia vs. S&P 500",
    syncNow: "Sincronizar ahora",
    syncRunning: "Sincronizando...",
    syncQueued: "Sincronizaci\u00f3n en cola",
    syncError: "Error al sincronizar",
    lastSync: "\u00daltima sincronizaci\u00f3n: {date}",

    benchmarkBackfillButton: "Cargar historial del S&P 500",
    benchmarkBackfillRunning: "Cargando historial...",
    benchmarkBackfillSuccess: "Historial cargado: {inserted} d\u00edas a\u00f1adidos.",
    benchmarkBackfillNoNew: "El historial ya estaba cargado.",
    benchmarkBackfillError: "Error al cargar el historial",
    benchmarkNoBenchmark:
      "A\u00fan no hay datos hist\u00f3ricos del S&P 500. Carg\u00e1 el historial para ver la comparaci\u00f3n con tu portafolio.",

    benchmarkReturnsTitle: "Rendimiento anual vs. S&P 500",
    benchmarkReturnsYear: "A\u00f1o",
    benchmarkReturnsPortfolio: "Mi portafolio",
    benchmarkReturnsSp500: "S&P 500",
    benchmarkReturnsDelta: "Diferencia",
    benchmarkReturnsYtd: (year: number | string) => `YTD ${year}`,
    benchmarkReturnsEmpty: "Sin datos suficientes para calcular el rendimiento anual.",
    benchmarkReturnsNa: "\u2014",

    emptyHeading: "Tu portafolio est\u00e1 vac\u00edo",
    emptyDescription:
      "Registra tu primera operaci\u00f3n o importa un CSV para comenzar a ver tus m\u00e9tricas.",
    emptyPrimaryCta: "Registrar operaci\u00f3n",
    emptySecondaryCta: "Importar CSV",

    relativeTimeFallback: "reci\u00e9n",

    loadingDashboard: "Cargando dashboard...",
    errorLoading: "Error al cargar el dashboard",
    retry: "Reintentar",

    demoBannerTitle: "Est\u00e1s viendo un portafolio de demostraci\u00f3n",
    demoBannerDescription:
      "Los datos que ves son de ejemplo. Inicia sesi\u00f3n para ver tu portafolio real con tus propias operaciones.",
    demoBannerCta: "Iniciar sesi\u00f3n",
  },
} as const;

export type DashboardLabels = (typeof dashboardLabels)["es"];

export function getDashboardLabels(): DashboardLabels {
  return dashboardLabels.es;
}
