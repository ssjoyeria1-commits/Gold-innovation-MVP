import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Pedidos" };

export default function Page() {
  return (
    <ComingSoon title="Pedidos" phase={3}>
      Pedidos específicos por cliente con seguimiento por pieza, peso estimado y peso real.
    </ComingSoon>
  );
}
