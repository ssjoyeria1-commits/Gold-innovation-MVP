"use client";

import Link from "next/link";
import { btn } from "@/components/ui";
import { recordNoticeAction, unprepareAction } from "../prep-actions";
import { useWho } from "../who";

type Option = { id: string; label: string };

/** «Avisar al cliente»: abre WhatsApp con el mensaje listo y deja constancia. El envío lo hace la persona. */
export function NoticeButton({ orderId, href, users, hasPhone, clientId, primary }: { orderId: string; href: string; users: Option[]; hasPhone: boolean; clientId: string; primary: boolean }) {
  const [who] = useWho(users);
  if (!hasPhone) {
    return (
      <Link href={`/clientes/${clientId}/editar`} className={btn.secondary}>
        Agregar teléfono para avisar
      </Link>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={primary ? btn.dark : btn.secondary} onClick={() => void recordNoticeAction(orderId, who || null)}>
      Avisar al cliente
    </a>
  );
}

export function UnprepareButton({ prepId, orderId, users }: { prepId: string; orderId: string; users: Option[] }) {
  const [who] = useWho(users);
  return (
    <form action={unprepareAction.bind(null, prepId, orderId)}>
      <input type="hidden" name="userId" value={who} />
      <button
        className="min-h-9 rounded px-2 text-sm text-error underline-offset-2 hover:underline"
        onClick={(e) => {
          if (!window.confirm("¿Quitar esta separación? La pieza vuelve a quedar pendiente.")) e.preventDefault();
        }}
      >
        Quitar
      </button>
    </form>
  );
}
