import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = { title: "Documentos" };

export default function Page() {
  return (
    <ComingSoon title="Documentos" phase={4}>
      Comprobantes de entrega no fiscales con consecutivo, vista previa, PDF, impresión y enlace de WhatsApp.
    </ComingSoon>
  );
}
