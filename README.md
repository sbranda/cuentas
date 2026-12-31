# cuentas

Al Día: app web instalable (PWA) para llevar el registro de efectivo, cuentas, plazos fijos e inversiones.

Se publica en GitHub Pages: https://sbranda.github.io/cuentas/

## Qué hace

- Cargar conceptos: efectivo, cuenta o billetera, plazo fijo, inversión u otro, en ARS, USD o EUR.
- Plazos fijos: fecha de constitución, plazo en días, TNA, vencimiento (se calcula solo), renovación automática y si se renueva con intereses. Muestra el interés estimado, el total al vencimiento y la TEA.
- Totales por moneda y por tipo, intereses a cobrar y próximos vencimientos (resaltados cuando faltan 7 días o menos).
- Botón **Renovar** en cada vencimiento: arranca un período nuevo desde la fecha de vencimiento (sumando intereses si corresponde) y guarda el período anterior en el historial.
- Saldo de la revisión anterior (opcional, por concepto; en pesos para BTC, ETH y cuentas, plazos fijos y FCI en moneda extranjera, y además en dólares si son en USD; el resto de los conceptos en moneda extranjera lo lleva en su moneda y también en pesos): muestra la diferencia con el monto actual y, al final, una comparación con anterior, actual y diferencia de cada concepto, totales por moneda y total general en pesos.
- Botón **Nueva revisión** (Resumen): muestra los cuatro pasos en orden (guardar una copia, pasar los montos a “anterior”, cargar los nuevos y guardar la revisión), marca los hechos y dice qué conceptos siguen igual. El avance queda guardado en el dispositivo.
- Botón **Pasar montos a “anterior”**: al cerrar una revisión, copia el monto actual de cada concepto a su saldo anterior (mostrando antes qué cambia), guarda la revisión de hoy y se puede deshacer.
- Resumen muestra primero el total, lo que vence en 7 días o menos y los conceptos. Evolución, metas, totales por moneda, cotizaciones, otros vencimientos y revisiones van plegados, cada uno con un dato a la vista.
- Cotizaciones: trae de internet el dólar (oficial, blue, MEP, CCL o cripto) y el euro desde DolarApi, y BTC y ETH desde Coinbase. Cada concepto elige si se actualiza solo o usa una cotización fija, y cualquier valor se puede corregir a mano. En cripto se puede cargar la cantidad de monedas para que el monto se calcule solo.
- Balance del mes (en Haberes): haberes menos gastos de cada mes (de los gastos cuenta solo la última revisión del mes), con gráfico de los últimos 12. Se calcula solo.
- Metas de ahorro (en Resumen): un objetivo en pesos o dólares, cuánto hay y cuánto falta. Lo ahorrado sale de todos los conceptos, de algunos elegidos o de un monto a mano; con fecha, calcula cuánto juntar por mes.
- Copia de seguridad: cada 15 días, si hubo cambios, un aviso propone guardar una copia (en el celular se puede mandar a Drive o al mail). También se guarda y se recupera desde el menú ⋯. **Borrar todos los datos** pide escribir BORRAR para confirmar.
- Recordatorios de la revisión (menú ⋯): se eligen los días del mes y la hora (de fábrica, el 15 y el último día a las 10). Al llegar, aparece un aviso arriba de todo al abrir la app; deja de verse al guardar la revisión. Con la app cerrada no puede avisar, así que también se pasan al calendario del celular (archivo .ics o Google Calendar) como eventos mensuales.
- Bloqueo opcional con PIN o huella (menú ⋯): se pide al abrir la app y al volver después de más de un minuto. La huella la verifica el celular con WebAuthn. Es una traba de pantalla: no cifra los datos ni las copias. Sin el PIN ni la huella, la única salida es borrar los datos y recuperar una copia.
- Guía de uso (menú ⋯, **Guía paso a paso**): diez pasos cortos con capturas, y un botón para ir a cada pantalla. Los textos están en `GUIA` (`app.js`) y las capturas, con datos inventados, en `guia/`. Funciona sin conexión.
- Video tutorial (menú ⋯, **Ver el video tutorial**): 2 minutos, con voz y subtítulos y datos inventados (`guia/tutorial.mp4`). No se guarda en la caché, así que necesita conexión.
- Accesibilidad: se puede usar con lector de pantalla y con teclado, y las pantallas se acomodan con la letra o el zoom al 200%. Los textos apuntan a un contraste de 4,5 a 1 o más. En **Accesibilidad** (menú ⋯) se elige el tamaño de la letra y el alto contraste (7 a 1); queda en el dispositivo y no va en la copia.

Los datos se guardan solo en el navegador (localStorage) del dispositivo. No se envían a ningún servidor (de internet solo se piden los precios), así que conviene guardar una copia fuera del dispositivo.

## Instalar como app

- Android / Chrome / Edge: abrir el sitio y tocar **Instalar** (o "Agregar a la pantalla principal").
- iPhone / Safari: Compartir → **Agregar a inicio**.

Funciona sin conexión gracias al service worker (`sw.js`). Al cambiar archivos, subir la versión de `CACHE` en `sw.js`.

## Sincronización

`sync.js` une los cambios de dos dispositivos y `servidor/` es el servicio de Cloudflare (Workers + D1) que guarda los datos, ya cifrados por la app. La dirección del servicio va en `SYNC_URL`, en `app.js`; vacía, la opción no aparece en el menú. Pruebas: `node --test pruebas/*.test.js`.
