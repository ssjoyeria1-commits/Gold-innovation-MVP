import Link from "next/link";
import { PERIOD_PRESETS, type Period } from "@/domain/reports";
import { btn, inputClass } from "./ui";

/** Filtro de período (atajos y fechas) y, opcionalmente, de cliente. Funciona con enlaces y un formulario GET. */
export function PeriodFilter({
  basePath,
  period,
  preset,
  clients,
  clientId,
}: {
  basePath: string;
  period: Period;
  preset: string;
  clients?: { id: string; label: string }[];
  clientId?: string;
}) {
  const q = (extra: Record<string, string>) => {
    const p = new URLSearchParams({ ...(clientId ? { cliente: clientId } : {}), ...extra });
    return `${basePath}?${p.toString()}`;
  };
  return (
    <div className="flex flex-col gap-3 border-b border-borde p-4">
      <nav aria-label="Período" className="flex flex-wrap gap-2">
        {Object.entries(PERIOD_PRESETS).map(([k, label]) => (
          <Link
            key={k}
            href={q({ periodo: k })}
            aria-current={preset === k ? "page" : undefined}
            className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${preset === k ? "border-oro-profundo bg-aviso-fondo font-medium text-texto" : "border-borde text-texto-2 hover:text-texto"}`}
          >
            {label}
          </Link>
        ))}
      </nav>
      <form action={basePath} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm">
          Desde
          <input type="date" name="desde" defaultValue={period.from} className={`${inputClass} w-44`} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Hasta (fecha de corte)
          <input type="date" name="hasta" defaultValue={period.to} className={`${inputClass} w-44`} />
        </label>
        {clients && (
          <label className="flex min-w-60 flex-1 flex-col gap-1 text-sm">
            Cliente
            <select name="cliente" defaultValue={clientId ?? ""} className={inputClass}>
              <option value="">Todos los clientes</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </label>
        )}
        <button className={btn.secondary}>Aplicar</button>
      </form>
    </div>
  );
}
