import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Reportes" };

export default function Page() {
  return (
    <ComingSoon title="Reportes" phase={6}>
      Movimientos en gramos con filtros por fecha y cliente, y exportación CSV.
    </ComingSoon>
  );
}
