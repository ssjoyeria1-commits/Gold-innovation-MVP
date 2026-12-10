# Decisiones del proyecto

Registro de decisiones aprobadas por el responsable (Simon Gonzalez). Las hipótesis sin confirmar por Gold Innovation se marcan como **provisionales**.

| Id | Fecha | Decisión | Estado |
| --- | --- | --- | --- |
| D-01 | 09/12/2026 | Identidad visual: negro #0B0A0D y dorado champán #D1C297 del logo; oro profundo #7A6430 para botones y enlaces sobre claro; área de trabajo marfil #FAF8F3. Tipos: Cormorant Garamond (títulos) e Inter (contenido). Todo el texto cumple WCAG AA. | Aprobada |
| D-02 | 09/12/2026 | Stack: Next.js + TypeScript, Tailwind CSS, Prisma con SQLite para la demo (migrable a PostgreSQL), decimal.js, Vitest y Playwright. | Aprobada |
| D-03 | 09/12/2026 | Alcance de la demo: guion de la sección 9 del documento maestro, datos ficticios, comprobante de entrega no fiscal, mayorista mínimo (precio por pieza en COP, pagos parciales, sin IVA ni crédito). | Aprobada |
| D-04 | 09/12/2026 | Cada entrega lleva el desglose de piezas: tipo, referencia, cantidad y peso por pieza. El total entregado es la suma de las líneas. | Aprobada |
| D-05 | 09/12/2026 | Formato de gramos: se guardan 6 decimales; se muestra 1 decimal como mínimo y más solo si el valor los tiene, hasta 3 (75,0 g; 38,5 g; 99,36 g). | Aprobada |
| D-06 | 09/12/2026 | Compromiso = gramos puros × 1,38. Se guarda versionado en Configuración y se muestra como simulación. | **Provisional** (pendiente Gold Innovation) |
| D-07 | 09/12/2026 | Sin inicio de sesión mientras la demo corra solo en local. Se activa antes de publicarla en Internet. | Aprobada (plan de Fase 1) |
| D-08 | 09/12/2026 | Componentes de interfaz propios con Tailwind en lugar de shadcn/ui: el registro de shadcn no fue accesible desde el entorno de desarrollo. Mismo enfoque (componentes accesibles y tematizados); se puede migrar después. | Técnica |
| D-09 | 09/12/2026 | El prototipo anterior (panel de proveedores en horas) no se reutiliza. | Aprobada |
| D-11 | 09/12/2026 | Cada comprobante de entrega incluye el valor de la mano de obra cobrada en COP. Las piezas se eligen por categoría y cada categoría tiene una tarifa por gramo: valor de la línea = peso entregado × tarifa. Las tarifas se configuran y quedan congeladas en cada entrega. Se construye en las fases 3 y 4. | Aprobada (Simon) |
| D-12 | 09/12/2026 | Recepciones: los borradores no generan movimientos; al confirmar se recalcula con la regla vigente y se congelan regla, versión y factor. La reversión exige motivo y quién autoriza, agrega un movimiento negativo y se bloquea si dejaría el saldo del cliente negativo (en ese caso se usará un ajuste autorizado). | Técnica |
| D-13 | 09/12/2026 | Los saldos se suman con decimal.js sobre los movimientos, no con SUM de SQLite (que usa coma flotante). Se guardan 6 decimales por movimiento. | Técnica |
| D-14 | 09/12/2026 | Numeración: recepciones RC-000001 asignada al confirmar (los borradores no consumen número). Clave única por formulario para evitar duplicados por doble clic o reintento. | Técnica |
| D-15 | 09/12/2026 | Tarifas reales de mano de obra (COP por gramo, imagen "Mano de obra · Oro puro · 80 gramos a 150 gramos"): Anillo 45.000; Candongas 45.000; Joyas con engaste (dijes, herrajes, topo figura) 44.000; Topos (Gucci, liso, diamantado) 40.000; Balines 32.000; Gucci y rústica 32.000; Nacional especial 45.000; Nacional Gucci, rústica (NT) 44.000. Las tarifas solo aplican cuando la entrega suma entre 80 y 150 g; fuera de ese rango el sistema avisa y pide la tarifa a mano (decisión de Simon). | Aprobada (Simon) |
| D-10 | 09/12/2026 | Clientes: se archivan, nunca se borran. Identificación única. Teléfono guardado con indicativo (57 para celulares colombianos) para usar en wa.me. | Técnica |
| D-16 | 09/12/2026 | Rango de la tabla: se evalúa sobre el total de la entrega (suma de todas las líneas, límites incluidos). Dentro del rango cada línea usa la tarifa de su categoría; fuera, cada línea exige tarifa manual en COP por gramo (se guarda como MANUAL). Mano de obra por línea = gramos × tarifa, redondeada a pesos enteros. Cambiar una tarifa crea una versión nueva; cada línea de entrega guarda tarifa, origen y versión usadas. | Técnica |
| D-17 | 09/12/2026 | Entregas: se confirman en una sola transacción que revalida contra el saldo del momento (sobreentrega bloqueada), descuenta con un movimiento ENTREGA y actualiza los pedidos. Numeración EN-000001. Clave única por formulario contra doble clic. Reversión con motivo y quién autoriza: agrega un movimiento que devuelve los gramos; nada se borra. | Técnica |
| D-18 | 09/12/2026 | Pedidos (PE-000001): etapa manual (pendiente, en producción, listo); el estado pasa solo a entregado parcial o entregado según las piezas entregadas. Reservado = peso estimado de lo que falta por entregar en pedidos abiertos; disponible = saldo − reservado. Reservar no descuenta el saldo. Solo se cancela un pedido sin piezas entregadas. | Técnica |
| D-19 | 09/12/2026 | Comprobante de entrega no fiscal (CE-000001), uno por entrega, emitido en la misma transacción que la confirma. Guarda una copia inmutable (snapshot JSON con huella sha256) de empresa, cliente, piezas, pedidos, saldos y mano de obra: reimprimir, descargar o compartir reproduce el mismo documento y no cambia el saldo. Si la entrega se revierte, el comprobante se conserva y se marca "Entrega revertida". Datos de Gold Innovation: "Pendiente de confirmar". | Técnica |
| D-20 | 09/12/2026 | PDF generado en el servidor con pdfkit (A4 o carta). WhatsApp por enlace wa.me con texto prellenado (no adjunta archivos); donde el navegador lo permite, "Compartir PDF" usa Web Share con el archivo. Nunca se muestra un envío como exitoso. Cada impresión, descarga y envío queda en el historial del documento. | Técnica |
| D-21 | 10/12/2026 | Línea mayorista totalmente separada de los gramos: productos, ventas, abonos y despachos viven en tablas propias y ninguna operación escribe en el libro de gramos. Un cliente "Ambas" tiene dos cuentas independientes. No se aplica el 38 %. | Aprobada (Fase 5) |
| D-22 | 10/12/2026 | Venta mayorista por pieza en COP enteros, sin IVA ni descuentos automáticos. El precio se toma del catálogo y puede ajustarse al acordado; la venta guarda precio de catálogo y acordado, así que editar el catálogo no cambia ventas anteriores. | Provisional |
| D-23 | 10/12/2026 | Saldo por cobrar = total − abonos vigentes, siempre calculado. Un abono no puede superar el saldo (sin saldos a favor ni anticipos). Abonos y despachos no se borran: se anulan o revierten con motivo. Una venta solo se anula sin abonos ni despachos vigentes. | Provisional |
| D-24 | 10/12/2026 | Despacho independiente del pago: se pueden despachar piezas aunque falte por cobrar, porque la política de crédito no está definida. Sobredespacho bloqueado por línea. | Provisional, por confirmar con Gold |
| D-25 | 10/12/2026 | Reportes separan FLUJOS del período (recibido, entregado, vendido, cobrado) de SALDOS al inicio y a la fecha de corte. Períodos en hora de Colombia, "hasta" inclusivo. Se comprueba siempre saldo inicial + flujos = saldo al corte, en gramos y en pesos por separado. | Técnica |
| D-26 | 10/12/2026 | Una anulación (de venta, abono, recepción o entrega) cuenta en la fecha en que se hizo, nunca antes de la operación que anula; así cualquier saldo histórico se reconstruye y los reportes pasados no cambian. | Técnica |
| D-27 | 10/12/2026 | CSV para Excel en español: separador punto y coma, coma decimal, UTF-8 con BOM, fechas DD/MM/AAAA, montos COP sin separador de miles. | Técnica |
| D-28 | 10/12/2026 | La app no se publica en ningún hosting ni se comparte hasta que los clientes la aprueben (Simon). El link de prueba privado es la forma de mostrarla. | Aprobada |
| D-29 | 10/12/2026 | «Por preparar» (alistamiento): solo pedidos de mano de obra. Separar guarda piezas y peso real por ítem del pedido (OrderItemPrep: SEPARADA, ENTREGADA o QUITADA), con quién y cuándo. No mueve el saldo en gramos: solo la entrega lo descuenta. Quitar una separación la deja en el historial. Lo que llega y no está en un pedido va a vitrina y no se registra. | Aprobada por Simon |
| D-30 | 10/12/2026 | La cola de alistamiento ordena del pedido más antiguo al más nuevo y marca «Pedido más antiguo» en la primera pieza de cada referencia. El buscador cubre referencia, descripción, categoría, talla (exacta con «talla N»), ley, cliente y pedido. Un pedido pasa solo a Listo cuando todo lo pendiente está separado y vuelve a su etapa anterior si se quita una separación (un Listo puesto a mano no se deshace solo). | Aprobada por Simon; prioridad por antigüedad por confirmar con Gold |
| D-31 | 10/12/2026 | «Entregar lo preparado»: la entrega se arma con lo separado. Sin diferencias se confirma de una vez; con diferencias (peso, cantidad, pieza que no se entrega, pieza agregada) se listan y hay que aprobarlas. La entrega guarda el pedido de origen y los cambios aprobados; sigue las reglas de siempre (saldo, rango 80 a 150 g, comprobante). Revertir la entrega devuelve las piezas a separadas. Una entrega normal consume las separaciones que ya no tengan piezas pendientes. | Aprobada por Simon |
| D-32 | 10/12/2026 | Aviso al cliente: botón «Avisar al cliente» con el pedido listo; abre WhatsApp (wa.me) con el mensaje de piezas y pesos ya escrito. El panel no envía solo y no marca el mensaje como enviado; registra «Aviso abierto en WhatsApp» y avisa «Se avisó con otras piezas» si lo separado cambió después. Hoja de alistamiento imprimible (carta o media carta), sin consecutivo ni efecto en saldos. | Aprobada por Simon; texto del mensaje por confirmar con Gold |

## Regla de trabajo

Antes de iniciar cada fase, se explica a Simon qué se hará y se espera su autorización explícita.

## Preguntas abiertas para Gold Innovation

1. ¿El 38 % se aplica a gramos puros o al peso bruto? ¿Es fijo?
2. ¿En qué ley se entrega la joyería?
3. ¿Cómo se cuentan piedras, broches y mermas?
4. ¿Saldo acumulado por cliente o por lote? ¿Anticipos o sobreentregas?
5. ¿Qué documento fiscal corresponde al cobro de mano de obra y aplica IVA? ¿Cuáles son las categorías y tarifas por gramo?
6. Precisión de las balanzas (0,01 g o 0,001 g).
7. Usuarios y permisos.
8. Modalidad comercial mayorista: hoy por pieza en COP sin IVA (D-22). Falta confirmar si se vende por gramo, plazos de crédito, consignación, IVA y si se puede despachar antes de pagar (D-24).
9. Datos comerciales para el comprobante: razón social, NIT, dirección, teléfono, formato de papel.
10. ¿Se pesa cada pieza por separado o el grupo de piezas iguales?
11. Alistamiento: ¿cómo llega la mercancía del taller (referencia, guía o piezas sueltas)? ¿Se entrega solo el pedido completo? ¿Hay clientes con prioridad sobre el pedido más antiguo? ¿Qué datos lleva la hoja de la bolsa y qué debe decir el aviso por WhatsApp?
