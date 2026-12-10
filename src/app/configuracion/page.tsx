import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/db";
import { currentSetting } from "@/server/settings";
import { formatDate } from "@/lib/format";
import { Badge, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { laborTable } from "@/server/labor";
import { createCategoryAction, toggleCategoryAction, updateRateAction } from "./actions";
import { NewCategoryForm, TariffRowView } from "./tariffs";

export const metadata: Metadata = { title: "Configuración" };

export default function ConfiguracionPage() {
  return (
    <>
      <PageHeader title="Configuración" subtitle="Valores vigentes. Cada cambio crea una versión nueva y no altera movimientos anteriores." />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Valores />
      </Suspense>
    </>
  );
}

type Empresa = { nombre: string; razonSocial: string; nit: string; direccion: string; telefono: string; desde: number };
type Regla = { factor: string; base: string; provisional: boolean; descripcion: string };
type Formato = { decimalesGuardados: number; decimalesMinimos: number; decimalesMaximos: number };

async function Valores() {
  await connection();
  const [empresa, regla, formato, users, tariffs] = await Promise.all([
    currentSetting<Empresa>("empresa"),
    currentSetting<Regla>("regla_compromiso"),
    currentSetting<Formato>("formato_gramos"),
    db.user.findMany({ orderBy: { createdAt: "asc" } }),
    laborTable({ includeInactive: true }),
  ]);
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-6">
        <Panel title="Regla de compromiso de entrega" actions={regla && <Badge tone="neutro">Versión {regla.version}</Badge>}>
          <div className="flex flex-col gap-4 p-5">
            {regla?.data.provisional && (
              <Notice tone="aviso" title="Regla provisional.">Pendiente de confirmar por Gold Innovation. Las operaciones se muestran como simulación.</Notice>
            )}
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Row label="Fórmula" value={regla?.data.descripcion} wide />
              <Row label="Factor" value={regla ? regla.data.factor.replace(".", ",") : undefined} />
              <Row label="Se aplica sobre" value={regla?.data.base === "GRAMOS_PUROS" ? "Gramos de oro puro" : regla?.data.base} />
            </dl>
          </div>
        </Panel>
        <Panel title="Tarifas de mano de obra" actions={<Badge tone="neutro">COP por gramo</Badge>}>
          <p className="border-b border-borde px-5 py-3 text-[13px] text-texto-2">
            Tabla de Gold Innovation para oro puro. Aplica cuando la recepción de donde sale el oro tuvo entre el mínimo y el máximo de gramos de oro puro (las entregas gastan las recepciones en orden de llegada); fuera de ese rango se pide la tarifa a mano.
          </p>
          <ul>
            {tariffs.filter((c) => c.current).map((c) => (
              <TariffRowView
                key={c.id}
                row={{
                  id: c.id,
                  name: c.name,
                  description: c.description,
                  active: c.active,
                  ratePerGram: c.current!.ratePerGram.toString(),
                  minGrams: c.current!.minGrams.toString(),
                  maxGrams: c.current!.maxGrams.toString(),
                  version: c.current!.version,
                  history: c.rates.map((r) => ({ version: r.version, ratePerGram: r.ratePerGram.toString(), createdAt: formatDate(r.createdAt) })),
                }}
                action={updateRateAction.bind(null, c.id)}
                toggle={toggleCategoryAction.bind(null, c.id, !c.active)}
              />
            ))}
          </ul>
          <div className="border-t border-borde p-5">
            <NewCategoryForm action={createCategoryAction} />
          </div>
        </Panel>
        <Panel title="Formato de cantidades">
          <dl className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-3">
            <Row label="Decimales guardados" value={formato?.data.decimalesGuardados.toString()} />
            <Row label="Decimales mostrados" value={formato ? `${formato.data.decimalesMinimos} a ${formato.data.decimalesMaximos}` : undefined} />
            <Row label="Ejemplos" value="75,0 g · 38,5 g · 99,36 g" />
          </dl>
        </Panel>
      </div>
      <div className="flex min-w-0 flex-[2_1_300px] flex-col gap-6">
        <Panel title="Datos de la empresa">
          <dl className="grid grid-cols-1 gap-4 p-5">
            <Row label="Nombre comercial" value={empresa?.data.nombre} />
            <Row label="Razón social" value={empresa?.data.razonSocial} />
            <Row label="NIT" value={empresa?.data.nit} />
            <Row label="Dirección" value={empresa?.data.direccion} />
            <Row label="Teléfono" value={empresa?.data.telefono} />
          </dl>
        </Panel>
        <Panel title="Usuarios">
          <ul>
            {users.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 border-b border-borde-suave px-5 py-3 last:border-0">
                <span className="min-w-0">
                  <span className="block font-medium">{u.name}</span>
                  <span className="text-[13px] text-texto-2">{u.email} · desde {formatDate(u.createdAt)}</span>
                </span>
                <Badge tone={u.role === "ADMIN" ? "oro" : "neutro"}>{u.role === "ADMIN" ? "Administrador" : "Operador"}</Badge>
              </li>
            ))}
          </ul>
          <p className="border-t border-borde px-5 py-3 text-[13px] text-texto-2">El inicio de sesión se activa antes de publicar la demo en Internet.</p>
        </Panel>
      </div>
    </div>
  );
}

function Row({ label, value, wide }: { label: string; value?: string; wide?: boolean }) {
  const pending = !value || value === "Pendiente de confirmar";
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <dt className="text-[13px] text-texto-2">{label}</dt>
      <dd className={`mt-0.5 ${pending ? "text-aviso-texto" : ""}`}>{value ?? "Sin definir"}</dd>
    </div>
  );
}
