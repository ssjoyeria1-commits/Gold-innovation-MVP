import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { BUSINESS_LINES, formatPhone, ID_TYPES, type BusinessLine } from "@/domain/clients";
import { clientHistory, getClient } from "@/server/clients";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge, btn, EmptyState, LinkButton, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { archiveClientAction } from "../actions";

export const metadata: Metadata = { title: "Ficha de cliente" };

const TABS = [
  { id: "resumen", label: "Resumen" },
  { id: "recepciones", label: "Recepciones", phase: 2 },
  { id: "pedidos", label: "Pedidos", phase: 3 },
  { id: "entregas", label: "Entregas", phase: 3 },
  { id: "documentos", label: "Documentos", phase: 4 },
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
  const history = tab === "historial" ? await clientHistory(id) : [];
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
              <Panel title="Cuenta en gramos">
                <EmptyState title="Sin movimientos">
                  Las recepciones de oro, el compromiso de entrega y el saldo pendiente se registran desde la Fase 2.
                </EmptyState>
              </Panel>
            )}
            {hasWholesale && (
              <Panel title="Cuenta mayorista (COP)">
                <EmptyState title="Sin ventas">Las ventas, pagos y saldo por cobrar se registran desde la Fase 5. Se llevan aparte de los gramos.</EmptyState>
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

      {tab === "recepciones" && <Panel><EmptyState title="Sin recepciones">Las recepciones de oro de este cliente aparecerán aquí desde la Fase 2.</EmptyState></Panel>}
      {tab === "pedidos" && <Panel><EmptyState title="Sin pedidos">Los pedidos específicos aparecerán aquí desde la Fase 3.</EmptyState></Panel>}
      {tab === "entregas" && <Panel><EmptyState title="Sin entregas">Las entregas con su desglose de piezas aparecerán aquí desde la Fase 3.</EmptyState></Panel>}
      {tab === "documentos" && <Panel><EmptyState title="Sin documentos">Los comprobantes de entrega aparecerán aquí desde la Fase 4.</EmptyState></Panel>}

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
