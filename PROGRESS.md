# Progreso

Fase actual: **Fase 1 terminada, esperando aprobación para la Fase 2.**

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

Bloqueos:
- Repositorio en GitHub: pendiente de que Simon conecte su cuenta de GitHub.

Pendiente de casos de la sección 8 (se cubren en fases 2 a 5): pedido sin entrega, entregas 40 + 25 g, bloqueo de sobreentrega, reversión, reintento, reimpresión, cliente de ambas líneas con saldos separados.

## Fase 2 propuesta: recepción de oro y saldos

Recepciones multipartida, libro de movimientos en gramos (`gram_ledger`), cuenta corriente por cliente y consolidada, reversión autorizada, indicadores de Inicio conectados.
