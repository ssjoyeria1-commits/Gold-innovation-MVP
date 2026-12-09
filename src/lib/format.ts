/** Formatos de la interfaz: fechas DD/MM/AAAA en hora de Colombia, números es-CO. */
const dateFmt = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const timeFmt = new Intl.DateTimeFormat("es-CO", {
  timeZone: "America/Bogota",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatDate(d: Date | string): string {
  const parts = dateFmt.formatToParts(new Date(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}/${get("month")}/${get("year")}`;
}

export function formatDateTime(d: Date | string): string {
  return `${formatDate(d)} ${timeFmt.format(new Date(d))}`;
}

export function formatInt(n: number): string {
  return new Intl.NumberFormat("es-CO").format(n);
}
