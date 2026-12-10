import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { formatCOP } from "@/domain/wholesale";
import { formatGrams } from "@/domain/grams";
import { listProducts } from "@/server/wholesale";
import { Badge, EmptyState, FilterPills, Notice, PageHeader, Panel, Skeleton } from "@/components/ui";
import { createProductAction } from "../actions";
import { ProductForm } from "./product-form";

export const metadata: Metadata = { title: "Catálogo mayorista" };

export default function CatalogoPage({ searchParams }: PageProps<"/mayoristas/catalogo">) {
  return (
    <>
      <PageHeader title="Catálogo" subtitle="Productos para venta mayorista, con precio por pieza en pesos." back={{ href: "/mayoristas", label: "Mayoristas" }} />
      <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
        <Lista searchParams={searchParams as Promise<{ ver?: string; guardado?: string }>} />
      </Suspense>
    </>
  );
}

async function Lista({ searchParams }: { searchParams: Promise<{ ver?: string; guardado?: string }> }) {
  await connection();
  const sp = await searchParams;
  const all = sp.ver === "todos";
  const products = await listProducts({ includeInactive: true });
  const rows = all ? products : products.filter((p) => p.active);
  const categories = [...new Set(products.map((p) => p.category))].sort();
  return (
    <>
      {sp.guardado && <Notice tone="exito">Producto guardado. Las ventas ya registradas conservan su precio.</Notice>}
      <Panel>
        <FilterPills
          label="Filtrar productos"
          items={[{ id: "activos", label: `Activos (${products.filter((p) => p.active).length})` }, { id: "todos", label: "Todos" }]}
          current={all ? "todos" : "activos"}
          hrefFor={(id) => (id === "todos" ? "/mayoristas/catalogo?ver=todos" : "/mayoristas/catalogo")}
        />
        {rows.length === 0 ? (
          <EmptyState title="Catálogo vacío">Agregue el primer producto con el formulario de abajo.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse">
              <thead>
                <tr className="text-right text-[13px] text-texto-2">
                  <th className="px-5 py-3 text-left font-medium">Referencia</th>
                  <th className="px-3 py-3 text-left font-medium">Producto</th>
                  <th className="px-3 py-3 text-left font-medium">Categoría</th>
                  <th className="px-3 py-3 font-medium">Ley</th>
                  <th className="px-3 py-3 font-medium">Peso ref.</th>
                  <th className="px-5 py-3 font-medium">Precio por pieza</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className={`border-t border-borde-suave text-right hover:bg-fondo ${p.active ? "" : "opacity-60"}`}>
                    <td className="cifra px-5 py-3 text-left">
                      <Link href={`/mayoristas/catalogo/${p.id}`} className="font-medium hover:text-oro-profundo hover:underline">{p.reference}</Link>
                    </td>
                    <td className="px-3 py-3 text-left">
                      {p.name} {!p.active && <Badge>Inactivo</Badge>}
                    </td>
                    <td className="px-3 py-3 text-left">{p.category}</td>
                    <td className="cifra px-3 py-3">{p.fineness ?? "—"}</td>
                    <td className="cifra px-3 py-3">{p.weightGrams ? formatGrams(p.weightGrams.toString()) : "—"}</td>
                    <td className="cifra px-5 py-3 font-semibold">{formatCOP(p.price.toString())}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Agregar producto">
        <div className="p-5 sm:p-6">
          <ProductForm action={createProductAction} submitLabel="Agregar al catálogo" categories={categories} />
        </div>
      </Panel>
    </>
  );
}
