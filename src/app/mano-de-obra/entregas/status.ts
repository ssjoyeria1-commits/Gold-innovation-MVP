export const DELIVERY_STATUS = { CONFIRMADA: "Confirmada", REVERTIDA: "Revertida" } as const;
export type DeliveryStatus = keyof typeof DELIVERY_STATUS;
export const deliveryTone = { CONFIRMADA: "exito", REVERTIDA: "error" } as const;
