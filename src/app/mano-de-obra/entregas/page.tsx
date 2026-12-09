import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Entregas" };

export default function Page() {
  return (
    <ComingSoon title="Entregas" phase={3}>
      Entregas con desglose de piezas y peso por pieza, que descuentan el saldo en una sola transacción.
    </ComingSoon>
  );
}
