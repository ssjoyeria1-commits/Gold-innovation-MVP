# Progreso

Fase actual: **Fase 2 terminada, esperando aprobación para la Fase 3.**

## Fase 0: descubrimiento y diseño (aprobada el 09/12/2026)

- Documento de Fase 0 y propuesta visual entregados y aprobados.

## Fase 1: base de aplicación y clientes (terminada el 09/12/2026)

Implementado:
- Proyecto Next.js 16 + TypeScript + Tailwind 4, Prisma 7 con SQLite (adaptador better-sqlite3).
- Tokens de marca (D-01) y navegación lateral con las 7 secciones; menú desplegable en móvil.
- Esquema inicial: `Client`, `User`, `Setting` (versionado) y `AuditLog`, con migración y datos semilla ficticios (6 clientes, 2 usuarios, configuración).
- Módulo de dominio `src/domain/grams.ts`: conversión de ley, gramos puros, compromiso provisional y formato de gramos (D-05). Aún no se usa en pantalla: entra en la Fase 2.
- Clientes: lista con búsqueda por nombre, código, identificación o teléfono; filtros por línea y estado; crear, editar, archivar y restaurar; ficha con pestañas (resumen, recepciones, pedidos, entregas, documentos, historial de cambios); enlace de WhatsApp.
- Inicio: indicadores de clientes calculados desde la base de datos; los indicadores en gramos muestran "Sin datos" hasta la Fase 2 (sin cifras inventadas).
- Configuración: regla de compromiso (marcada provisional), formato de cantidades, datos de la empresa (pendientes) y usuarios.
- Secciones futuras con estado vacío que indica su fase (sin pantallas rotas).

Pruebas ejecutadas (09/12/2026):
- `npm test`: 34 pruebas unitarias pasan (conversión de ley, casos 100 g a 750, 18k, partidas 50+20 g, rechazos, formato de gramos, validación de clientes, teléfonos, fechas).
- `npm run test:e2e`: 5 recorridos pasan en Chrome (todas las secciones abren; crear, recargar y comprobar persistencia, editar, buscar, archivar, restaurar; identificación duplicada rechazada; inicio sin cifras inventadas; sin desbordamiento horizontal en escritorio, tablet y móvil).
- `npm run typecheck`, `npx eslint .` y `npm run build`: sin errores.

Criterio de salida de la Fase 1: cumplido (crear y editar cliente, recargar y comprobar persistencia, navegar sin pantallas rotas).

Repositorio: https://github.com/ssjoyeria1-commits/gold-innovation-mvp (privado).

Pendiente de casos de la sección 8 (se cubren en fases 2 a 5): pedido sin entrega, entregas 40 + 25 g, bloqueo de sobreentrega, reversión, reintento, reimpresión, cliente de ambas líneas con saldos separados.

## Fase 2: recepción de oro y saldos (terminada el 09/12/2026)

Implementado:
- Esquema: `GoldReceipt`, `GoldReceiptItem` (dato original y normalizado por partida) y `GramLedger` (libro de movimientos firmado; fuente única del saldo).
- Servicio `src/server/receipts.ts`: borrador, confirmación transaccional e idempotente, descarte de borradores y reversión autorizada con motivo. `src/server/ledger.ts`: cuentas por cliente, consolidado, extracto con saldo acumulado y conciliación.
- Nueva recepción multipartida con vista previa en vivo (mismas funciones que el servidor), leyes frecuentes, paso de revisión antes de confirmar y aviso de regla provisional.
- Lista de recepciones con filtro por estado; detalle con partidas, regla aplicada, movimientos y acciones (editar/confirmar/descartar borrador, revertir confirmada).
- Saldos en gramos: total a la fecha con indicador de conciliación con el libro y tabla por cliente.
- Ficha del cliente: cuenta en gramos, pestaña de movimientos (extracto) y pestaña de recepciones. Inicio: indicadores en gramos conectados y recepciones recientes.
- Datos semilla: 3 recepciones de ejemplo (Joyería Aurora queda libre para el guion en vivo).

Pruebas ejecutadas (09/12/2026):
- `npm test`: 54 pruebas pasan, incluidas 13 de integración contra SQLite: 100 g a 750 → 103,5 g; 18k igual; 50 g a 1000 + 20 g a 750 → 65 g puros y 89,7 g; ley inválida o peso negativo sin movimiento; borrador sin movimiento; acumulación; reintento y confirmaciones simultáneas con un solo movimiento; reversión con motivo; bloqueo de reversión con saldo negativo; aritmética exacta.
- `npm run test:e2e`: 11 recorridos pasan en Chrome, incluido el guion (Aurora, 100 g a ley 750 → 103,5 g, persiste al recargar), borrador → confirmación, rechazo de ley inválida, reversión y conciliación.
- `npm run typecheck`, `npx eslint .`, `npm run build`: sin errores.

Criterio de salida de la Fase 2: cumplido.

## Fase 3 propuesta: pedidos y entregas

Pedidos personalizados con seguimiento por pieza; entregas con desglose de piezas por categoría, peso por pieza y valor de mano de obra por gramo según categoría (D-04, D-11); reservas visibles; bloqueo de sobreentrega y de doble confirmación; ejemplo 103,5 g − 40 g − 25 g = 38,5 g.
