export type NavItem = { href: string; label: string; phase?: number };
export type NavGroup = { label?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { items: [{ href: "/", label: "Inicio" }, { href: "/clientes", label: "Clientes" }] },
  {
    label: "Mano de obra",
    items: [
      { href: "/mano-de-obra/recepciones", label: "Recepciones", phase: 2 },
      { href: "/mano-de-obra/saldos", label: "Saldos en gramos", phase: 2 },
      { href: "/mano-de-obra/pedidos", label: "Pedidos", phase: 3 },
      { href: "/mano-de-obra/entregas", label: "Entregas", phase: 3 },
    ],
  },
  { label: "Mayoristas", items: [{ href: "/mayoristas", label: "Catálogo y ventas", phase: 5 }] },
  {
    items: [
      { href: "/documentos", label: "Documentos", phase: 4 },
      { href: "/reportes", label: "Reportes", phase: 6 },
      { href: "/configuracion", label: "Configuración" },
    ],
  },
];
