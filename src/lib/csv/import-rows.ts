import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

export const CsvImportHeader = z.object({
  id: z.uuid(),
  portfolio_id: z.string(),
  broker_id: z.uuid(),
  file_name: z.string(),
  status: z.enum(["PREVIEWED", "COMMITTED", "FAILED"]),
  total_rows: z.int().nonnegative(),
  valid_rows: z.int().nonnegative(),
  invalid_rows: z.int().nonnegative(),
  created_at: z.string(),
});

const ImportSnapshot = z.object({
  import: CsvImportHeader.extend({ brokers: z.object({ name: z.string(), code: z.string() }) }),
  rows: z.array(z.object({
    id: z.uuid(),
    import_id: z.uuid(),
    row_number: z.int().positive(),
    raw_data_json: z.json(),
    parsed_data_json: z.json(),
    validation_status: z.enum(["VALID", "INVALID"]),
    validation_error: z.string().nullable(),
  })),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
});

export class CsvImportIntegrityError extends Error {}
export class CsvImportStateError extends Error {
  constructor(readonly code: "CI002" | "CI003" | "CI004") { super(code); }
}

export async function readCsvImportRows(supabase: SupabaseClient, portfolioId: string, importId: string, forConfirmation = false) {
  const { data, error } = await supabase.rpc("read_csv_import_rows", {
    p_portfolio_id: portfolioId,
    p_import_id: importId,
    ...(forConfirmation && { p_for_confirmation: true }),
  });
  if (error?.code === "CI001") throw new CsvImportIntegrityError();
  if (error?.code === "CI002" || error?.code === "CI003" || error?.code === "CI004") throw new CsvImportStateError(error.code);
  if (error) throw new Error("No se pudo leer la importación.");
  if (data === null) return null;

  const snapshot = ImportSnapshot.safeParse(data);
  if (!snapshot.success) throw new CsvImportIntegrityError();
  const { rows, import: header } = snapshot.data;
  const ids = new Set<string>();
  let valid = 0;
  for (const [index, row] of rows.entries()) {
    if (row.import_id !== importId || row.row_number !== index + 1 || ids.has(row.id)) {
      throw new CsvImportIntegrityError();
    }
    ids.add(row.id);
    if (row.validation_status === "VALID") valid++;
  }
  if (header.id !== importId || header.portfolio_id !== portfolioId || header.total_rows !== rows.length
      || header.valid_rows !== valid || header.invalid_rows !== rows.length - valid) {
    throw new CsvImportIntegrityError();
  }
  return snapshot.data;
}
