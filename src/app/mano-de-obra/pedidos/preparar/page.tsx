import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { prepQueue } from "@/server/prep";
import { userOptions } from "@/server/options";
import { PageHeader, Panel, Skeleton } from "@/components/ui";
import { PrepBoard } from "./prep-board";

export const metadata: Metadata = { title: "Por preparar" };

export default function PorPrepararPage({ searchParams }: PageProps<"/mano-de-obra/pedidos/preparar">) {
  return (
    <>
      <PageHeader
        title="Por preparar"
        back={{ href: "/mano-de-obra/pedidos", label: "Pedidos" }}
        subtitle="Cuando llega mercancía del taller: busque la pieza, vea a quién se le debe y sepárela con su peso."
      />
      <Suspense fallback={<Panel><Skeleton rows={8} /></Panel>}>
        <Tablero searchParams={searchParams as Promise<{ q?: string }>} />
      </Suspense>
    </>
  );
}

async function Tablero({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await connection();
  const [sp, queue, users] = await Promise.all([searchParams, prepQueue(), userOptions()]);
  // Una clave por pieza y por carga de la página: un doble toque en «Confirmar» separa una sola vez.
  const keys = Object.fromEntries(queue.rows.map((r) => [r.orderItemId, crypto.randomUUID()]));
  return <PrepBoard rows={queue.rows} orders={queue.orders} users={users} keys={keys} initialQuery={sp.q ?? ""} />;
}
