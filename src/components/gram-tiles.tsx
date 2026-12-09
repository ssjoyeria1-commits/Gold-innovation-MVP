import Decimal from "decimal.js";
import { formatGrams } from "@/domain/grams";
import type { GramAccount } from "@/server/ledger";

/** Indicadores de una cuenta en gramos. Bruto y puro son oro recibido; comprometido, entregado y pendiente son joyería. */
export function GramTiles({ a, compact, reserved }: { a: GramAccount; compact?: boolean; reserved?: Decimal.Value }) {
  const res = reserved != null ? new Decimal(reserved) : null;
  const available = res ? a.pending.sub(res) : null;
  const tiles = [
    { label: "Peso bruto recibido", value: a.grossReceived },
    { label: "Oro puro recibido", value: a.pureReceived },
    { label: "Joyería comprometida", value: a.committed },
    { label: "Entregado", value: a.delivered },
    { label: "Saldo pendiente", value: a.pending, dark: true },
  ];
  return (
    <div className={`grid gap-px bg-borde ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"}`}>
      {tiles.map((t) => (
        <div key={t.label} className={`px-5 py-4 ${t.dark ? "col-span-2 bg-marca sm:col-span-1" : "bg-superficie"} ${compact && t.dark ? "sm:col-span-2" : ""}`}>
          <span className={`block text-[13px] ${t.dark ? "text-oro" : "text-texto-2"}`}>{t.label}</span>
          <span className={`cifra mt-1 block text-2xl font-semibold ${t.dark ? "text-oro-claro" : ""}`}>{formatGrams(t.value)}</span>
          {t.dark && res && available && (
            <span className="cifra mt-1 block text-xs text-oro/90">
              Reservado {formatGrams(res)} · Disponible {formatGrams(available)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
