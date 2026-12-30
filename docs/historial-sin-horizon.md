# Cómo comprobar sorteos sin Horizon

**Decidido para [#759](https://github.com/nema1502/tinkazo/issues/759), y todavía sin construir.** No modifica [D-20](architecture.md) ni activa consultas. **Horizon no se retira.** Primero se comparan sus resultados con los archivos públicos de Stellar fuera de la página. Hay dos obstáculos: encontrar el bloque de un comprobante antiguo sin Horizon y poder leer los archivos desde la página.

## La segunda fuente

Usar los **archivos de historial de Stellar** que publican organizaciones distintas, no otro acceso al mismo Horizon. En Oficial la comparación empieza con LOBSTR y contrasta con Franklin Templeton, los dos del [inventario de fuentes](../scripts/lib/fuentes-historial.json). En Prueba el inventario solo tiene a la SDF: no alcanza para ese contraste, así que queda afuera hasta que haya otra organización. Además, un reinicio puede dejar sin historial a un comprobante.

Seguir el criterio del [verificador de archivos](../scripts/verificar-archivo.mjs) descrito en el [protocolo](protocolo.md): pedir la misma cabecera a por lo menos dos organizaciones distintas, sin ninguna respuesta contradictoria. Comprobar contra ella la inclusión de la transacción, su éxito y la hora de cierre. Dos copias que coinciden no equivalen a verificar las firmas del consenso.

El archivo no decide quién ganó. Mantener los controles de red, hash del sobre o de la transacción interior de un `fee-bump`, llamada a `seal`, contrato oficial y límite `ultimoLedger` de contratos anteriores. Comparar los datos del sello con el comprobante y conservar el resto de las comprobaciones. Un sello directo no acredita el número del sorteo ni descarta otros sellos de la misma lista. En campañas sigue haciendo falta el estado de la promoción.

## Qué se midió

El 29 de diciembre de 2026 (UTC), desde un VPS, se usó el ejemplo público de Oficial del 28 de noviembre del [protocolo](protocolo.md): bloque 65.718.445, punto de control 65.718.463 (`03eac8bf`). Para reproducir la muestra, sustituir ambas apariciones de `TIPO` por el nombre de cada fila:

`https://archive.v1.stellar.lobstr.co/TIPO/03/ea/c8/TIPO-03eac8bf.xdr.gz`

| Tipo | Cuerpo comprimido (bytes) | Tiempo total de descarga (ms) | Lectura desde Chrome |
| --- | ---: | ---: | --- |
| `ledger` | 15.439 | 99 | Bloqueada por CORS |
| `transactions` | 5.425.775 | 122 | Bloqueada por CORS |
| `results` | 1.519.965 | 80 | Bloqueada por CORS |
| **Suma de las tres descargas** | **6.961.179** | **301** | **Ningún cuerpo legible** |

Se hicieron seis pedidos GET sueltos y sucesivos, sin reintentos ni concurrencia:

- Primero, un `fetch` por archivo en Chrome para pruebas 156, sin credenciales ni caché del navegador, desde `http://127.0.0.1:19759`. Faltó el permiso de lectura entre orígenes (`MissingAllowOriginHeader`) en los tres. No se probó el origen del sitio. Además, la [política de conexiones del sitio](architecture.md) tendría que permitir los destinos antes de una integración directa.
- Después, un pedido por archivo con `curl` y el mismo encabezado `Origin`. La tabla usa `size_download` (sin cabeceras) y `time_total` de esos pedidos, no de Chrome. Los tres devolvieron HTTP 200 y pasaron `gzip -t`. Eso demuestra que se pudieron descargar, no que el sorteo sea válido.

### Qué no se midió

Es una muestra de un solo operador y un bloque ya publicado. Puede haber cachés intermedias. No mide la espera desde el cierre del bloque hasta su publicación, la búsqueda por hash, la descompresión y comprobación en un teléfono, la demora de extremo a extremo ni la disponibilidad sostenida. No se midieron Franklin Templeton, Prueba ni otros navegadores. Los tiempos y bytes no son un presupuesto para dos operadores. Que ambos conserven el historial necesario y admitan la lectura desde el sitio es una hipótesis por comprobar.

## Cómo pasar de una fuente a otra sin romper comprobantes

1. **Conservar cada enlace y JSON tal cual.** No exigir un campo nuevo. El dato de búsqueda es la red y el hash de la transacción del sello (`stx`). El del sorteo (`dtx`) no lo reemplaza y puede corresponder a otro bloque. Con estado disponible se mantiene el camino de D-20. Sin estado ni `stx` queda `falta`: no hay cómo buscar el sello.
2. **Localizar el bloque sin confiar en el localizador.** Si se conoce el número de ledger, ir a su punto de control. Si no, seguir buscándolo en Horizon mientras conserve el dato. Para prescindir de Horizon hace falta un índice histórico por red y hash, también para el hash interior de una operación patrocinada. Tratar el número que devuelva como pista: si no se encuentra allí la transacción, no concluir que nunca existió. No recorrer archivos a ciegas desde el teléfono. Ese índice no alcanza para [las tandas de una noche](protocolo.md) (7.4): cuando el contrato ya no guarda los sorteos, hoy se le pide a Horizon la lista de transacciones de las cuentas que pagan y sellan, y así aparecen otras tandas de esa noche que nadie mostró. Los archivos no se pueden recorrer por cuenta. Para eso el índice tiene que guardar también la cuenta y la fecha, y decir desde cuándo está completo, o Horizon se queda para esa búsqueda.
3. **Comparar primero fuera de la página.** Con una muestra de comprobantes originales, consultar Horizon y los archivos en paralelo y registrar diferencias sin cambiar el resultado actual. Si Horizon proporcionó el número de bloque, anotar esa dependencia: ese ensayo no demuestra que ya se pueda apagar.
4. **Pasar por etapas, por red y con vuelta atrás.** Antes de ofrecer el cruce, probar enlaces y JSON viejos y nuevos, con y sin bloque conocido, con y sin estado, sellos directos, patrocinados y campañas. Probar también noches enteras cuyos sorteos ya no están en el contrato, con una tanda sin mostrar: el camino nuevo tiene que encontrar las mismas que Horizon, y si no puede dar la noche por mirada, decirlo. Simular una caída, un índice equivocado, archivos atrasados y respuestas incompatibles. Repetir sin Horizon y exigir que los casos antes comprobables sigan siéndolo con las mismas evidencias. Sin cobertura del índice (por hash y por cuenta), acceso desde el navegador y acuerdo independiente, no retirar Horizon. Si aparece una diferencia, frenar el cambio y conservar el camino anterior para los casos no afectados. Al volver atrás, no borrar una discrepancia conocida.

## Qué decir cuando los historiales no coinciden

Estas reglas son para el camino que **necesita historial**, no para cambiar el cruce vigente entre estado vivo e historial de D-20.

| Evidencia | Respuesta |
| --- | --- |
| Los historiales coinciden y el archivo tiene respaldo independiente. | Continuar con las comprobaciones habituales. La coincidencia sola no valida el sorteo. |
| Falta evidencia exigida en esa etapa: demora, 404, 410, reinicio de Prueba, bloqueo del navegador, archivo incompleto o una sola copia sin respaldo. | **Sin confirmar.** Explicar qué dato faltó y permitir reintentar. La ausencia no prueba que el sello no exista. |
| Difieren en la transacción, su resultado, el bloque o la hora de cierre, o hay cabeceras incompatibles. | **Sin confirmar: las fuentes no coinciden.** Ni válido ni inválido. Detener la transición y revisar la discrepancia, sin votar por mayoría ni atribuir fraude. |

Si algún día se decide retirar Horizon, la evidencia exigida sería la de los archivos independientes, sin esperar a Horizon. Solo una contradicción demostrada entre evidencia comprobada y el comprobante puede justificar un resultado negativo, no un desacuerdo entre proveedores.

## Decisiones de Dirección

- **Operadores.** En Oficial se exige que coincidan al menos dos organizaciones distintas y que ninguna contradiga el resultado. Prueba queda fuera hasta que haya otra organización.
- **Acceso.** Por ahora no habrá un intermediario de Tinkazo. La primera comparación se hace fuera de la página, como indica el paso 3.
- **Horizon.** No se retira. Después de esa comparación se evaluarán el índice para los comprobantes anteriores, la búsqueda por cuenta de la noche y el período de prueba.
