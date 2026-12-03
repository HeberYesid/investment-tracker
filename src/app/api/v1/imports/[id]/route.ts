import { NextRequest, NextResponse } from "next/server";
import { requireApiUserWithPortfolio } from "@/lib/api/auth";
import { badRequest, conflict, notFound, serverError } from "@/lib/api/errors";
import { CsvImportIntegrityError, readCsvImportRows } from "@/lib/csv/import-rows";
import { getImportLabels } from "@/lib/i18n/imports";
import { AssetId } from "@/lib/validations/asset-catalog";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUserWithPortfolio();
  if (auth.response) return auth.response;
  const { supabase, portfolio } = auth;

  try {
    const { id } = await params;
    const importId = AssetId.safeParse(id);
    if (!importId.success) return notFound("Importación no encontrada.");
    const snapshot = await readCsvImportRows(supabase, portfolio.portfolioId, importId.data);
    if (!snapshot) {
      return notFound("Importación no encontrada.");
    }

    return NextResponse.json({
      import: snapshot.import,
      rows: snapshot.rows.map(({ id, row_number, raw_data_json, parsed_data_json, validation_status, validation_error }) => ({
        id, row_number, raw_data_json, parsed_data_json, validation_status, validation_error,
      })),
    });
  } catch (error) {
    if (error instanceof CsvImportIntegrityError) return conflict(getImportLabels().inconsistentImport, "CSV_IMPORT_INTEGRITY");
    return serverError();
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiUserWithPortfolio(undefined, { writeAccess: true, request });
  if (auth.response) return auth.response;
  const { supabase, portfolio } = auth;

  try {
    const { id } = await params;

    const { data: importRecord, error } = await supabase
      .from("csv_imports")
      .select("id, status")
      .eq("id", id)
      .eq("portfolio_id", portfolio.portfolioId)
      .single();

    if (error || !importRecord) {
      return notFound("Importación no encontrada.");
    }

    if (importRecord.status === "COMMITTED") {
      return badRequest(
        "No se puede eliminar una importación ya confirmada. Elimine las operaciones individualmente.",
      );
    }

    const { data: deleted, error: deleteError } = await supabase.from("csv_imports")
      .delete()
      .eq("id", id)
      .eq("portfolio_id", portfolio.portfolioId)
      .neq("status", "COMMITTED")
      .select("id");
    if (deleteError) return serverError();
    if (!deleted?.length) return notFound("Importación no encontrada.");

    return new NextResponse(null, { status: 204 });
  } catch {
    return serverError();
  }
}
