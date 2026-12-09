import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Recepciones" };

export default function Page() {
  return (
    <ComingSoon title="Recepciones" phase={2}>
      Registro de oro recibido por partidas, con conversión de ley, gramos puros y compromiso de entrega.
    </ComingSoon>
  );
}
