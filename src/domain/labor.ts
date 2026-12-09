/**
 * Categorías y tarifas reales de mano de obra (imagen de Gold Innovation, 09/12/2026).
 * "Oro puro, 80 gramos a 150 gramos": la tabla solo aplica si la entrega suma ese rango (D-15).
 */
export const LABOR_RANGE = { minGrams: "80", maxGrams: "150" } as const;

export const DEFAULT_LABOR_TABLE = [
  { name: "Anillo", description: null, ratePerGram: "45000" },
  { name: "Candongas", description: null, ratePerGram: "45000" },
  { name: "Joyas con engaste", description: "Dijes, herrajes, topo figura", ratePerGram: "44000" },
  { name: "Topos", description: "Gucci, liso, diamantado", ratePerGram: "40000" },
  { name: "Balines", description: null, ratePerGram: "32000" },
  { name: "Gucci y rústica", description: null, ratePerGram: "32000" },
  { name: "Nacional especial", description: null, ratePerGram: "45000" },
  { name: "Nacional Gucci, rústica (NT)", description: null, ratePerGram: "44000" },
] as const;
