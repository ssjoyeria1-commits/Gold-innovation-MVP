import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { formatGrams } from "@/domain/grams";
import { gramAccounts, sumAccounts, type GramAccount } from "@/server/ledger";
import { GramTiles } from "@/components/gram-tiles";
import { reservedByClient } from "@/server/orders";
import { Badge, EmptyState, LinkButton, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import Decimal from "decimal.js";

export const metadata: Metadata = { title: "Saldos en gramos" };

export default function SaldosPage() {
  return (
    <>
      <PageHeader
        title="Saldos en gramos"
        subtitle="Cuenta corriente de mano de obra por cliente, acumulada a la fecha."
        actions={<LinkButton href="/mano-de-obra/recepciones/nueva">Nueva recepción</LinkButton>}
      />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Saldos />
      </Suspense>
    </>
  );
}

async function Saldos() {
  await connection();
  const [clients, accounts, reservedMap] = await Promise.all([
    db.client.findMany({ where: { businessLine: { in: ["MANO_DE_OBRA", "AMBOS"] } }, orderBy: { name: "asc" }, select: { id: true, name: true, code: true, status: true } }),
    gramAccounts(),
    reservedByClient(),
  ]);
  const reservedTotal = [...reservedMap.values()].reduce((x, y) => x.add(y), new Decimal(0));
  const zero = new Decimal(0);
  const empty = (id: string): GramAccount => ({ clientId: id, grossReceived: zero, pureReceived: zero, committed: zero, delivered: zero, adjustments: zero, pending: zero, receipts: 0, provisional: false });
  const rows = clients
    .map((c) => ({ c, a: accounts.get(c.id) ?? empty(c.id) }))
    .filter(({ c, a }) => c.status === "ACTIVO" || !a.pending.isZero() || a.receipts > 0)
    .sort((x, y) => y.a.pending.comparedTo(x.a.pending) || x.c.name.localeCompare(y.c.name));
  const total = sumAccounts(accounts.values());
  // Conciliación: el total mostrado debe ser igual a la suma directa del libro.
  const allLedger = await db.gramLedger.findMany({ select: { amount: true } });
  const ledgerTotal = allLedger.reduce((s, r) => s.add(r.amount.toString()), new Decimal(0));
  const reconciled = ledgerTotal.eq(total.pending);

  return (
    <>
      {total.provisional && (
        <Notice tone="aviso" title="Simulación: regla provisional.">Los compromisos usan gramos puros × 1,38, pendiente de confirmar por Gold Innovation.</Notice>
      )}
      <Panel title="Total a la fecha" actions={<Badge tone={reconciled ? "exito" : "error"}>{reconciled ? "Conciliado con el libro" : "Diferencia con el libro"}</Badge>}>
        <GramTiles a={total} reserved={reservedTotal} />
      </Panel>
      <Panel title="Por cliente">
        {rows.length === 0 ? (
          <EmptyState title="Sin clientes de mano de obra" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse">
              <thead>
                <tr className="text-right text-[13px] text-texto-2">
                  <th className="px-5 py-3 text-left font-medium">Cliente</th>
                  <th className="px-3 py-3 font-medium">Recepciones</th>
                  <th className="px-3 py-3 font-medium">Peso bruto</th>
                  <th className="px-3 py-3 font-medium">Oro puro</th>
                  <th className="px-3 py-3 font-medium">Comprometido</th>
                  <th className="px-3 py-3 font-medium">Entregado</th>
                  <th className="px-3 py-3 font-medium">Saldo pendiente</th>
                  <th className="px-3 py-3 font-medium">Reservado</th>
                  <th className="px-5 py-3 font-medium">Disponible</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ c, a }) => (
                  <tr key={c.id} className="cifra border-t border-borde-suave text-right hover:bg-fondo">
                    <td className="px-5 py-3 text-left whitespace-normal">
                      <Link href={`/clientes/${c.id}?tab=movimientos`} className="font-medium hover:text-oro-profundo hover:underline">{c.name}</Link>
                      <div className="text-xs text-texto-2">{c.code}{c.status === "ARCHIVADO" ? " · Archivado" : ""}</div>
                    </td>
                    <td className="px-3 py-3">{a.receipts}</td>
                    <td className="px-3 py-3">{formatGrams(a.grossReceived)}</td>
                    <td className="px-3 py-3">{formatGrams(a.pureReceived)}</td>
                    <td className="px-3 py-3">{formatGrams(a.committed)}</td>
                    <td className="px-3 py-3">{formatGrams(a.delivered)}</td>
                    <td className="px-3 py-3 font-semibold">{formatGrams(a.pending)}</td>
                    <td className="px-3 py-3">{formatGrams(reservedMap.get(c.id) ?? 0)}</td>
                    <td className="px-5 py-3">{formatGrams(a.pending.sub(reservedMap.get(c.id) ?? 0))}</td>
                  </tr>
                ))}
                <tr className="cifra border-t border-borde bg-fondo text-right font-semibold">
                  <td className="px-5 py-3 text-left">Total</td>
                  <td className="px-3 py-3">{total.receipts}</td>
                  <td className="px-3 py-3">{formatGrams(total.grossReceived)}</td>
                  <td className="px-3 py-3">{formatGrams(total.pureReceived)}</td>
                  <td className="px-3 py-3">{formatGrams(total.committed)}</td>
                  <td className="px-3 py-3">{formatGrams(total.delivered)}</td>
                  <td className="px-3 py-3 text-oro-profundo">{formatGrams(total.pending)}</td>
                  <td className="px-3 py-3">{formatGrams(reservedTotal)}</td>
                  <td className="px-5 py-3">{formatGrams(total.pending.sub(reservedTotal))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-borde px-5 py-3 text-[13px] text-texto-2">
          Peso bruto y oro puro son oro recibido. Comprometido, entregado y saldo son gramos de joyería: saldo = comprometido − entregado ± ajustes. Reservado = peso estimado de lo que falta por entregar en pedidos abiertos; disponible = saldo − reservado. Reservar no descuenta el saldo.
        </p>
      </Panel>
    </>
  );
}
