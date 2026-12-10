import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getProduct, listProducts } from "@/server/wholesale";
import { Badge, btn, PageHeader, Panel, Skeleton } from "@/components/ui";
import { toggleProductAction, updateProductAction } from "../../actions";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Producto" };

export default function ProductoPage({ params }: PageProps<"/mayoristas/catalogo/[id]">) {
  return (
    <Suspense fallback={<Panel><Skeleton rows={6} /></Panel>}>
      <Detalle params={params} />
    </Suspense>
  );
}

async function Detalle({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const [p, all] = await Promise.all([getProduct(id), listProducts({ includeInactive: true })]);
  if (!p) notFound();
  const sales = all.find((x) => x.id === id)?._count.saleItems ?? 0;
  return (
    <>
      <PageHeader
        title={p.name}
        back={{ href: "/mayoristas/catalogo", label: "Catálogo" }}
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="cifra">{p.code} · {p.reference}</span>
            {p.active ? <Badge tone="exito">Activo</Badge> : <Badge>Inactivo</Badge>}
            <span>· en {sales} {sales === 1 ? "línea de venta" : "líneas de venta"}</span>
          </span>
        }
      />
      <Panel title="Editar producto">
        <div className="p-5 sm:p-6">
          <p className="mb-4 text-sm text-texto-2">Cambiar el precio solo afecta ventas nuevas. Cada venta guarda el precio acordado en su momento.</p>
          <ProductForm
            action={updateProductAction.bind(null, id)}
            submitLabel="Guardar cambios"
            categories={[...new Set(all.map((x) => x.category))]}
            initial={{
              reference: p.reference,
              name: p.name,
              category: p.category,
              fineness: p.fineness ?? "",
              weightGrams: p.weightGrams ? p.weightGrams.toString().replace(".", ",") : "",
              price: p.price.toString(),
              notes: p.notes ?? "",
            }}
          />
        </div>
      </Panel>
      <Panel title={p.active ? "Retirar del catálogo" : "Volver a activar"}>
        <form action={toggleProductAction.bind(null, id, !p.active)} className="flex flex-wrap items-center gap-3 p-5">
          <p className="flex-1 text-sm text-texto-2">
            {p.active ? "Un producto inactivo no aparece al registrar ventas nuevas. Las ventas anteriores no cambian." : "El producto volverá a aparecer al registrar ventas."}
          </p>
          <button className={p.active ? btn.danger : btn.secondary}>{p.active ? "Desactivar producto" : "Activar producto"}</button>
        </form>
      </Panel>
    </>
  );
}
