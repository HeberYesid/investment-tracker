export const importLabels = {
  es: {
    title: "Importar operaciones",
    description:
      "Importa operaciones desde los extractos de tus brókeres. Revisa y confirma cada importación.",
    selectBroker: "Seleccionar bróker",
    selectBrokerHelp: "Elige el bróker que generó el extracto.",
    stepsLabel: "Pasos de importación",
    stepComplete: "Completado",
    steps: ["Bróker", "Archivo", "Revisar", "Confirmar"],
    uploadFile: "Cargar archivo",
    dragDrop: "Seleccionar archivo",
    fileSelected: "Archivo seleccionado",
    fileFormat: "Formatos aceptados",
    purchaseDate: "Fecha de compra",
    purchaseDateHelp: "Se usará para todas las posiciones del portafolio",
    fxRate: "TRM (1 USD a COP)",
    fxRatePlaceholder: "Ej: 3900",
    fxRateHelpTrii:
      "Usa la TRM vigente el día de la operación. Se aplica una sola tasa por archivo; si hay tasas distintas, separa el extracto por tasa antes de importar.",
    fxRateHelpEtrading:
      "Usa la TRM vigente en la fecha de compra indicada. Se aplicará a todas las posiciones de este archivo.",
    preview: "Vista previa",
    previewFileRequired: "Selecciona un archivo para ver las operaciones antes de importar.",
    previewRequirementsCop: "Selecciona el archivo e ingresa la TRM para revisar las operaciones en COP.",
    previewRequirementsEtrading: "Selecciona el archivo, ingresa la TRM e indica la fecha de compra.",
    previewMissingFx: "Ingresa la TRM para que las operaciones en COP se puedan importar.",
    previewing: "Analizando archivo...",
    previewDescription:
      "Revisa las operaciones detectadas. Las filas con errores no se importarán.",
    validRows: "válidas",
    invalidRows: "inválidas",
    totalRows: "total",
    row: "Fila",
    status: "Estado",
    valid: "Válida",
    invalid: "Inválida",
    ticker: "Ticker",
    type: "Tipo",
    quantity: "Cantidad",
    price: "Precio",
    commission: "Comisión",
    currency: "Moneda",
    date: "Fecha",
    errors: "Errores",
    noErrors: "Sin errores",
    invalidStoredTradePair: "El tipo o la cantidad de la operación guardada no son válidos.",
    invalidStoredTradeValues: "Los valores de la operación guardada no se pueden normalizar a USD.",
    inconsistentImport: "Las filas guardadas no coinciden con la vista previa. Vuelve a abrir la importación y revisa su contenido antes de confirmar.",
    reconcileLegacyImport: "Esta importación ya tiene operaciones vinculadas. Revisa el extracto y concilia esas operaciones antes de confirmar.",
    xtbFeeIssues: {
      XTB_FEE_SYMBOL: "El cargo XTB no tiene un símbolo utilizable.",
      XTB_FEE_AMOUNT: "Revisa la columna Amount del cargo XTB: debe contener un número negativo (por ejemplo, -2.50), sin texto de moneda, que no se redondee a cero.",
      XTB_FEE_DATE: "El cargo XTB no tiene una fecha válida en Time.",
    },
    etoroIssues: {
      ETORO_ACTIVITY: "No se pudo verificar la operación de eToro.",
      ETORO_CLOSE: "No se pudo verificar la identidad, las fechas, las unidades o el precio en USD del cierre de eToro.",
    },
    confirmImport: "Confirmar importación",
    confirming: "Confirmando...",
    importSuccess: "Importación confirmada exitosamente",
    importSuccessDescription: "Las operaciones válidas han sido importadas.",
    importPartial: "Importación parcial",
    importPartialDescription: "Algunas filas no pudieron ser importadas.",
    importFailed: "Error en la importación",
    importFailedDescription: "No se pudo completar la importación.",
    cancel: "Cancelar",
    back: "Volver",
    history: "Historial de importaciones",
    historyLoading: "Cargando historial de importaciones…",
    noHistory: "No hay importaciones realizadas",
    noHistoryDescription:
      "Importa tu primer archivo para comenzar a ver el historial.",
    readOnlyTitle: "Solo lectura",
    readOnlyDescription:
      "Tu rol es de solo lectura — no puedes importar nuevas operaciones. Aquí puedes ver el historial de las importaciones previas.",
    fileName: "Archivo",
    importDate: "Fecha",
    importedCount: "Importadas",
    statusLabel: "Estado",
    committed: "Confirmada",
    previewed: "En revisión",
    failed: "Fallida",
    brokerInstructions: {
      TRII: "Sube el archivo CSV de tu historial de órdenes de Trii.",
      ETORO: "Sube el estado de cuenta XLSX de eToro (Cuenta → Estado de cuenta).",
      XTB: "Sube el archivo XLSX de Cash Operations de XTB.",
      ETRADING_BANCOLOMBIA:
        "Sube el archivo XLS con tu portafolio actual. Se generará una operación de compra por cada posición con la fecha que indiques.",
    },
  },
} as const;

export type ImportLabels = (typeof importLabels)["es"];

export function getImportLabels(): ImportLabels {
  return importLabels.es;
}
