import type { DispatchStatus, PaymentStatus } from "@/domain/wholesale";

type Tone = "neutro" | "info" | "aviso" | "exito" | "error" | "oro";
export const paymentTone: Record<PaymentStatus, Tone> = { PENDIENTE: "neutro", ABONADA: "aviso", PAGADA: "exito", ANULADA: "error" };
export const dispatchTone: Record<DispatchStatus, Tone> = { PENDIENTE: "neutro", PARCIAL: "info", DESPACHADA: "exito", ANULADA: "error" };
