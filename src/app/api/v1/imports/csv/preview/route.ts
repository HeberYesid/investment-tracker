import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { requireApiUserWithPortfolio } from "@/lib/api/auth";
import { getCsvParser } from "@/lib/csv/registry";
import { validateParsedRows } from "@/lib/csv/validation";
import type { BrokerCode } from "@/lib/reference/brokers";
import { CsvImportHeader } from "@/lib/csv/import-rows";
import { badRequest, forbidden, serverError } from "@/lib/api/errors";
import { errors } from "@/lib/i18n/errors";

const validBrokers: BrokerCode[] = [
  "ETORO",
  "XTB",
  "TRII",
  "ETRADING_BANCOLOMBIA",
];

const uuidRegex =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  const auth = await requireApiUserWithPortfolio(undefined, { writeAccess: true, request });
  if (auth.response) return auth.response;
  const { supabase, portfolio } = auth;

  try {
    const formData = await request.formData();

    const file = formData.get("file");
    const brokerCodeRaw = formData.get("broker_code");
    const portfolioIdRaw = formData.get("portfolio_id");
    const fxRateRaw = formData.get("fx_rate_to_usd");
    const purchaseDateRaw = formData.get("purchase_date");

    if (!(file instanceof File)) {
      return badRequest("Debes adjuntar un archivo.");
    }

    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      return badRequest("El archivo excede el tamaño máximo de 10 MB.");
    }

    if (typeof brokerCodeRaw !== "string") {
      return badRequest("broker_code es requerido.");
    }
    if (
      typeof portfolioIdRaw === "string" &&
      portfolioIdRaw.length > 0 &&
      portfolioIdRaw !== portfolio.portfolioId
    ) {
      return badRequest("portfolio_id no coincide con tu portafolio.");
    }
    if (
      typeof portfolioIdRaw === "string" &&
      portfolioIdRaw.length > 0 &&
      !uuidRegex.test(portfolioIdRaw)
    ) {
      return badRequest("portfolio_id no es un UUID válido.");
    }

    const brokerCode = brokerCodeRaw as BrokerCode;
    if (!validBrokers.includes(brokerCode)) {
      return badRequest("Bróker no soportado.");
    }

    const arrayBuffer = await file.arrayBuffer();

    const parser = getCsvParser(brokerCode);
    let parsedTrades;
    try {
      parsedTrades = parser.parse(file.name, arrayBuffer, {
        purchaseDate:
          typeof purchaseDateRaw === "string" ? purchaseDateRaw : undefined,
      });
    } catch (err) {
      return badRequest(
        `Error al parsear el archivo: ${err instanceof Error ? err.message : errors.unknown}`,
      );
    }

    if (parsedTrades.length === 0) {
      return badRequest(
        "El archivo no contiene operaciones válidas para este bróker.",
      );
    }

    if (typeof fxRateRaw === "string" && fxRateRaw.length > 0) {
      const fxRate = Number.parseFloat(fxRateRaw);
      if (!Number.isNaN(fxRate) && fxRate > 0) {
        const fxRateToUsd = 1 / fxRate;
        for (const trade of parsedTrades) {
          if (!("issue" in trade) && trade.currency_original === "COP") {
            trade.fx_rate_to_usd = fxRateToUsd;
          }
        }
      }
    }

    for (const trade of parsedTrades) {
      if (!("issue" in trade) && trade.currency_original === "USD" && trade.fx_rate_to_usd === 0) {
        trade.fx_rate_to_usd = 1;
      }
    }

    const validations = validateParsedRows(parsedTrades, brokerCode);
    const validCount = validations.filter((v) => v.valid).length;
    const invalidCount = validations.filter((v) => !v.valid).length;

    const { data: broker, error: brokerError } = await supabase
      .from("brokers")
      .select("id")
      .eq("code", brokerCode)
      .single();

    if (brokerError || !broker) {
      return badRequest("Bróker no encontrado.");
    }

    const rowInserts = validations.map((v) => ({
      id: randomUUID(),
      row_number: v.rowNumber,
      raw_data_json: v.raw,
      parsed_data_json: v.parsed,
      validation_status: v.valid ? "VALID" : "INVALID",
      validation_error: v.error,
    }));

    const { data, error } = await supabase.rpc("save_csv_import_preview", {
      p_portfolio_id: portfolio.portfolioId,
      p_broker_id: broker.id,
      p_file_name: file.name,
      p_rows: rowInserts,
    });
    if (error?.code === "42501") return forbidden();
    const saved = CsvImportHeader.safeParse(data);
    if (error || !saved.success || saved.data.status !== "PREVIEWED"
        || saved.data.portfolio_id !== portfolio.portfolioId || saved.data.broker_id !== broker.id
        || saved.data.total_rows !== rowInserts.length || saved.data.valid_rows !== validCount
        || saved.data.invalid_rows !== invalidCount) {
      return serverError();
    }

    return NextResponse.json(
      {
        import: saved.data,
        rows: validations.map((v, index) => ({
          id: rowInserts[index].id,
          row_number: v.rowNumber,
          valid: v.valid,
          error: v.error,
          parsed: v.parsed,
        })),
        summary: {
          total: parsedTrades.length,
          valid: validCount,
          invalid: invalidCount,
        },
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof Error && err.message.includes("formdata")) {
      return badRequest("Error al leer el formulario.");
    }
    return serverError();
  }
}
