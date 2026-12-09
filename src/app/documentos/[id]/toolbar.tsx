"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { btn } from "@/components/ui";
import { recordEventAction } from "../actions";

const noop = () => () => {};
/** ¿El navegador puede compartir archivos (Web Share API con archivos)? Solo en el cliente. */
function useCanShareFiles() {
  return useSyncExternalStore(
    noop,
    () => {
      try {
        return typeof navigator.canShare === "function" && navigator.canShare({ files: [new File([""], "x.pdf", { type: "application/pdf" })] });
      } catch {
        return false;
      }
    },
    () => false,
  );
}

export function DocumentToolbar({ id, number, paper, waHref, hasPhone, shareText }: { id: string; number: string; paper: "A4" | "CARTA"; waHref: string; hasPhone: boolean; shareText: string }) {
  const canShare = useCanShareFiles();
  const [status, setStatus] = useState<string | null>(null);
  const pdfHref = `/documentos/${id}/pdf?papel=${paper}`;

  async function share() {
    setStatus("Preparando el PDF…");
    try {
      const res = await fetch(`/documentos/${id}/pdf?papel=${paper}&registro=no`);
      if (!res.ok) throw new Error(String(res.status));
      const file = new File([await res.blob()], `${number}.pdf`, { type: "application/pdf" });
      await navigator.share({ files: [file], title: number, text: shareText });
      await recordEventAction(id, "COMPARTIR", { papel: paper });
      setStatus("Se abrió el menú para compartir. Revise en WhatsApp que el mensaje se haya enviado.");
    } catch (e) {
      setStatus(e instanceof DOMException && e.name === "AbortError" ? null : "No se pudo compartir el archivo. Descargue el PDF y adjúntelo en WhatsApp.");
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-borde bg-superficie p-4 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-texto-2">Papel:</span>
        {(["A4", "CARTA"] as const).map((p) => (
          <Link key={p} href={`/documentos/${id}?papel=${p}`} aria-current={paper === p ? "true" : undefined} className={`inline-flex min-h-10 items-center rounded-full border px-4 text-sm ${paper === p ? "border-oro-profundo bg-aviso-fondo font-medium" : "border-borde text-texto-2"}`}>
            {p === "A4" ? "A4" : "Carta"}
          </Link>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btn.primary}
          onClick={async () => {
            await recordEventAction(id, "IMPRIMIR", { papel: paper });
            window.print();
          }}
        >
          Imprimir
        </button>
        <a href={pdfHref} className={btn.secondary} download={`${number}.pdf`}>
          Descargar PDF
        </a>
        <a href={waHref} target="_blank" rel="noopener noreferrer" className={btn.dark} onClick={() => void recordEventAction(id, "WHATSAPP")}>
          Enviar por WhatsApp
        </a>
        {canShare && (
          <button type="button" className={btn.secondary} onClick={share}>
            Compartir PDF
          </button>
        )}
      </div>
      <p className="text-[13px] text-texto-2">
        {hasPhone ? "WhatsApp se abre con el mensaje listo para el cliente." : "El cliente no tiene teléfono registrado: WhatsApp le pedirá elegir el contacto."} El enlace de WhatsApp no adjunta archivos: descargue el PDF y adjúntelo en el chat{canShare ? ", o use «Compartir PDF» para enviarlo directamente" : ""}.
      </p>
      {status && <p role="status" className="text-[13px] text-info">{status}</p>}
    </div>
  );
}
