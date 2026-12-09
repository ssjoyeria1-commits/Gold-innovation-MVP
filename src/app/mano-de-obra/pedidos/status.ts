import type { OrderStatus } from "@/domain/deliveries";

export const orderTone: Record<OrderStatus, "neutro" | "info" | "aviso" | "exito" | "error" | "oro"> = {
  PENDIENTE: "neutro",
  EN_PRODUCCION: "info",
  LISTO: "oro",
  ENTREGADO_PARCIAL: "aviso",
  ENTREGADO: "exito",
  CANCELADO: "error",
};
