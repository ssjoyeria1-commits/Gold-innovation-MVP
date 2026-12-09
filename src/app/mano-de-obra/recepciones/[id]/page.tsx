import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { formatGrams } from "@/domain/grams";
import { FINENESS_UNITS, RECEIPT_STATUS, type ReceiptStatus } from "@/domain/receipts";
import { getReceipt } from "@/server/receipts";
import { userOptions } from "@/server/options";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, btn, LinkButton, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { confirmDraftAction, discardDraftAction, reverseReceiptAction } from "../actions";
import { ReverseForm } from "./reverse-form";
import { statusTone } from "../status";

export const metadata: Metadata = { title: "Recepción" };



export default function RecepcionPage({ params, searchParams }: PageProps<"/mano-de-obra/recepciones/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Detalle params={params} searchParams={searchParams as Promise<Record<string, string | undefined>>} />
    </Suspense>
  );
}

const pct = (v: { toNumber(): number }) => new Intl.NumberFormat("es-CO", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 3 }).format(v.toNumber());
const num = (v: { toString(): string }) => v.toString().replace(".", ",");

async function Detalle({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const r = await getReceipt(id);
  if (!r) notFound();
  const users = await userOptions();
  const status = r.status as ReceiptStatus;
  const draft = status === "BORRADOR";

  return (
    <>
      <PageHeader
        title={draft ? "Borrador de recepción" : `Recepción ${r.number}`}
        back={{ href: "/mano-de-obra/recepciones", label: "Recepciones" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={`/clientes/${r.clientId}`} className="font-medium text-oro-profundo hover:underline">{r.client.name}</Link>
            <span>· {formatDate(r.receivedAt)}</span>
            <Badge tone={statusTone[status]}>{RECEIPT_STATUS[status]}</Badge>
          </span>
        }
        actions={
          draft ? (
            <>
              <LinkButton href={`/mano-de-obra/recepciones/${id}/editar`} variant="secondary">Editar</LinkButton>
              <form action={confirmDraftAction.bind(null, id)}>
                <input type="hidden" name="userId" value={r.responsibleId ?? ""} />
                <button className={btn.primary}>Confirmar recepción</button>
              </form>
            </>
          ) : (
            <LinkButton href={`/mano-de-obra/recepciones/nueva?cliente=${r.clientId}`} variant="secondary">Otra recepción para este cliente</LinkButton>
          )
        }
      />

      {sp.confirmada && <Notice tone="exito">Recepción confirmada. El compromiso quedó registrado en la cuenta del cliente.</Notice>}
      {sp.borrador && <Notice tone="aviso">Borrador guardado. No afecta el saldo hasta que se confirme.</Notice>}
      {sp.revertida && <Notice tone="exito">Recepción revertida. Se agregó el movimiento de reversión.</Notice>}
      {draft && <Notice tone="aviso" title="Borrador.">No afecta saldos. Los cálculos se rehacen con la regla vigente al confirmar.</Notice>}
      {status === "REVERTIDA" && (
        <Notice tone="error" title={`Revertida el ${formatDate(r.reversedAt!)}.`}>Motivo: {r.reversalReason}</Notice>
      )}
      {!draft && r.ruleProvisional && (
        <Notice tone="aviso" title="Simulación: regla provisional.">Calculada con gramos puros × {num(r.factor!)} (regla versión {r.ruleVersion}), pendiente de confirmar por Gold Innovation.</Notice>
      )}

      <section aria-label="Totales" className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-borde bg-borde sm:grid-cols-3">
        <Tile label="Peso bruto recibido" value={formatGrams(r.grossGrams.toString())} />
        <Tile label="Oro puro equivalente" value={formatGrams(r.pureGrams.toString())} />
        <Tile label="Joyería comprometida" value={formatGrams(r.committedGrams.toString())} dark struck={status === "REVERTIDA"} />
      </section>

      <Panel title={`Partidas (${r.items.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse">
            <thead>
              <tr className="text-right text-[13px] text-texto-2">
                <th className="px-5 py-3 text-left font-medium">#</th>
                <th className="px-3 py-3 text-left font-medium">Descripción</th>
                <th className="px-3 py-3 font-medium">Peso bruto</th>
                <th className="px-3 py-3 font-medium">Ley registrada</th>
                <th className="px-3 py-3 font-medium">Pureza</th>
                <th className="px-3 py-3 font-medium">Oro puro</th>
                <th className="px-5 py-3 font-medium">Comprometido</th>
              </tr>
            </thead>
            <tbody>
              {r.items.map((i) => (
                <tr key={i.id} className="cifra border-t border-borde-suave text-right">
                  <td className="px-5 py-3 text-left">{i.line}</td>
                  <td className="px-3 py-3 text-left whitespace-normal">{i.description ?? <span className="text-texto-2">—</span>}</td>
                  <td className="px-3 py-3">{formatGrams(i.grossGrams.toString())}</td>
                  <td className="px-3 py-3">{num(i.fineness)} {FINENESS_UNITS[i.finenessUnit as keyof typeof FINENESS_UNITS].toLowerCase()}</td>
                  <td className="px-3 py-3">{pct(i.purity)}</td>
                  <td className="px-3 py-3">{formatGrams(i.pureGrams.toString())}</td>
                  <td className="px-5 py-3 font-semibold">{formatGrams(i.committedGrams.toString())}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="flex flex-wrap items-start gap-6">
        <Panel title="Movimientos en la cuenta" className="flex-[3_1_420px]">
          {r.ledger.length === 0 ? (
            <p className="px-5 py-4 text-sm text-texto-2">Sin movimientos: los borradores no afectan el saldo.</p>
          ) : (
            <ul>
              {r.ledger.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-borde-suave px-5 py-3 last:border-0">
                  <span>
                    <span className="block font-medium">{m.type === "COMPROMISO" ? "Compromiso de entrega" : "Reversión"}</span>
                    <span className="text-[13px] text-texto-2">{formatDateTime(m.createdAt)}{m.user ? ` · ${m.user.name}` : ""}{m.reason ? ` · ${m.reason}` : ""}</span>
                  </span>
                  <span className={`cifra font-semibold ${Number(m.amount) < 0 ? "text-error" : "text-exito"}`}>
                    {Number(m.amount) > 0 ? "+" : "−"}{formatGrams(m.amount.toString().replace("-", ""))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Datos" className="flex-[2_1_300px]">
          <dl className="grid grid-cols-1 gap-4 p-5 text-sm">
            <Row label="Responsable" value={r.responsible?.name} />
            <Row label="Fecha de recepción" value={formatDate(r.receivedAt)} />
            {r.confirmedAt && <Row label="Confirmada" value={formatDateTime(r.confirmedAt)} />}
            {!draft && <Row label="Regla aplicada" value={`Gramos puros × ${num(r.factor!)} · versión ${r.ruleVersion}`} />}
            <Row label="Observaciones" value={r.notes} />
          </dl>
          <div className="border-t border-borde p-5">
            {draft && (
              <details>
                <summary className={`${btn.ghost} cursor-pointer list-none`}>Descartar borrador…</summary>
                <form action={discardDraftAction.bind(null, id)} className="mt-3 flex flex-col gap-3 rounded-md border border-borde p-4 text-sm">
                  <p>El borrador se elimina. No había generado movimientos.</p>
                  <div><button className={btn.danger}>Sí, descartar</button></div>
                </form>
              </details>
            )}
            {status === "CONFIRMADA" && (
              <ReverseForm action={reverseReceiptAction.bind(null, id)} users={users} amount={formatGrams(r.committedGrams.toString())} />
            )}
            {status === "REVERTIDA" && <p className="text-sm text-texto-2">Recepción cerrada. Sus movimientos se conservan como historial.</p>}
          </div>
        </Panel>
      </div>
    </>
  );
}

function Tile({ label, value, dark, struck }: { label: string; value: string; dark?: boolean; struck?: boolean }) {
  return (
    <div className={`px-5 py-4 ${dark ? "bg-marca" : "bg-superficie"}`}>
      <span className={`block text-[13px] ${dark ? "text-oro" : "text-texto-2"}`}>{label}</span>
      <span className={`cifra mt-1 block text-2xl font-semibold ${dark ? "text-oro-claro" : ""} ${struck ? "line-through opacity-70" : ""}`}>{value}</span>
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-[13px] text-texto-2">{label}</dt>
      <dd className="mt-0.5">{value || <span className="text-texto-2">—</span>}</dd>
    </div>
  );
}
