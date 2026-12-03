import { NextRequest, NextResponse } from "next/server";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { requireApiUserWithPortfolio } from "@/lib/api/auth";
import { badRequest, conflict, forbidden, serverError, validationError } from "@/lib/api/errors";
import { CsvImportIntegrityError, CsvImportStateError, readCsvImportRows } from "@/lib/csv/import-rows";
import { prepareCsvConfirmation } from "@/lib/csv/prepare-confirmation";
import { errors as errorMessages } from "@/lib/i18n/errors";
import { getImportLabels } from "@/lib/i18n/imports";
import { AssetDecision, AssetId } from "@/lib/validations/asset-catalog";

const CommitBody = z.object({
  import_id: z.uuid().transform((id) => id.toLowerCase()),
  asset_references: z.record(AssetId, AssetDecision).optional(),
});

const CommitResult = z.object({
  import_id: z.uuid(),
  status: z.enum(["COMMITTED", "FAILED"]),
  imported: z.int().nonnegative(),
  errors: z.string().array(),
});

const committedConflict = () => conflict("Esta importación ya fue confirmada.", "CSV_IMPORT_COMMITTED");
const failedImport = () => badRequest("Esta importación falló y no puede ser confirmada.");
const inconsistentImport = () => conflict(getImportLabels().inconsistentImport, "CSV_IMPORT_INTEGRITY");
const reconciliationConflict = () => conflict(getImportLabels().reconcileLegacyImport, "CSV_IMPORT_RECONCILIATION");

export async function POST(request: NextRequest) {
  const auth = await requireApiUserWithPortfolio(undefined, { writeAccess: true, request });
  if (auth.response) return auth.response;
  const { supabase, portfolio } = auth;

  try {
    const parsed = CommitBody.safeParse(await request.json());
    if (!parsed.success) return validationError(parsed.error.issues);

    const { import_id } = parsed.data;
    const snapshot = await readCsvImportRows(supabase, portfolio.portfolioId, import_id, true);
    if (!snapshot) return badRequest("Importación no encontrada.");
    if (snapshot.import.status === "COMMITTED") return committedConflict();
    if (snapshot.import.status === "FAILED") return failedImport();

    const validRows = snapshot.rows.filter((row) => row.validation_status === "VALID");

    const decisions = new Map(Object.entries(parsed.data.asset_references ?? {}));
    const rowIds = new Set(validRows.map(({ id }) => id));
    if (Array.from(decisions.keys()).some((id) => !rowIds.has(id))) {
      return badRequest(errorMessages.assetReferenceRowsMismatch);
    }

    const { candidates, batches } = prepareCsvConfirmation(validRows, decisions);
    const { data, error } = await supabase.rpc("confirm_csv_import", {
      p_portfolio_id: portfolio.portfolioId,
      p_import_id: import_id,
      p_candidates: { revision: snapshot.revision, rows: candidates },
      p_asset_batches: batches,
    });
    if (error) {
      switch (error.code) {
        case "42501": return forbidden();
        case "CI001": return inconsistentImport();
        case "CI002": return reconciliationConflict();
        case "CI003": return committedConflict();
        case "CI004": return failedImport();
        case "CI005": return badRequest("No hay filas válidas para confirmar en esta importación.");
        case "P0002": return badRequest("Importación no encontrada.");
        default: return serverError();
      }
    }

    const result = CommitResult.safeParse(data);
    if (!result.success || result.data.import_id !== import_id || result.data.imported > validRows.length
        || (result.data.status === "COMMITTED") !== (result.data.imported > 0)) return serverError();

    revalidatePath("/");
    revalidatePath("/avanzado");
    revalidateTag("market-prices", "max");
    return NextResponse.json(result.data);
  } catch (error) {
    if (error instanceof CsvImportIntegrityError) return inconsistentImport();
    if (error instanceof CsvImportStateError) {
      if (error.code === "CI002") return reconciliationConflict();
      if (error.code === "CI003") return committedConflict();
      return failedImport();
    }
    return serverError();
  }
}
