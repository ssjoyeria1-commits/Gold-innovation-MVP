import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Saldos en gramos" };

export default function Page() {
  return (
    <ComingSoon title="Saldos en gramos" phase={2}>
      Cuenta corriente en gramos por cliente: recibido, comprometido, entregado, reservado y pendiente.
    </ComingSoon>
  );
}
