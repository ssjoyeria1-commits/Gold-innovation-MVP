import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { BUSINESS_LINES, formatPhone, type BusinessLine } from "@/domain/clients";
import { listClients } from "@/server/clients";
import { Badge, btn, EmptyState, inputClass, LinkButton, PageHeader, Panel, Skeleton } from "@/components/ui";

export const metadata: Metadata = { title: "Clientes" };

type SP = { q?: string; estado?: string; linea?: string };

export default function ClientesPage({ searchParams }: PageProps<"/clientes">) {
  return (
    <>
      <PageHeader
        title="Clientes"
        subtitle="Clientes de mano de obra y mayoristas. Un cliente puede estar en ambas líneas."
        actions={<LinkButton href="/clientes/nuevo">Nuevo cliente</LinkButton>}
      />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <ClientTable searchParams={searchParams as Promise<SP>} />
      </Suspense>
    </>
  );
}

const lineTone: Record<BusinessLine, "oro" | "info" | "neutro"> = { AMBOS: "oro", MAYORISTA: "info", MANO_DE_OBRA: "neutro" };

async function ClientTable({ searchParams }: { searchParams: Promise<SP> }) {
  await connection();
  const sp = await searchParams;
  const q = sp.q ?? "";
  const estado = sp.estado === "ARCHIVADO" || sp.estado === "TODOS" ? sp.estado : "ACTIVO";
  const linea = sp.linea === "MANO_DE_OBRA" || sp.linea === "MAYORISTA" ? sp.linea : "";
  const clients = await listClients({ q, status: estado, line: linea });
  const filtered = Boolean(q || linea || estado !== "ACTIVO");

  return (
    <Panel>
      <form role="search" className="flex flex-wrap items-end gap-3 border-b border-borde p-5" action="/clientes">
        <div className="flex min-w-[220px] flex-[3] flex-col gap-1.5">
          <label htmlFor="q" className="text-sm font-medium">Buscar</label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder="Nombre, identificación o teléfono" className={inputClass} />
        </div>
        <div className="flex min-w-[160px] flex-1 flex-col gap-1.5">
          <label htmlFor="linea" className="text-sm font-medium">Línea</label>
          <select id="linea" name="linea" defaultValue={linea} className={inputClass}>
            <option value="">Todas</option>
            <option value="MANO_DE_OBRA">Mano de obra</option>
            <option value="MAYORISTA">Mayorista</option>
          </select>
        </div>
        <div className="flex min-w-[140px] flex-1 flex-col gap-1.5">
          <label htmlFor="estado" className="text-sm font-medium">Estado</label>
          <select id="estado" name="estado" defaultValue={estado} className={inputClass}>
            <option value="ACTIVO">Activos</option>
            <option value="ARCHIVADO">Archivados</option>
            <option value="TODOS">Todos</option>
          </select>
        </div>
        <div className="flex gap-2">
          <button type="submit" className={btn.secondary}>Buscar</button>
          {filtered && <Link href="/clientes" className={btn.ghost}>Limpiar</Link>}
        </div>
      </form>

      {clients.length === 0 ? (
        filtered ? (
          <EmptyState title="Sin resultados">No hay clientes que coincidan con la búsqueda.</EmptyState>
        ) : (
          <EmptyState title="Aún no hay clientes" action={<LinkButton href="/clientes/nuevo">Crear el primer cliente</LinkButton>}>
            Los clientes registrados aparecerán aquí.
          </EmptyState>
        )
      ) : (
        <>
          <p className="px-5 pt-4 text-sm text-texto-2" aria-live="polite">
            {clients.length} {clients.length === 1 ? "cliente" : "clientes"}
          </p>
          <ul className="md:hidden">
            {clients.map((c) => (
              <li key={c.id} className="border-t border-borde-suave">
                <Link href={`/clientes/${c.id}`} className="flex flex-col gap-1 px-5 py-3 hover:bg-fondo">
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-medium">{c.name}</span>
                    <Badge tone={lineTone[c.businessLine as BusinessLine] ?? "neutro"}>{BUSINESS_LINES[c.businessLine as BusinessLine] ?? c.businessLine}</Badge>
                  </span>
                  <span className="text-[13px] text-texto-2">
                    {c.code} · {c.idType} {c.idNumber}
                    {c.status === "ARCHIVADO" && " · Archivado"}
                  </span>
                  {(c.phone || c.city) && (
                    <span className="text-[13px] text-texto-2">{[formatPhone(c.phone), c.city].filter(Boolean).join(" · ")}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[720px] border-collapse text-left">
              <thead>
                <tr className="text-[13px] text-texto-2">
                  <th className="px-5 py-3 font-medium">Cliente</th>
                  <th className="px-3 py-3 font-medium">Identificación</th>
                  <th className="px-3 py-3 font-medium">Teléfono</th>
                  <th className="px-3 py-3 font-medium">Ciudad</th>
                  <th className="px-5 py-3 font-medium">Línea</th>
                </tr>
              </thead>
              <tbody>
                {clients.map((c) => (
                  <tr key={c.id} className="border-t border-borde-suave hover:bg-fondo">
                    <td className="px-5 py-3">
                      <Link href={`/clientes/${c.id}`} className="font-medium text-texto hover:text-oro-profundo hover:underline">
                        {c.name}
                      </Link>
                      <div className="text-xs text-texto-2">
                        {c.code}
                        {c.status === "ARCHIVADO" && <> · <span className="text-aviso-texto">Archivado</span></>}
                      </div>
                    </td>
                    <td className="cifra px-3 py-3">{c.idType} {c.idNumber}</td>
                    <td className="cifra px-3 py-3">{formatPhone(c.phone) || <span className="text-texto-2">—</span>}</td>
                    <td className="px-3 py-3">{c.city ?? <span className="text-texto-2">—</span>}</td>
                    <td className="px-5 py-3">
                      <Badge tone={lineTone[c.businessLine as BusinessLine] ?? "neutro"}>{BUSINESS_LINES[c.businessLine as BusinessLine] ?? c.businessLine}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}
