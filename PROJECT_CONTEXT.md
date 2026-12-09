# GOLD INNOVATION --- Contexto maestro del proyecto

## 1. Propósito e instrucciones para Claude

Construir un MVP web funcional de un panel administrativo para Gold Innovation, empresa de producción y comercialización de joyería. El MVP será presentado como propuesta comercial a la empresa. Debe permitir demostrar operaciones reales de principio a fin, guardar información y recuperar el estado después de recargar la página. No es únicamente un prototipo visual.

Actúa como arquitecto de software, desarrollador full-stack y diseñador UX/UI. Trabaja por fases, conserva las decisiones aprobadas y no avances a la siguiente fase sin aprobación del responsable del proyecto. Antes de escribir código, inspecciona el repositorio existente, si lo hay. No reemplaces componentes funcionales innecesariamente.

Este documento es la fuente inicial de contexto. Distingue requisitos confirmados, propuestas y decisiones pendientes. No conviertas supuestos en reglas definitivas. Si una decisión afecta cálculos, saldos, impuestos o documentos, consulta antes de implementarla como regla comercial definitiva.

## 2. Modelo de negocio

### 2.1. Mano de obra (requisito confirmado)

Gold Innovation recibe oro de sus clientes, en estado puro o en diferentes leyes. Debe determinar los gramos de oro puro equivalentes. La empresa entrega al cliente un 38 % adicional en peso de joyería. Debe controlar cuánto oro recibió, cuánto debe entregar, cuánto entregó y cuánto queda pendiente. Las entregas pueden incluir pedidos específicos del cliente y deben generar un documento imprimible y compartible por WhatsApp.

### 2.2. Mayoristas (alcance preliminar)

La empresa también atiende clientes mayoristas. Se propone un módulo separado de ventas de joyería, con clientes, productos, pedidos, entregas, precios, pagos y cuentas por cobrar. Las reglas de precios, crédito, inventario, impuestos y modalidades de cobro todavía no han sido confirmadas. No aplicar automáticamente el 38 % a las ventas mayoristas.

Un cliente puede pertenecer a ambas líneas; sus saldos en gramos y sus saldos monetarios deben permanecer separados.

## 3. Reglas de negocio de mano de obra

### 3.1. Recepción y cálculo de oro puro

Registrar cada recepción con identificador único, fecha, cliente, peso bruto en gramos, ley, unidad de ley (milésimas, porcentaje o quilates), observaciones y responsable. Permitir varias partidas de distinta ley dentro de una recepción. Conservar tanto el dato original como su equivalente normalizado.

-   Ley en milésimas: pureza = ley / 1000.
-   Ley en porcentaje: pureza = porcentaje / 100.
-   Ley en quilates: pureza nominal = quilates / 24.
-   Gramos puros = peso bruto × pureza.
-   Si el oro se declara puro, usar la ley registrada; 1000 milésimas representa pureza teórica del 100 %. No asumir que todo oro denominado puro tiene exactamente esa ley.
-   Validar pesos positivos y pureza mayor que cero y menor o igual a uno. No inferir ley a partir de una descripción ambigua.

### 3.2. Compromiso de entrega --- hipótesis para validar

Se propone aplicar el factor 1,38 sobre los gramos puros recibidos, no sobre el peso bruto. Esta interpretación debe ser confirmada por Gold Innovation antes de utilizar el sistema con operaciones reales. También se debe confirmar la ley de la joyería entregada, si existe una ley estándar y si el 38 % cambia según cliente, producto o ley.

Fórmula provisional: gramos de joyería comprometidos = gramos puros × 1,38.

  Recepción      Ley   Gramos puros   Joyería comprometida (provisional)
  ----------- ------ -------------- ------------------------------------
  100 g         1000            100                                  138
  100 g          750             75                                103,5
  80 g           900             72                                99,36

Ejemplo de cuenta: recepción de 100 g a ley 750; compromiso 103,5 g; primera entrega 40 g; segunda entrega 25 g; saldo pendiente 38,5 g.

El 38 % es un factor de entrega en peso, no una tasa de interés, un descuento ni una utilidad monetaria. No deducir de él una ley de fabricación ni una equivalencia física garantizada. La empresa debe confirmar cómo trata diferencias de ley en las piezas entregadas, mermas, piedras y componentes no metálicos.

Guardar el factor aplicado y la versión de la regla en cada recepción para que cambios posteriores no alteren movimientos históricos. Usar aritmética decimal exacta, no float para saldos; se propone almacenar seis decimales y mostrar tres, sujeto a la precisión de las balanzas y política de redondeo de la empresa.

### 3.3. Cuenta corriente en gramos

Saldo pendiente = compromisos confirmados − entregas confirmadas ± ajustes autorizados.

Mostrar por separado peso bruto recibido, oro puro recibido, gramos de joyería comprometidos, gramos entregados y saldo pendiente. Nunca restar directamente gramos de joyería a gramos de oro puro. Permitir varias recepciones y entregas parciales. Para el MVP se propone una cuenta acumulada por cliente; conservar referencias a recepciones cuando sea necesario y confirmar si se requiere liquidación por lote.

Los pedidos reservan o planifican cantidades, pero no descuentan el saldo real hasta confirmar una entrega. Mostrar gramos reservados y saldo disponible para nuevos pedidos por separado. Bloquear sobreentregas por defecto; cualquier excepción futura requiere autorización explícita y trazabilidad. No eliminar movimientos confirmados: corregir mediante reversión o ajuste con motivo.

## 4. Flujos funcionales

### 4.1. Clientes

Crear, consultar, editar y archivar clientes. Campos propuestos: nombre o razón social, identificación, teléfono/WhatsApp, correo, dirección, tipo de cliente (mano de obra, mayorista o ambos), estado y observaciones. Ficha con resumen, historial cronológico, recepciones, pedidos, entregas y documentos. Buscar por nombre, identificación o teléfono.

### 4.2. Recepciones

Seleccionar cliente → ingresar una o varias partidas de oro → calcular equivalentes y compromiso → revisar resumen → confirmar → actualizar cuenta corriente y registrar movimiento. Los borradores no afectan saldos. Mostrar claramente la regla de cálculo usada.

### 4.3. Pedidos específicos

Crear pedidos vinculados al cliente y línea de negocio. Cada ítem puede incluir tipo de joya, referencia, descripción, cantidad, talla, ley, peso estimado, observaciones y foto opcional. No exigir un catálogo completo para crear un pedido personalizado.

Estados propuestos: pendiente, en producción, listo, entregado parcialmente, entregado y cancelado. Registrar peso solicitado/estimado y peso real por separado. Permitir una entrega que cubra varios pedidos y un pedido distribuido en varias entregas. No duplicar cantidades al vincularlos. Mantener pendientes por ítem.

### 4.4. Entregas de mano de obra

Seleccionar cliente → consultar saldo → elegir pedidos pendientes o agregar piezas sin pedido previo → ingresar cantidades y peso real por ítem → revisar saldo anterior, total entregado y saldo posterior → confirmar → generar documento.

Cada línea registra referencia o descripción, cantidad, peso real total y ley si aplica. Si se usa peso unitario, indicar claramente cómo se obtiene el total. Una entrega confirmada actualiza el saldo y los pedidos vinculados en una única transacción. Evitar doble confirmación y duplicados por reintentos. No descontar nuevamente al imprimir o reenviar un documento.

### 4.5. Documentos, impresión y WhatsApp

El usuario solicita facturas por cada entrega. Para el MVP se propone generar un documento comercial de demostración, denominado comprobante de entrega o factura proforma, claramente identificado como no fiscal hasta confirmar los requisitos de facturación electrónica y la naturaleza jurídica de las operaciones. No afirmar que cumple requisitos de la DIAN ni emitir numeración fiscal ficticia.

Contenido: logo, datos de Gold Innovation, datos del cliente, consecutivo interno único, fecha, detalle de piezas, cantidades, pesos, pedidos asociados, total entregado, saldo anterior y saldo restante. Incluir valores monetarios e impuestos solo cuando existan reglas confirmadas. Guardar una copia inmutable de los datos emitidos para reproducir el documento histórico.

Acciones: vista previa, imprimir en formato A4 o carta, descargar PDF y compartir por WhatsApp. Implementar enlace wa.me con teléfono normalizado y texto prellenado; este enlace no adjunta automáticamente archivos. Cuando el navegador permita compartir archivos mediante Web Share API, ofrecer esa opción; en caso contrario, descargar PDF y adjuntarlo manualmente. No simular envío exitoso. Integración oficial de WhatsApp Business y facturación electrónica queda para una fase posterior.

### 4.6. Mayoristas --- propuesta MVP

Crear catálogo básico con referencia, nombre, categoría, ley, peso y precio de venta. Registrar pedidos con cantidades y precios acordados; permitir entregas parciales y pagos parciales. Mostrar total vendido, pagado y saldo monetario. Definir moneda configurable (COP como valor provisional). No inventar IVA, descuentos, precios por gramo ni política de crédito. Usar datos ficticios para demostrar el flujo hasta validar reglas reales. Inventario avanzado y costos de fabricación quedan fuera del MVP inicial.

## 5. Experiencia visual e identidad de marca

El responsable enviará una fotografía de la identidad visual de Gold Innovation. No asumir que sus colores son dorado y negro por el nombre. Al recibirla, extraer una paleta y proponer tokens de diseño (fondo, superficies, texto, primario, acento, bordes y estados), validar contraste y solicitar aprobación. Hasta entonces utilizar un tema neutro provisional fácilmente reemplazable.

Diseño de aplicación administrativa elegante, sobrio y contemporáneo, con navegación lateral, jerarquía tipográfica clara, tablas legibles, formularios compactos, estados visibles y espacio en blanco. Evitar degradados, decoración excesiva y tarjetas innecesarias. Priorizar escritorio y adaptar a tablet y móvil. Interfaz en español, fechas DD/MM/AAAA, formato numérico es-CO y unidades visibles.

Navegación propuesta: - Inicio / Dashboard. - Clientes. - Mano de obra: recepciones, pedidos, entregas y saldos. - Mayoristas: catálogo, pedidos, ventas y pagos. - Documentos. - Reportes. - Configuración.

Dashboard: selector de período, clientes activos, gramos puros recibidos, gramos de joyería comprometidos, entregados y pendientes; pedidos en curso y entregas recientes. Mostrar saldos monetarios mayoristas en sección independiente. Los flujos del período no deben confundirse con saldos acumulados a la fecha de corte. Incluir accesos rápidos para nueva recepción, pedido y entrega.

## 6. Arquitectura técnica propuesta (no obligatoria)

Si se inicia desde cero, considerar Next.js + TypeScript, Tailwind CSS y shadcn/ui, con PostgreSQL/Supabase para persistencia y autenticación. Si existe una arquitectura previa compatible, conservarla. Para una demo local puede usarse SQLite con una capa de acceso a datos migrable. No elegir proveedor de pago ni contratar servicios sin aprobación.

Separar interfaz, servicios de dominio y persistencia. Centralizar fórmulas y validaciones en el servidor; la vista previa debe usar las mismas reglas. Implementar restricciones de base de datos, transacciones, migraciones, datos semilla y pruebas. No usar localStorage como única fuente de datos operativos. Mantener secretos en variables de entorno y proporcionar .env.example sin credenciales.

Modelo conceptual: - clients: identidad y líneas de negocio. - users: usuarios y roles. - gold_receipts y gold_receipt_items: cabecera, partidas, pureza, gramos puros y compromiso histórico. - orders y order_items: pedidos y piezas, pesos estimados y estados. - deliveries y delivery_items: entregas y pesos reales. - delivery_order_allocations: asignaciones parciales de líneas entregadas a líneas pedidas. - gram_ledger: movimientos firmados en gramos de joyería, origen, fecha y reversión. - products: catálogo mayorista. - wholesale_sales, wholesale_sale_items y payments: operaciones y pagos monetarios. - documents: consecutivo, tipo, origen y snapshot de emisión. - settings y audit_log: configuración versionada y trazabilidad.

El libro de movimientos debe ser la fuente del saldo en gramos; cualquier saldo cacheado debe poder reconciliarse. No mezclar movimientos monetarios con gramos. Controlar acceso por roles (administrador y operador como propuesta), validar en servidor y evitar exposición de datos de clientes. Para demo pública usar exclusivamente datos ficticios, no información real. No afirmar que el MVP está listo para producción sin revisión de seguridad, backups y cumplimiento.

## 7. Plan de implementación por fases

### Fase 0 --- Descubrimiento y diseño

-   Confirmar fórmula del 38 %, ley de entrega, precisión y tratamiento de materiales adicionales.
-   Recibir imagen de marca y aprobar paleta.
-   Definir flujo mayorista mínimo, documento comercial y alcance de la demostración.
-   Inspeccionar repositorio, proponer stack y mapa de pantallas.
-   Entregable: reglas aprobadas, decisiones pendientes identificadas y propuesta visual.
-   Criterio de salida: aprobación del alcance y de las reglas necesarias para la fase siguiente. Las hipótesis no resueltas pueden demostrarse solo como simulación identificada.

### Fase 1 --- Base de aplicación y clientes

-   Configurar proyecto, base de datos, migraciones, navegación, componentes reutilizables y tema.
-   Crear dashboard inicial y CRUD de clientes con búsqueda y ficha individual.
-   Incorporar autenticación básica si la demo se publica; proteger operaciones y datos.
-   Criterio de salida: crear y editar cliente, recargar y comprobar persistencia; navegar sin pantallas rotas.

### Fase 2 --- Recepción de oro y saldos

-   Crear recepciones multipartida, conversión de leyes, cálculo del compromiso y libro de movimientos.
-   Mostrar cuenta corriente individual y consolidada; incluir validaciones y reversión autorizada.
-   Criterio de salida: resultados correctos para los ejemplos de la sección 3, acumulación de recepciones y ausencia de movimientos en borradores.

### Fase 3 --- Pedidos y entregas

-   Crear pedidos personalizados y seguimiento por ítem.
-   Registrar entregas parciales y libres, vincular pedidos y actualizar saldos transaccionalmente.
-   Criterio de salida: demostrar el ejemplo de 103,5 g comprometidos, dos entregas de 40 y 25 g y saldo de 38,5 g; bloquear sobreentrega y doble confirmación.

### Fase 4 --- Documentos y comunicación

-   Diseñar plantilla con marca, consecutivos, vista previa, PDF e impresión.
-   Implementar flujo WhatsApp con alternativa manual y documentos históricos reproducibles.
-   Criterio de salida: confirmar una entrega, obtener su documento, imprimirlo o compartirlo sin modificar nuevamente el saldo.

### Fase 5 --- Mayoristas

-   Implementar catálogo, pedidos, ventas, entregas y pagos según alcance aprobado.
-   Criterio de salida: demostrar una venta ficticia con pago parcial y saldo monetario correcto, sin alterar cuenta en gramos.

### Fase 6 --- Dashboard y reportes

-   Conectar indicadores a datos reales de la aplicación, filtros por fecha y cliente, historial y exportación CSV básica.
-   Criterio de salida: reconciliar indicadores con movimientos y distinguir flujos de saldos.

### Fase 7 --- Preparación de la demostración

-   Revisar diseño, estados vacíos, errores, accesibilidad, navegación responsive y consistencia de marca.
-   Ejecutar pruebas unitarias, integración y recorrido completo. Preparar datos semilla y guion comercial.
-   Entregar instrucciones de instalación, ejecución y reinicio de demo. El reinicio debe ser explícito y nunca borrar datos reales.
-   Criterio de salida: demostración completa sin depender de botones simulados, datos hardcodeados en indicadores ni operaciones manuales en base de datos.

### Fase 8 --- Evolución a producción (fuera del MVP)

-   Validar operación real, facturación electrónica aplicable, integración oficial de WhatsApp, inventario y costos, seguridad, permisos avanzados, backups, auditoría y despliegue.
-   Estimar y aprobar estos desarrollos por separado.

## 8. Pruebas mínimas obligatorias

  ----------------------------------------------------------------------------------------
  Caso                                   Resultado esperado bajo regla provisional
  -------------------------------------- -------------------------------------------------
  100 g a 750 milésimas                  75 g puros; 103,5 g comprometidos

  100 g a 18k nominales                  Mismo resultado anterior

  Partidas de 50 g a 1000 y 20 g a 750   65 g puros; 89,7 g comprometidos

  Ley inválida o peso negativo           Rechazo sin movimiento

  Pedido de 50 g sin entrega             Saldo real sin cambios; reserva visible

  Entregas de 40 y 25 sobre 103,5        Saldo 38,5 g

  Entrega de 39 sobre saldo 38,5         Bloqueo por defecto

  Reversión de entrega de 25 g           Saldo vuelve a 63,5 g y se reconcilia el pedido

  Reintento de confirmación              Una sola entrega y un solo débito

  Reimpresión de documento               Mismo consecutivo; saldo sin cambios

  Cliente de ambas líneas                Saldos monetarios y en gramos independientes

  Recargar aplicación                    Información persistente
  ----------------------------------------------------------------------------------------

## 9. Guion comercial sugerido

Usar un cliente ficticio y registrar una recepción de 100 g a ley 750. Mostrar conversión a 75 g puros y compromiso provisional de 103,5 g. Crear un pedido de cadenas y anillos por 65 g estimados. Entregar 40 g y después 25 g, mostrando los pendientes por pedido y el saldo de 38,5 g. Abrir el documento generado, imprimir o compartir el PDF y volver al dashboard. Mostrar después una venta mayorista ficticia con abono parcial para evidenciar que ambas líneas funcionan de forma independiente.

## 10. Protocolo de trabajo y continuidad

Mantener en el repositorio PROJECT_CONTEXT.md (este documento), DECISIONS.md (decisiones aprobadas), PROGRESS.md (fase actual, tareas, bloqueos y pruebas) y README.md (instalación y ejecución). Actualizarlos al cerrar cada fase. No registrar como completada una prueba no ejecutada.

Al iniciar cada sesión: leer contexto y progreso, identificar la fase autorizada y revisar el código existente. Antes de cambios importantes, explicar brevemente el alcance. Al cerrar: informar qué se implementó, archivos modificados, pruebas realizadas, decisiones pendientes, instrucciones para verificar y siguiente fase propuesta. Solicitar aprobación para avanzar. Si el entorno no permite ejecutar o desplegar, declarar la limitación y no simular resultados.

## 11. Decisiones pendientes del responsable

1.  ¿El 38 % se aplica a gramos puros o al peso bruto recibido? ¿Es fijo?
2.  ¿En qué ley se entrega la joyería y cómo se tratan piedras, mermas y otras aleaciones?
3.  ¿Se controla saldo acumulado por cliente o también por lote? ¿Se permiten anticipos o sobreentregas?
4.  ¿Cómo funciona comercialmente el mayorista: precio por gramo, por pieza, crédito, consignación u otra modalidad?
5.  ¿La entrega de mano de obra genera cobro monetario? ¿Qué documento fiscal corresponde y qué sistema usa la empresa?
6.  ¿Cuáles son los colores, logo, datos comerciales y formato de impresión preferido?
7.  ¿Qué usuarios operarán el sistema y qué permisos necesitan?

## 12. Primera instrucción para Claude

Lee este documento completo y comienza exclusivamente por la Fase 0. Resume los requisitos confirmados y las hipótesis que afectan el negocio. Formula primero las preguntas indispensables para definir la operación de mano de obra. Espera la fotografía de marca para aprobar la identidad visual definitiva. Si hay un repositorio existente, inspecciónalo y propón cómo reutilizarlo. Presenta un plan concreto para la Fase 1, sin implementar todas las fases ni asumir que las reglas pendientes ya fueron aprobadas.
