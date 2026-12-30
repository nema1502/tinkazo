# Cifras de ejemplo del panel (Refs #858)

## Montaje local

Desde un módulo de prueba en esta carpeta, con un contenedor vacío:

```ts
import "./pantalla.css";
import { mountDemo } from "./ejemplo";

const root = document.querySelector<HTMLElement>("#panel")!;
mountDemo(root, "es");
```

Para datos del servicio, importar solo `mountPanel` de `./pantalla` y llamar `mountPanel(root, data, end, "es")`. No hay datos de respaldo. La muestra lleva `demo: true` y se identifica en el título y el nombre del CSV.

El componente reemplaza el contenido del contenedor. Idiomas `es` y `en`, tema del sistema salvo `data-theme="light"` o `"dark"` en el elemento raíz del documento. Abre en Oficial con siete días. Para cambiar de período sin hacer consultas necesita ambos períodos de 90 días. Las cifras diarias se despliegan por medida. El CSV usa la red y el período visibles, incluye las filas de las tablas plegadas y expresa los porcentajes en puntos sobre 100. No hay una entrada ni un servicio en esta carpeta.

Propuesta para el servicio (#857), no una ruta en funcionamiento. El tipo `Data` en `calculos.ts` describe la entrada de `calculate(data, end, size, network)`. `example()` en `ejemplo.ts` arma una muestra inventada que termina en `end`. No incluye personas, cuentas ni listas.

## Qué necesita la pantalla

- Fechas `AAAA-MM-DD` UTC, ambos extremos incluidos. `end` es el último día **cerrado**. `periods(end, size)` devuelve los `size` días elegidos (7, 30 o 90), los mismos días inmediatamente anteriores y `queries` para pedir ambos sin solapamiento. Son tramos de hasta 92 días. Si el contador responde 413 por cantidad de filas, dividir ese tramo o dejarlo fuera de la cobertura, nunca usar una respuesta parcial como si estuviera completa.
- `counter`: `{ since, days, visitDays, rows }`. `rows` es la suma de los lotes de `/v1/conteos` sin repetirlos. Cada fila lleva `dia`, `e`, `p`, `n` y opcionalmente `ref`, de la que solo hace falta `net`. No hacen falta el contrato ni el número. Ejemplo: `{"dia":"2026-12-20","e":"account_connected","p":{"network":"mainnet","kind":"google","from":"aula"},"n":8}`. Valores de la lista cerrada de enlaces, incluida `visita`.
- `since`: primer día completo de medición por evento, no la primera vez que pasó. `networkAccounts` indica cuándo se empezó a registrar la red en `account_connected`. Sin fecha no se da por iniciada la serie. `days`: fechas con datos completos y confiables. **Solo** en esas fechas y desde el inicio de la medición se interpreta una fila ausente como cero. El contador no da esta cobertura por sí solo. Hay que acordar las fechas de inicio y excluir días incompletos o con interrupciones.
- `visitDays`: subconjunto de `days` con visitas completas. En `/v1/conteos`, un 200 con `Cache-Control: no-store` devuelve los demás conteos sin confirmar visitas. Excluir ese tramo de `visitDays`, no de `days`. Sin cobertura explícita, visitas y navegadores quedan sin dato.
- `gate`: por red (`mainnet` o `testnet`), `{ newAccounts, draws }`, con los nombres de `sponsorMetrics` (`workers/metricas-diarias.ts`): las cuentas nuevas y los sorteos pagados por el portero. A `draws` se le resta `internalDraws`, que son los de las cuentas de `docs/cuentas-internas.json`. Las cuentas nuevas llegan del proveedor solo como total, sin separar las internas. Las visitas del equipo no llegan: se dejan afuera con `?nocontar=1`. `room` y `chain`: una serie por red de inscripciones en campañas (`registered` de `roomMetrics`) y sorteos en cadena sin los internos (#521), respectivamente. No mezclar redes ni adivinar una red cuando no conste. Omitir redes sin información.
- Una serie: `{"since":"2026-12-01","days":{"2026-12-19":0,"2026-12-20":null}}`. Totales diarios, enteros no negativos. Cero explícito significa ninguna actividad. Día ausente o `null` significa sin dato, igual que en `workers/metricas-diarias.ts`. Un servicio caído devuelve su bloque en `null`, sin afectar los otros.

## Cómo leer el resultado

`metrics` trae inicio, alcance, valores diarios en el orden de `current`, total, total anterior y cambio relativo (0,5 significa +50 %). `null` indica que falta cobertura o no hay denominador positivo. No extrapolar. `groups` da los desgloses del período completo, `{}` si no hubo casos. `unknown` en origen significa que no llegó `from`. No sumar los orígenes de conexiones y sellos entre sí.

Oficial (`mainnet`) es la selección inicial. Conexiones por pestaña, sellos, sorteos y aperturas con referencia usan la red declarada. Las conexiones sin red y aperturas sin referencia se muestran aparte como generales, igual que visitas, listas y prácticas. `oficial_step` no lleva red y solo se emite en Oficial. No se muestra en Prueba.

`funnel` compara conteos del mismo período, no sigue personas. Puede superar el 100 %. Visitas y listas son generales, los demás pasos son de la red elegida. El sorteo del recorrido es `draw_confirmed`, no el pago del portero ni el total de la cadena.

`browserDays.daily` cuenta navegadores distintos **por día** (`nuevo`, `mes`, `semana`, `dia`). Su suma mide días de uso de navegadores, no únicos de 7, 30 o 90 días. Son navegadores, no personas. Dos dispositivos cuentan dos veces. Una ventana privada o borrar los datos puede contar otra vez. Safari puede borrar esos datos y quien pide no ser seguido no aparece.
