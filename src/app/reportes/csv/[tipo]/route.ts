import { periodFrom } from "@/domain/reports";
import { todayBogota } from "@/domain/receipts";
import { db } from "@/lib/db";
import { CSV_EXPORTS } from "../exports";

// Exportación CSV con los mismos filtros de la pantalla de Reportes.
export async function GET(request: Request, ctx: RouteContext<"/reportes/csv/[tipo]">) {
  const { tipo } = await ctx.params;
  const exp = CSV_EXPORTS[tipo];
  if (!exp) return new Response("Reporte no encontrado", { status: 404 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const period = periodFrom(sp, todayBogota());
  const clientId = sp.cliente && (await db.client.findUnique({ where: { id: sp.cliente }, select: { id: true } })) ? sp.cliente : undefined;
  const csv = await exp.build(period, clientId);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${tipo}_${period.from}_${period.to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
