# Tiempos por página (Refs #1007)

Apagado. Ninguna página llama a `measure` de `src/tiempos.ts`. No hay envío, persistencia ni cambios en el contador público. Las pruebas usan datos sintéticos, no describen el sitio en uso.

Una futura integración llamaría una vez por navegación, al abrir, con categorías fijas y un receptor local. Las reglas son las de las visitas (`puedeContar` de `src/no-contar.ts`), se miran al empezar y al cerrar, y quedan afuera también los marcos y las páginas ocultas o en precarga. Las páginas son las de `PAGINAS` en `workers/enlaces/src/conteo.ts`, las mismas de las visitas.

- `ready()` cuando se habilita la primera acción útil, desde el inicio de la navegación. `touch()` al tocar devuelve la función que se llama cuando se ve la respuesta. Solo cuenta la primera respuesta completada.
- Al ocultar o salir, una sola vez: último LCP, INP y mayor suma de CLS en ventanas de menos de cinco segundos con pausas menores a un segundo, sin cambios tras una entrada reciente.
- INP usa la duración máxima por interacción y descarta la más lenta por cada 50. Sin contador nativo solo cuenta interacciones observadas. El navegador puede omitir eventos rápidos incluso con el umbral mínimo de 16 ms. Si falta el valor buscado, queda sin dato. Los números de interacción se usan solo en memoria para agrupar y se descartan al cerrar.

`report` en `src/tiempos-informe.ts` recibe totales de visitas y errores de la misma página y período y frecuencias por categoría y valor (`count`). Une las frecuencias de celulares antes de tomar la posición ⌈0,75 × cantidad⌉ de cada medida. No promedia percentiles ni cruza visitas individuales. Con menos de 30 mediciones de celulares la medida queda sin dato (`null`). Sin observador de CLS también, con observador y sin movimientos vale cero.

Ejemplo de informe privado sintético (p75 de celulares, tiempos en ms):

| Página | Visitas | Errores | LCP | INP | CLS | Primera acción útil | Respuesta visible |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| vivo | 120 | 2 | 2100 | sin dato | 0 | 900 | 180 |

Metas: LCP ≤ 2500 ms, INP ≤ 200 ms y CLS ≤ 0,1.

El informe lo ve solo el equipo. Para medir en uso real falta decirlo en los Términos con su fecha, acordar la clasificación de aparato y las marcas por página, y definir con servicios la agregación, la retención y el acceso privado junto con visitas (#855) y errores (#525). No hay conexión a esas fuentes.
