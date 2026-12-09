import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Mayoristas" };

export default function Page() {
  return (
    <ComingSoon title="Mayoristas" phase={5}>
      Catálogo, pedidos, ventas, pagos parciales y saldo por cobrar en COP, separados de los gramos.
    </ComingSoon>
  );
}
