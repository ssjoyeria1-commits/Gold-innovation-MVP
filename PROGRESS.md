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

## Fase 3: pedidos, entregas y tarifas de mano de obra (terminada el 09/12/2026)

Implementado:
- Esquema: `LaborCategory`, `LaborRate` (versionada, con rango en gramos), `Order`, `OrderItem`, `Delivery`, `DeliveryItem`. Semilla con las 8 categorías y tarifas reales (80 a 150 g, versión 1), un pedido de ejemplo (Orfebrería Santa Fe) y una entrega de ejemplo dentro del rango (Taller Esmeralda, 85 g, $3.305.000).
- Reglas puras `src/domain/deliveries.ts` (las usan la vista previa y el servidor): total = suma de líneas, peso por pieza o total, tarifa de tabla o manual según el rango (D-16), sobreentrega bloqueada, límites por pieza de pedido, estado del pedido.
- Servicios: `src/server/labor.ts` (tarifas vigentes, versión nueva por cambio, categorías), `src/server/orders.ts` (crear, etapa, cancelar, reservas, piezas pendientes), `src/server/deliveries.ts` (confirmación transaccional e idempotente, reversión con motivo).
- Pantallas: Pedidos (lista con filtros, nuevo, detalle con etapa, avance por pieza y cancelación); Entregas (nueva en dos pasos con vista previa en vivo de saldo antes/después, mano de obra por línea y total, aviso de rango y paso de revisión; lista; detalle con piezas, tarifas usadas, movimientos y reversión); Configuración con la tabla de tarifas editable; ficha del cliente con pestañas de pedidos y entregas; reservado y disponible en Saldos, Inicio y ficha; accesos rápidos activos.

Pruebas ejecutadas (09/12/2026):
- `npm test`: 75 pruebas pasan, incluidas 10 de integración nuevas: 103,5 − 40 − 25 = 38,5 g con libro conciliado; 39 g bloqueado sin cambios; doble confirmación simultánea con una sola entrega; tabla en rango (3.800.000) con versión guardada; tarifa manual fuera de rango; versión 2 de tarifa sin alterar entregas anteriores; reversión de 25 g → 63,5 g (idempotente); reserva de pedido; entrega parcial/total y reversión que reabre el pedido; cancelación solo sin entregas.
- `npm run test:e2e`: 18 recorridos pasan en Chrome, 7 nuevos (guion 40 + 25 g, doble clic, bloqueo de 39 g, reversión, pedido reservado y entregado, capturas en escritorio y móvil).
- `npm run typecheck`, `npx eslint .`, `npm run build`: sin errores.

Criterio de salida de la Fase 3: cumplido.

## Fase 4: comprobantes de entrega (terminada el 09/12/2026)

Implementado:
- Modelo `DeliveryDocument` con consecutivo CE-000001, copia inmutable del contenido y huella sha256 (D-19). Se emite al confirmar cada entrega; las entregas anteriores se emiten desde la semilla o con el botón "Emitir comprobante".
- Vista previa con la marca (logo, datos de la empresa pendientes de confirmar, cliente, piezas, pedidos asociados con lo que falta, saldo anterior y restante, mano de obra por línea y total, notas de regla provisional y de documento no fiscal, firmas).
- Impresión con hoja A4 o carta (la interfaz se oculta al imprimir); PDF descargable generado en el servidor; WhatsApp con enlace wa.me y texto prellenado; "Compartir PDF" con Web Share donde el navegador lo permite (D-20).
- Historial del documento (emitido, impreso, PDF, WhatsApp, compartido). Sección Documentos, pestaña Documentos en la ficha del cliente y acceso desde cada entrega.

Pruebas ejecutadas (09/12/2026):
- `npm test`: 83 pruebas pasan, 8 nuevas: consecutivo, huella que detecta cambios, teléfono y enlace de WhatsApp, emisión automática e idempotente, reimpresión sin cambios aunque cambien cliente y tarifas (saldo intacto), pedidos asociados con piezas faltantes, PDF válido.
- `npm run test:e2e`: 21 recorridos pasan, 3 nuevos (entrega → comprobante; imprimir, descargar PDF y WhatsApp sin cambiar el saldo ni el consecutivo; ficha y vista móvil sin desbordes).
- `npm run typecheck`, `npx eslint .`, `npm run build`: sin errores.

Criterio de salida de la Fase 4: cumplido.

## Fase 5: mayoristas (terminada el 10/12/2026)

Implementado:
- Esquema: `Product`, `WholesaleSale`, `WholesaleSaleItem`, `WholesalePayment`, `WholesaleDispatch`, `WholesaleDispatchItem` (migración `mayoristas`). Consecutivos PR-, VM-, AB-, DM-.
- Reglas puras `src/domain/wholesale.ts`: total por pieza, saldo = total − abonos vigentes, estados de pago y de despacho, abono sin superar el saldo, despacho sin superar lo pendiente.
- Servicios `src/server/wholesale.ts`: catálogo (crear, editar, activar), venta idempotente, abonos idempotentes y su anulación, despachos parciales y su reversión, anulación de venta, cartera por cliente. Ninguno toca `GramLedger` (D-21).
- Pantallas: Mayoristas › Cartera (vendido, abonado, por cobrar, cartera por cliente, últimos abonos); Ventas (filtros por cobrar, pagadas, anuladas); Nueva venta con total en vivo; detalle con abonos y despachos; Catálogo con alta y edición. Ficha del cliente con cuenta mayorista y pestaña Ventas (COP); Inicio con la cartera en sección aparte.
- Semilla: 6 productos con precios ficticios y una venta a Distribuidora Brillo del Caribe ($9.550.000, abono de $3.000.000, saldo $6.550.000, despacho parcial).

Pruebas ejecutadas (10/12/2026):
- `npm test`: 98 pruebas pasan, 15 nuevas: total sin IVA, validaciones, saldo con abonos anulados, abono mayor al saldo bloqueado, venta con abono parcial sin cambiar el saldo en gramos (103,5 g y libro conciliado), abono idempotente en doble clic simultáneo, anulación de abono, solo clientes mayoristas, despacho parcial y reversión, catálogo que no altera ventas, anulación de venta.
- `npm run test:e2e`: 26 recorridos pasan, 5 nuevos (catálogo; venta 4.400.000 con abono 1.500.000 → saldo 2.900.000 y 103,5 g intactos; despacho parcial; anulación de abono; cartera y vista móvil).
- `npm run typecheck`, `npx eslint .`, `npm run build`: sin errores.

Criterio de salida de la Fase 5: cumplido.

## Fase 6: panel y reportes (terminada el 10/12/2026)

Implementado:
- Reglas puras `src/domain/reports.ts`: períodos (hoy, 7 días, este mes, mes anterior, este año o fechas), flujos y saldos en gramos desde el libro, cartera en pesos a cualquier fecha, CSV.
- `src/server/reports.ts`: reporte por período y cliente con saldos al inicio y al corte, tabla por cliente y 7 comprobaciones de conciliación; historial unificado del cliente.
- Pantallas: Reportes (filtros por período y cliente, flujos, saldos, por cliente, conciliación, exportación CSV); Inicio con "Movimiento del período" y selector; pestaña Actividad en la ficha del cliente (ambas líneas en orden).
- CSV: saldos por cliente, movimientos en gramos, recepciones, entregas, ventas y abonos (`/reportes/csv/[tipo]`).

Pruebas ejecutadas (10/12/2026):
- `npm test`: 105 pruebas pasan, 7 nuevas: períodos, flujos y saldos en gramos (103,5 − 65 + 25 = 63,5), cartera con anulaciones e identidad exacta, CSV, guion completo con conciliación total, período anterior sin flujos, filtro por cliente.
- `npm run test:e2e`: 30 recorridos pasan, 4 nuevos (conciliación "Todo cuadra", filtros por cliente y fechas con período anterior, descarga CSV, actividad del cliente, Inicio con período y vista móvil).
- `npm run typecheck`, `npx eslint .`, `npm run build`: sin errores.

Criterio de salida de la Fase 6: cumplido.

## Mejora «Por preparar» (terminada el 10/12/2026, aprobada por Simon antes de la Fase 7)

Implementado:
- Modelo `OrderItemPrep` (separaciones con peso real) y campos en `Order` (etapa antes de Listo, último aviso) y `Delivery` (pedido de origen y cambios aprobados). Migración `alistamiento`.
- Reglas puras `src/domain/prep.ts`: búsqueda, validación, Listo automático, diferencias entre lo preparado y lo entregado, mensaje de aviso.
- `src/server/prep.ts`: cola por antigüedad, separar, quitar, aviso, historial; consumo y restauración de separaciones al entregar o revertir. `confirmDeliveryFromPrep` en `src/server/deliveries.ts`.
- Pantallas: Pedidos › Por preparar (celular primero: buscador, categorías, Separar con peso, quién alista); panel Alistamiento en el pedido (lo separado, Avisar al cliente, Hoja, Entregar lo preparado, historial); hoja de alistamiento imprimible; entrega desde lo preparado con cambios señalados; aviso en la entrega.
- Semilla: PE-000002 (María Fernanda) comparte TP-030 y AN-214 con PE-000001; PE-000003 de Santa Fe todo separado (85,4 g). Segunda recepción de Santa Fe para cubrir sus pedidos.

Pruebas ejecutadas (10/12/2026):
- `npm test`: 115 pruebas pasan, 10 nuevas (reglas de alistamiento y flujo completo con base de datos).
- `npm run test:e2e`: 35 recorridos pasan, 5 nuevos (búsqueda por antigüedad, separar y quitar, aviso y hoja, entrega sin cambios con comprobante, entrega con cambios aprobados, celular sin desbordes).
- `npm run typecheck`, `npx eslint .`, `npm run build`: sin errores.

## Ajuste: rango de tarifas según el oro puro recibido (10/12/2026)

- D-33: la tabla aplica según el oro puro de la recepción de donde sale el oro (orden de llegada), no según el total de la entrega. `sourceReceipt` en `src/domain/deliveries.ts`, `receiptSource` en `src/server/deliveries.ts`; campos `rangeReceipt` y `rangePureGrams` en `Delivery` (migración `rango_por_recepcion`).
- Formularios de entrega y de «Entregar lo preparado» muestran de qué recepción sale el oro y si aplica la tabla; comprobante (HTML y PDF) lo explica.
- Recepción: aviso por debajo de 80 g puros (mínima) y por encima de 150 g puros.
- Semilla: recepciones de ejemplo de al menos 80 g puros (Esmeralda 85 g, Santa Fe 90 y 85 g, María Fernanda 81,7 g).
- Pruebas: `npm test` 117 pasan; `npm run test:e2e` 35 pasan; typecheck, eslint y build sin errores.

## Fase 7 propuesta: preparación de la demostración

Revisión de diseño, estados vacíos, errores, accesibilidad y responsive en todas las pantallas; botón explícito para reiniciar la demo (solo con datos de demostración, nunca datos reales); semilla y guion comercial completo; README con instalación, ejecución y reinicio; ejecución de toda la suite y recorrido completo del guion.
