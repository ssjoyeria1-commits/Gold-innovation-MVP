import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BUSINESS_LINES, formatPhone, ID_TYPES, type BusinessLine } from "@/domain/clients";
import { clientHistory, getClient } from "@/server/clients";
import { gramAccounts, ledgerStatement } from "@/server/ledger";
import { listReceipts } from "@/server/receipts";
import { formatGrams } from "@/domain/grams";
import { RECEIPT_STATUS, type ReceiptStatus } from "@/domain/receipts";
import { GramTiles } from "@/components/gram-tiles";
import { statusTone } from "@/app/mano-de-obra/recepciones/status";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, btn, EmptyState, LinkButton, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { archiveClientAction } from "../actions";
import { listOrders, reservedByClient } from "@/server/orders";
import { listDeliveries } from "@/server/deliveries";
import { listDocuments } from "@/server/documents";
import { formatCOP, ORDER_STATUS, type OrderStatus } from "@/domain/deliveries";
import { orderTone } from "@/app/mano-de-obra/pedidos/status";
import { DELIVERY_STATUS, deliveryTone, type DeliveryStatus } from "@/app/mano-de-obra/entregas/status";
import { listSales, receivables } from "@/server/wholesale";
import { SalesTable } from "@/app/mayoristas/sales-table";
import { clientTimeline } from "@/server/reports";
import { StatTile } from "@/components/ui";

export const metadata: Metadata = { title: "Ficha de cliente" };

const TABS = [
  { id: "resumen", label: "Resumen" },
  { id: "movimientos", label: "Cuenta en gramos" },
  { id: "recepciones", label: "Recepciones" },
  { id: "pedidos", label: "Pedidos" },
  { id: "entregas", label: "Entregas" },
  { id: "documentos", label: "Documentos" },
  { id: "ventas", label: "Ventas (COP)" },
  { id: "actividad", label: "Actividad" },
  { id: "historial", label: "Historial" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function FichaClientePage({ params, searchParams }: PageProps<"/clientes/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
      <Ficha params={params} searchParams={searchParams as Promise<Record<string, string | undefined>>} />
    </Suspense>
  );
}

const ACTIONS: Record<string, string> = { CREAR: "Cliente creado", EDITAR: "Datos editados", ARCHIVAR: "Cliente archivado", RESTAURAR: "Cliente restaurado" };
const FIELD_LABELS: Record<string, string> = { name: "Nombre", idType: "Tipo de identificación", idNumber: "Identificación", phone: "Teléfono", email: "Correo", address: "Dirección", city: "Ciudad", businessLine: "Línea", notes: "Observaciones" };

async function Ficha({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const c = await getClient(id);
  if (!c) notFound();
  const tab: TabId = (TABS.find((t) => t.id === sp.tab)?.id ?? "resumen") as TabId;
  const [history, accounts, receipts, statement, orders, deliveries, reservedMap, documents] = await Promise.all([
    tab === "historial" ? clientHistory(id) : Promise.resolve([]),
    gramAccounts(id),
    tab === "recepciones" ? listReceipts({ clientId: id }) : Promise.resolve([]),
    tab === "movimientos" ? ledgerStatement(id) : Promise.resolve([]),
    tab === "pedidos" ? listOrders({ clientId: id, status: "TODOS" }) : Promise.resolve([]),
    tab === "entregas" ? listDeliveries({ clientId: id }) : Promise.resolve([]),
    reservedByClient(id),
    tab === "documentos" ? listDocuments({ clientId: id }) : Promise.resolve([]),
  ]);
  const [wholesale, sales] = await Promise.all([receivables(id), tab === "ventas" ? listSales({ clientId: id }) : Promise.resolve([])]);
  const cartera = wholesale.rows[0];
  const timeline = tab === "actividad" ? await clientTimeline(id) : [];
  const reserved = reservedMap.get(id) ?? 0;
  const account = accounts.get(id);
  const line = c.businessLine as BusinessLine;
  const archived = c.status === "ARCHIVADO";
  const hasGold = line === "MANO_DE_OBRA" || line === "AMBOS";
  const hasWholesale = line === "MAYORISTA" || line === "AMBOS";

  return (
    <>
      <PageHeader
        title={c.name}
        back={{ href: "/clientes", label: "Clientes" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span>{c.code}</span>
            <Badge tone={line === "AMBOS" ? "oro" : line === "MAYORISTA" ? "info" : "neutro"}>{BUSINESS_LINES[line]}</Badge>
            {archived && <Badge tone="aviso">Archivado el {formatDate(c.archivedAt ?? c.updatedAt)}</Badge>}
          </span>
        }
        actions={
          <>
            {c.phone && (
              <a href={`https://wa.me/${c.phone}`} target="_blank" rel="noreferrer" className={btn.secondary}>
                Abrir WhatsApp
              </a>
            )}
            <LinkButton href={`/clientes/${c.id}/editar`}>Editar</LinkButton>
          </>
        }
      />

      {sp.creado && <Notice tone="exito">Cliente creado. Ya quedó guardado.</Notice>}
      {sp.guardado && <Notice tone="exito">Cambios guardados.</Notice>}

      <nav aria-label="Secciones de la ficha" className="-mb-2 overflow-x-auto">
        <ul className="flex min-w-max gap-1 border-b border-borde">
          {TABS.map((t) => (
            <li key={t.id}>
              <Link
                href={`/clientes/${c.id}${t.id === "resumen" ? "" : `?tab=${t.id}`}`}
                aria-current={tab === t.id ? "page" : undefined}
                className={`-mb-px flex min-h-11 items-center border-b-2 px-4 text-sm ${
                  tab === t.id ? "border-oro-profundo font-semibold text-texto" : "border-transparent text-texto-2 hover:text-texto"
                }`}
              >
                {t.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {tab === "resumen" && (
        <div className="flex flex-wrap items-start gap-6">
          <Panel title="Datos del cliente" className="flex-[3_1_420px]">
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 p-5 sm:grid-cols-2">
              <Item label={ID_TYPES[c.idType as keyof typeof ID_TYPES] ?? c.idType} value={c.idNumber} mono />
              <Item label="Teléfono / WhatsApp" value={formatPhone(c.phone)} mono />
              <Item label="Correo" value={c.email} />
              <Item label="Ciudad" value={c.city} />
              <Item label="Dirección" value={c.address} wide />
              <Item label="Observaciones" value={c.notes} wide />
              <Item label="Cliente desde" value={formatDate(c.createdAt)} />
              <Item label="Última actualización" value={formatDateTime(c.updatedAt)} />
            </dl>
          </Panel>
          <div className="flex min-w-0 flex-[2_1_300px] flex-col gap-6">
            {hasGold && (
              <Panel
                title="Cuenta en gramos"
                actions={
                  !archived && (
                    <span className="flex flex-wrap gap-2">
                      <LinkButton href={`/mano-de-obra/recepciones/nueva?cliente=${c.id}`} variant="secondary" className="min-h-9">Nueva recepción</LinkButton>
                      {account && account.pending.gt(0) && <LinkButton href={`/mano-de-obra/entregas/nueva?cliente=${c.id}`} className="min-h-9">Nueva entrega</LinkButton>}
                    </span>
                  )
                }
              >
                {account ? (
                  <>
                    <GramTiles a={account} compact reserved={reserved} />
                    <p className="border-t border-borde px-5 py-3 text-[13px]">
                      <Link href={`/clientes/${c.id}?tab=movimientos`} className="text-oro-profundo hover:underline">Ver movimientos</Link>
                      {account.provisional && <span className="text-aviso-texto"> · Simulación con regla provisional</span>}
                    </p>
                  </>
                ) : (
                  <EmptyState title="Sin movimientos">Aún no hay recepciones confirmadas para este cliente.</EmptyState>
                )}
              </Panel>
            )}
            {hasWholesale && (
              <Panel
                title="Cuenta mayorista (COP)"
                actions={!archived && <LinkButton href={`/mayoristas/ventas/nueva?cliente=${c.id}`} className="min-h-9">Nueva venta</LinkButton>}
              >
                {cartera ? (
                  <>
                    <div className="grid grid-cols-1 gap-px bg-borde sm:grid-cols-3">
                      <StatTile label="Vendido" value={formatCOP(cartera.sold)} />
                      <StatTile label="Abonado" value={formatCOP(cartera.paid)} />
                      <StatTile label="Por cobrar" value={formatCOP(cartera.balance)} dark />
                    </div>
                    <p className="border-t border-borde px-5 py-3 text-[13px]">
                      <Link href={`/clientes/${c.id}?tab=ventas`} className="text-oro-profundo hover:underline">Ver ventas</Link>
                      <span className="text-texto-2"> · En pesos, aparte de los gramos</span>
                    </p>
                  </>
                ) : (
                  <EmptyState title="Sin ventas">Las ventas y abonos de este cliente se llevan en pesos, aparte de los gramos.</EmptyState>
                )}
              </Panel>
            )}
            <Panel title="Estado del cliente">
              <div className="flex flex-col gap-3 p-5 text-sm">
                {archived ? (
                  <>
                    <p className="text-texto-2">Un cliente archivado no aparece en las listas de trabajo, pero conserva sus datos e historial.</p>
                    <form action={archiveClientAction.bind(null, c.id, false)}>
                      <button className={btn.secondary}>Restaurar cliente</button>
                    </form>
                  </>
                ) : (
                  <details className="group">
                    <summary className={`${btn.ghost} cursor-pointer list-none`}>Archivar cliente…</summary>
                    <div className="mt-3 flex flex-col gap-3 rounded-md border border-borde p-4">
                      <p>Archivar lo oculta de las listas de trabajo. No borra nada y se puede restaurar.</p>
                      <form action={archiveClientAction.bind(null, c.id, true)}>
                        <button className={btn.danger}>Sí, archivar</button>
                      </form>
                    </div>
                  </details>
                )}
              </div>
            </Panel>
          </div>
        </div>
      )}

      {tab === "recepciones" && (
        <Panel title="Recepciones" actions={hasGold && !archived && <LinkButton href={`/mano-de-obra/recepciones/nueva?cliente=${c.id}`} className="min-h-9">Nueva recepción</LinkButton>}>
          {receipts.length === 0 ? (
            <EmptyState title="Sin recepciones">{hasGold ? "Las recepciones de oro de este cliente aparecerán aquí." : "Este cliente es solo mayorista."}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse">
                <thead>
                  <tr className="text-right text-[13px] text-texto-2">
                    <th className="px-5 py-3 text-left font-medium">Recepción</th>
                    <th className="px-3 py-3 font-medium">Peso bruto</th>
                    <th className="px-3 py-3 font-medium">Oro puro</th>
                    <th className="px-3 py-3 font-medium">Comprometido</th>
                    <th className="px-5 py-3 text-left font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((r) => (
                    <tr key={r.id} className="cifra border-t border-borde-suave text-right hover:bg-fondo">
                      <td className="px-5 py-3 text-left">
                        <Link href={`/mano-de-obra/recepciones/${r.id}`} className="font-medium hover:text-oro-profundo hover:underline">{r.number ?? "Borrador"}</Link>
                        <div className="text-xs text-texto-2">{formatDate(r.receivedAt)}</div>
                      </td>
                      <td className="px-3 py-3">{formatGrams(r.grossGrams.toString())}</td>
                      <td className="px-3 py-3">{formatGrams(r.pureGrams.toString())}</td>
                      <td className={`px-3 py-3 font-semibold ${r.status === "REVERTIDA" ? "text-texto-2 line-through" : ""}`}>{formatGrams(r.committedGrams.toString())}</td>
                      <td className="px-5 py-3 text-left"><Badge tone={statusTone[r.status as ReceiptStatus]}>{RECEIPT_STATUS[r.status as ReceiptStatus]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {tab === "movimientos" && (
        <Panel title="Cuenta en gramos: movimientos">
          {account && <GramTiles a={account} reserved={reserved} />}
          {statement.length === 0 ? (
            <EmptyState title="Sin movimientos">Los movimientos aparecen al confirmar recepciones, entregas o ajustes.</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse">
                <thead>
                  <tr className="text-right text-[13px] text-texto-2">
                    <th className="px-5 py-3 text-left font-medium">Fecha</th>
                    <th className="px-3 py-3 text-left font-medium">Movimiento</th>
                    <th className="px-3 py-3 font-medium">Gramos</th>
                    <th className="px-5 py-3 font-medium">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {statement.map((m) => (
                    <tr key={m.id} className="border-t border-borde-suave text-right">
                      <td className="cifra px-5 py-3 text-left">{formatDate(m.occurredAt)}</td>
                      <td className="px-3 py-3 text-left">
                        {m.type === "COMPROMISO" ? "Compromiso por recepción " : m.type === "REVERSION" ? "Reversión de recepción " : m.type === "ENTREGA" ? "Entrega " : "Ajuste "}
                        {m.receipt && <Link href={`/mano-de-obra/recepciones/${m.receipt.id}`} className="text-oro-profundo hover:underline">{m.receipt.number}</Link>}
                        {m.reason && <div className="text-xs text-texto-2">Motivo: {m.reason}</div>}
                      </td>
                      <td className={`cifra px-3 py-3 ${m.amount.isNegative() ? "text-error" : "text-exito"}`}>{m.amount.isNegative() ? "−" : "+"}{formatGrams(m.amount.abs())}</td>
                      <td className="cifra px-5 py-3 font-semibold">{formatGrams(m.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {account?.provisional && <p className="border-t border-borde px-5 py-3 text-[13px] text-aviso-texto">Simulación: compromisos calculados con la regla provisional (gramos puros × 1,38).</p>}
        </Panel>
      )}
      {tab === "pedidos" && (
        <Panel title="Pedidos" actions={hasGold && !archived && <LinkButton href={`/mano-de-obra/pedidos/nuevo?cliente=${c.id}`} className="min-h-9">Nuevo pedido</LinkButton>}>
          {orders.length === 0 ? (
            <EmptyState title="Sin pedidos">{hasGold ? "Los pedidos específicos de este cliente aparecerán aquí." : "Este cliente es solo mayorista."}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse">
                <thead>
                  <tr className="text-right text-[13px] text-texto-2">
                    <th className="px-5 py-3 text-left font-medium">Pedido</th>
                    <th className="px-3 py-3 font-medium">Avance</th>
                    <th className="px-3 py-3 font-medium">Estimado</th>
                    <th className="px-3 py-3 font-medium">Reservado</th>
                    <th className="px-5 py-3 text-left font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr key={o.id} className="cifra border-t border-borde-suave text-right hover:bg-fondo">
                      <td className="px-5 py-3 text-left">
                        <Link href={`/mano-de-obra/pedidos/${o.id}`} className="font-medium hover:text-oro-profundo hover:underline">{o.number}</Link>
                        <div className="text-xs text-texto-2">{formatDate(o.createdAt)}</div>
                      </td>
                      <td className="px-3 py-3">{o.deliveredPieces} / {o.pieces} pza</td>
                      <td className="px-3 py-3">{formatGrams(o.estimatedGrams)}</td>
                      <td className="px-3 py-3 font-semibold">{formatGrams(o.reserved)}</td>
                      <td className="px-5 py-3 text-left"><Badge tone={orderTone[o.status as OrderStatus]}>{ORDER_STATUS[o.status as OrderStatus]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
      {tab === "entregas" && (
        <Panel title="Entregas" actions={hasGold && !archived && account && account.pending.gt(0) && <LinkButton href={`/mano-de-obra/entregas/nueva?cliente=${c.id}`} className="min-h-9">Nueva entrega</LinkButton>}>
          {deliveries.length === 0 ? (
            <EmptyState title="Sin entregas">{hasGold ? "Las entregas con su desglose de piezas aparecerán aquí." : "Este cliente es solo mayorista."}</EmptyState>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-collapse">
                <thead>
                  <tr className="text-right text-[13px] text-texto-2">
                    <th className="px-5 py-3 text-left font-medium">Entrega</th>
                    <th className="px-3 py-3 font-medium">Piezas</th>
                    <th className="px-3 py-3 font-medium">Gramos</th>
                    <th className="px-3 py-3 font-medium">Mano de obra</th>
                    <th className="px-5 py-3 text-left font-medium">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id} className="cifra border-t border-borde-suave text-right hover:bg-fondo">
                      <td className="px-5 py-3 text-left">
                        <Link href={`/mano-de-obra/entregas/${d.id}`} className="font-medium hover:text-oro-profundo hover:underline">{d.number}</Link>
                        <div className="text-xs text-texto-2">{formatDate(d.deliveredAt)}</div>
                      </td>
                      <td className="px-3 py-3">{d.totalPieces}</td>
                      <td className={`px-3 py-3 font-semibold ${d.status === "REVERTIDA" ? "text-texto-2 line-through" : ""}`}>{formatGrams(d.totalGrams.toString())}</td>
                      <td className="px-3 py-3">{formatCOP(d.laborTotal.toString())}</td>
                      <td className="px-5 py-3 text-left"><Badge tone={deliveryTone[d.status as DeliveryStatus]}>{DELIVERY_STATUS[d.status as DeliveryStatus]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}
      {tab === "documentos" && (
        <Panel title="Comprobantes de entrega">
          {documents.length === 0 ? (
            <EmptyState title="Sin documentos">Cada entrega confirmada emite su comprobante y aparece aquí.</EmptyState>
          ) : (
            <ul>
              {documents.map((d) => (
                <li key={d.id} className="border-b border-borde-suave last:border-0">
                  <Link href={`/documentos/${d.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-fondo">
                    <span>
                      <span className="block font-medium">{d.number} · entrega {d.delivery.number}</span>
                      <span className="text-[13px] text-texto-2">{formatDate(d.issuedAt)} · {d.delivery.totalPieces} piezas · {formatGrams(d.delivery.totalGrams.toString())} · {formatCOP(d.delivery.laborTotal.toString())}</span>
                    </span>
                    {d.delivery.status === "REVERTIDA" ? <Badge tone="error">Entrega revertida</Badge> : <Badge tone="exito">Vigente</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      {tab === "ventas" && (
        <Panel
          title="Ventas mayoristas"
          actions={hasWholesale && !archived && <LinkButton href={`/mayoristas/ventas/nueva?cliente=${c.id}`} className="min-h-9">Nueva venta</LinkButton>}
        >
          {sales.length === 0 ? (
            <EmptyState title="Sin ventas">{hasWholesale ? "Las ventas por pieza, sus abonos y el saldo por cobrar aparecerán aquí." : "Este cliente es solo de mano de obra. Cambie su línea a «Ambas» para venderle."}</EmptyState>
          ) : (
            <SalesTable rows={sales} showClient={false} />
          )}
        </Panel>
      )}

      {tab === "actividad" && (
        <Panel title="Actividad en ambas líneas" actions={<Link href={`/reportes?cliente=${c.id}&periodo=anio`} className="text-sm text-oro-profundo hover:underline">Reporte del cliente</Link>}>
          {timeline.length === 0 ? (
            <EmptyState title="Sin actividad">Recepciones, entregas, pedidos, ventas, abonos y despachos aparecerán aquí en orden.</EmptyState>
          ) : (
            <ol>
              {timeline.map((e, i) => (
                <li key={i} className="border-b border-borde-suave last:border-0">
                  <Link href={e.href} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-fondo">
                    <span className="min-w-0">
                      <span className={`block font-medium ${e.struck ? "text-texto-2 line-through" : ""}`}>{e.title} · <span className="cifra">{e.number}</span></span>
                      <span className="text-[13px] text-texto-2">{formatDate(e.at)}{e.note ? ` · ${e.note}` : ""}</span>
                    </span>
                    <span className="cifra flex gap-3 text-right font-semibold">
                      {e.grams && !e.grams.isZero() && <span className={e.struck ? "text-texto-2 line-through" : e.grams.isNeg() ? "text-error" : "text-exito"}>{e.grams.isNeg() ? "−" : "+"}{formatGrams(e.grams.abs().toString())}</span>}
                      {e.cop && !e.cop.isZero() && <span className={e.struck ? "text-texto-2 line-through" : ""}>{e.cop.isNeg() ? "−" : "+"}{formatCOP(e.cop.abs().toString())} <span className="text-xs font-normal text-texto-2">por cobrar</span></span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      )}

      {tab === "historial" && (
        <Panel title="Historial">
          {history.length === 0 ? (
            <EmptyState title="Sin cambios registrados" />
          ) : (
            <ol className="flex flex-col">
              {history.map((h) => {
                const detail = h.detail ? (JSON.parse(h.detail) as Record<string, unknown>) : null;
                const changes = h.action === "EDITAR" && detail ? Object.keys(detail).map((k) => FIELD_LABELS[k] ?? k) : [];
                return (
                  <li key={h.id} className="flex flex-wrap justify-between gap-2 border-b border-borde-suave px-5 py-3 last:border-0">
                    <div>
                      <p className="font-medium">{ACTIONS[h.action] ?? h.action}</p>
                      {changes.length > 0 && <p className="text-sm text-texto-2">Campos: {changes.join(", ")}</p>}
                    </div>
                    <span className="cifra text-sm text-texto-2">{formatDateTime(h.createdAt)}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>
      )}
    </>
  );
}

function Item({ label, value, mono, wide }: { label: string; value?: string | null; mono?: boolean; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[13px] text-texto-2">{label}</dt>
      <dd className={`mt-0.5 ${mono ? "cifra" : ""}`}>{value || <span className="text-texto-2">—</span>}</dd>
    </div>
  );
}
