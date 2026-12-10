export type NavItem = { href: string; label: string; phase?: number };
export type NavGroup = { label?: string; items: NavItem[] };

export const NAV: NavGroup[] = [
  { items: [{ href: "/", label: "Inicio" }, { href: "/clientes", label: "Clientes" }] },
  {
    label: "Mano de obra",
    items: [
      { href: "/mano-de-obra/recepciones", label: "Recepciones" },
      { href: "/mano-de-obra/pedidos", label: "Pedidos" },
      { href: "/mano-de-obra/pedidos/preparar", label: "Por preparar" },
      { href: "/mano-de-obra/entregas", label: "Entregas" },
      { href: "/mano-de-obra/saldos", label: "Saldos en gramos" },
    ],
  },
  {
    label: "Mayoristas",
    items: [
      { href: "/mayoristas", label: "Cartera" },
      { href: "/mayoristas/ventas", label: "Ventas" },
      { href: "/mayoristas/catalogo", label: "Catálogo" },
    ],
  },
  {
    items: [
      { href: "/documentos", label: "Documentos" },
      { href: "/reportes", label: "Reportes" },
      { href: "/configuracion", label: "Configuración" },
    ],
  },
];
