# Bolillas: prueba parcial y comparación a ciegas

[Pedido 72](https://github.com/nema1502/tinkazo/issues/72) · 15 de diciembre de 2026 (UTC). **No alcanza para encender Bolillas ni para decidir el motor.** Después de las auditorías se corrigieron el límite de premios y la presentación en oleadas. Siguen pendientes identidad en listas grandes, historia, rigor, emoción, física, rendimiento y la comparación humana.

## Colisiones después del recorte sobre `0ab86c51`

El estadio recorta cada etiqueta a 20 caracteres. Con el recorte real, las dos Florentinas quedaban como «Florentina …ernández» y el segundo Juan compartía «Juan (2)» con otra entrada escrita así. Fallaron seis pruebas. Al probar también la misma tilde escrita de dos maneras se reprodujo la pérdida del ordinal. Ahora Bolillas conserva las iniciales que distinguen, reserva las etiquetas ya recortadas y resuelve los choques restantes con la posición de lista. Si la marca ya está escrita, prueba la siguiente variante. No usa los ganadores para formar las etiquetas ni modifica la lista.

En Chromium local, Pixi y 3D mostraron «Florentina MF» y «Florentina VF» en celular claro y cinco etiquetas distintas en escritorio oscuro incluso con «Juan (2) #3» escrito a mano. Con grilla se conservó la etiqueta de la ganadora hasta antes del cartel. Evidencia en `docs/capturas/auditorias/bolillas-tanda/recorte-*`: primero se probaron 4, 5, 13 y 18 personas; después de normalizar las tildes, `recorte-nfc-*` con 4, 5 y 13, incluida «Rosa Á. (2)». Con 200 se probó la distinción del texto en Vitest, no la legibilidad en pantalla. No se repitió el auditor de identidad ni cambian sus resultados anteriores.

## Nombres de la grilla y del círculo sobre `4b8fb82f`

**Antes del ajuste.** Las dos escenas de 30 y 50 agotaron los 120 s oficiales. Una sonda aparte, con reloj de plan y más tiempo, llegó al cartel en 150,37 y 203,56 s reales, sin excepciones. Las capturas muestran 30 y 50 etiquetas distintas dentro de la pantalla. El auditor identificó 6/30 y 0/50: «Carlos C.» puede corresponder a «Carlos Choque» o a «Carlos Choque 2», y en «Carlos C. 2» la inicial intermedia no coincide con la palabra «Choque». No se cambió la grilla para satisfacer ese criterio.

**Problema del juego.** Al pasar al círculo se volvía a abreviar. «Ana Paz», «Ana Pérez» y otra «Ana Paz» daban tres «Ana P»; «Sol Vargas 10» y «Sol Vargas 11» daban dos «Sol V1». Fallaron ambas pruebas. Ahora el círculo conserva la etiqueta de la grilla y usa el nombre original para la cara. Sin grilla se mantienen las iniciales anteriores si no chocan. Si chocan se usa el mismo nivel compacto de `planNombres` que en la grilla. El cartel compartido sigue mostrando los nombres originales: no se añadió un ordinal al resultado.

**Después del ajuste, compilación nueva.** En Chromium, con la segunda Ana Paz ganadora, se leyeron «Ana Pa.», «Ana Pé.» y «Ana Pa. (2)» al inicio y solo «Ana Pa. (2)» antes del cartel (Pixi claro 390×844 con 3 personas y 3D oscuro 1280×720 con 13). El auditor oficial de identidad terminó **0/4, salida 1**: 8, 18, 30 y 50 agotaron 120 s cada uno, sin mediciones finales. En una sonda separada al segundo 1, el registro de identidad contó 8/8 y 18/18 con ganador, 6/30 y 0/50 sin ganador reconocido. No es una aprobación. Evidencia local en `docs/capturas/auditorias/bolillas-tanda/`: `diagnostico-*` y `grilla-*` anteriores; `nombres-*.png`, `nombres-*.json` e `identidad-nombres-4b8fb82f.log` posteriores.

## Tanda previa sobre `910845d6` (después de corregir los premios)

Con más de doce personas, una grilla de Pixi común a ambos motores presenta a todos en el orden de la lista. Las rayas aparecen al tiempo de cada oleada del plan. La grilla sustituye las fichas del círculo sin duplicarlas y se retira al entrar a la troya. No cambian los tiempos ni los tiros.

- **Regresión:** sin la grilla se presentaban solo 12 de 13, 18, 60 y 200. Con el cambio pasaron los cinco tamaños (incluido 12), con uno y tres premios. Las pruebas verifican los tachados antes y en cada oleada y la retirada de la grilla. No miden el tamaño de la letra.
- **Identidad en Chromium, Pixi 1280×720:** `node scripts/audit-identidad.mjs bolillas --gente 8,18 --base http://127.0.0.1:14772` sobre Vite local, 4/4 en 240 s. Se vieron 8/8 y **18/18** (antes 12/18), incluido el ganador desde el inicio y antes del cartel de los 35 s. Son abreviaturas: el auditor contó **cero nombres completos**. No se repitieron los casos de 30 y 50.
- **Capturas locales** en `docs/capturas/auditorias/bolillas-tanda/` (sin versionar, con `capturar.mjs`, `capturas.log` e `identidad.log`). Con 18, en 390×844 (Pixi claro, 3D oscuro) y 1280×720 (Pixi oscuro, 3D claro), se distinguen las fichas sin superposición a 1 s, seis tachados a 3,6 s y el círculo sin grilla a 5,6 s. En Pixi con 60 en escritorio se distinguen las filas; **con 200 en celular la letra es demasiado chica**. Presentar a todos no garantiza que todos se lean. Es una revisión de capturas con reloj controlado, no un veredicto humano ni una prueba en teléfono físico.

## Corrección de premios sobre `10b1917a`

La troya tiene doce lugares. Si alguien no ganó, hace falta reservar uno para la rival: caben once premios. Si ganan las doce personas, no hay rival ni eliminaciones. Cuando no caben, los lanzadores de Bolillas en 2D y 3D cancelan el horario pendiente y llaman una sola vez a `listo` sin montar el estadio. El sorteo muestra el resultado que ya tenía, sin cambiar el orden ni pasarle los premios a otro juego. La escena fija (`?pose=`) no muestra resultados porque su callback no hace nada. El plan puro rechaza el exceso si se lo invoca directamente. Los lanzadores verifican el límite antes de pedir el plan.

- **Regresión:** antes fallaron 15 de 51 pruebas de plan y lanzadores. Después pasaron las 177 pruebas de Bolillas y las 3337 afectadas, los tipos y la compilación. Incluye el límite de 11 con rival y el de 12 sin rival. El máximo del protocolo (300 premios) no cambia.
- **Chromium con Vite local:** se invocaron `bolillasPixi` y el lanzador de `lanzador3D()` con nombres sintéticos y ganadores en orden descendente. El callback pintó `htmlDeGanadores` en `#winner-cards`. En los dos motores, para 18 personas con 12, 13 y 18 premios, 200 con 150 y 200, y 300 con 300, se llamó una vez, no apareció el estadio y los textos de `.winner-name` coincidieron en cantidad y orden con todos los ganadores. Fueron 12 casos sin excepciones. Es una prueba de presentación, no un sorteo con red.

**Índices fuera de la lista.** En `a7345c17`, una llamada directa con 12 personas e índices `[1, 12]` sembraba 13 canicas. Con 3 y `[1, -1]`, sembraba 4. No se comprobó que el protocolo produzca esas entradas. El plan y ambos lanzadores ahora descartan los índices que no sean enteros de la lista antes de contar los premios. Se conserva el orden de los válidos. Si no queda ninguno, los lanzadores cierran sin montar la escena y el plan directo rechaza la entrada en vez de inventar al ganador de índice 0. Las nueve pruebas nuevas fallaron antes del ajuste y pasaron después (186 de Bolillas, 3346 afectadas).

Las dos pasadas de auditores que siguen son **anteriores a la corrección**. No se repitió la batería del juego después del cambio.

## Segunda pasada: `10b1917a`

Mismo entorno que en la primera pasada, con menor carga al empezar. Se quitó el corte externo de 190 s, no los límites internos de los auditores. Se ejecutaron en serie con `heavy` y `exclusive`, con puertos CDP propios de 19773 a 19784. Los registros y resúmenes individuales están en `docs/capturas/auditorias/bolillas-10b1917a/`, fuera de Git. No se armó un informe de batería.

| Auditor | Resultado | Evidencia |
| --- | --- | --- |
| `sound` | 1/1 · 51 s | 118 efectos en 39,1 s. Hueco máximo de 2,3 s. |
| `game` | 19/20 · 164 s | Coincidió el ganador de quicknet 34834866. Anunció los dos premios en el caso doble. Falló la tarjeta en inglés: apareció "Why is it called Tinkazo?" en vez de una historia del juego. |
| `identidad` | 3/6 · 453 s | Se vieron 8/8, 12/18 y 0/50 antes del cartel. Con 30 no terminó en 120 s. Con 50 tampoco se leyó el nombre ganador. |
| `nino` | Capturas 2/2 por motor | Sin `--json`, salida 0 en ambos motores. Seis imágenes por motor. No es un juicio de comprensión. |
| `legible` | 16/22 · 374 s | Pasaron las ocho comprobaciones de Bolillas en proyector y celular, claro y oscuro. Las seis fallas pertenecen al inicio de la herramienta (`figcaption` y `h2.puerta-t`). |
| `fisica` | 0/8 · 722 s | Espera `window.__fisica.done` durante 90 s por corrida. Bolillas no publica ese registro, por lo que tampoco pudo comparar las dos corridas de la misma semilla. No es una medición de los choques. |
| `rigor` | 27/34 · 1642 s | 16 cuadros/s, p95 de 89 ms. Saltar al 10, 50 y 90 % cerró en 13,7, 20,4 y 14,6 s. Fallaron también tema claro y las listas de 2 y 200. Dentro de rigor, pantalla pasó las tres comprobaciones a 1280 × 720. |
| `emocion` | 1/4 · 1006 s | No registró el golpe en la primera serie (0/16). En la serie de zoom sí hubo golpe (2/2), con 1,55× en vez de 1,60×. No pudo ubicar a quien gana para juzgar el encuadre. Pasó la variedad de arcos. El ritmo fue informativo: el silencio antes del golpe quedó fuera del intervalo en 3 de 4 semillas. |
| `delatores` | 1/1 · 670 s | Tras una muestra de 16, se completaron las 200 semillas predeterminadas con 8 personas. Sin delatores en las cuatro señales de posición. Sin datos de cámara. |

### ¿Faltan efectos o se frena el juego?

El auditor cuenta el tiempo real entre efectos, descontando cuánto dura cada nota. No mide silencio de la música. En una corrida aparte de `?demo=bolillas&lead=3&pace=normal&auditar=nino` se registraron las notas con los mismos ganchos de `audit-sound` y, en cada `requestAnimationFrame`, `performance.now()` en segundos, `window.__nino.t()` y la presencia de `#tres-canvas` (`timeline.json`). Hubo 118 notas y 1347 cuadros. En el hueco de 6,30 s desde el segundo 2,17, los 70 cuadros con reloj de juego abarcaron solo 0,89 s de plan, con hasta 665 ms entre cuadros. En otro hueco de 4,35 s el plan avanzó 1,46 s entre los 32 cuadros observados. El reloj del juego puede quedar muy atrás del real. No hay traza de la corrida original de 6,9 s para atribuirle una causa exacta ni se confirmó un defecto de las notas. No se cambió el sonido.

### Límites de la escena

Comprobaciones con el contexto de [`bolillas-plan.test.ts`](../src/games/pixi/bolillas-plan.test.ts), semilla 7. Para repetir las pruebas del juego: `pnpm exec vitest run bolillas --maxWorkers=2`.

- **Oleadas.** Las fichas iniciales y las personas que salen en oleadas son conjuntos separados y juntos cubren las listas de 18, 60 y 200. Con 18 y ganador de índice 0, las seis bajas son 10, 3, 1, 8, 5 y 11. `fichasDe` solo da nombres del círculo, no de esas seis personas. Esto explica por qué contar fichas no basta para aprobar identidad.
- **Premios.** Para reproducir el límite, usar `planBolillas(contexto(18, Array.from({ length: cantidad }, (_, i) => i)))` con 11, 12 y 13. Con 11 se respetan los premios y queda sitio para la rival. Con 12 el plan suma la rival y siembra **13 canicas** pese a `CANICAS_MAX = 12`. Con 13 conserva solo los primeros 12 premios y el índice 12 sale en una oleada. Es un fallo de representación, no un cambio del resultado del protocolo. Es el caso que motivó la corrección de arriba.
- **Último impacto.** Para 2, 3, 8, 12, 13, 18, 60 y 200 personas, `elegirToma` sigue en la persecución al segundo impacto del último turno. Cuando la ganadora se acerca a la tiza ya se usa la toma de tensión. Esto no certifica el zoom ni la posición en la pantalla final.

## Primera pasada: `5c12d7f4`

Se usó la salida de `pnpm exec vite build` con Vite preview en `http://127.0.0.1:14772`, Node 24.22.1 y Chromium con WebGL por software. Se ejecutó un auditor por vez con `heavy` y `exclusive`, sin cambiar el motor predeterminado de cada auditor. Para repetir, con `base` apuntando al servidor local y `dir` a una carpeta nueva, usar por cada fila `CDP_PORT=19773 node scripts/audit-<nombre>.mjs bolillas --base "$base" --out "$dir/<nombre>" --json`, cambiando el puerto por uno libre. El límite externo fue de 190 segundos por proceso.

| Auditor | Resultado observado |
| --- | --- |
| `game` | Corte a los 190 s, sin 20/20. En la ronda quicknet 34834328 coincidieron el nombre del protocolo y el de pantalla, se verificó la prueba y se detectó el botón oculto. La tarjeta citó la entrada de ASALE sobre *tincazo*, no una fuente de Bolillas. |
| `identidad` | Con 8 personas no llegó al ganador en 120 s. Corte externo antes del resumen. No hay porcentajes de nombres legibles. |
| `fisica` | Las semillas 1 y 2 no terminaron en 90 s cada una. Corte externo antes del resumen. |
| `emocion`, `rigor` | Ambos llegaron al límite externo sin resumen. No hay veredicto sobre el último golpe ni sobre pantalla. |
| `sound` | Salida 1, 0/1. Detectó 6,9 s de silencio en el segundo 32,5. Repetir en un equipo con aceleración gráfica antes de atribuir la causa al juego. |
| `mezcla` | Salida 0, 5/5. Pico de −8,1 dBTP, sin recorte. No informó cifra para el golpe. No sustituye la escucha. |

Los cortes no prueban defectos de la escena ni cuentan como aprobaciones. La segunda pasada amplía estas mediciones, sin completar la [boleta](juegos.md).

## Rendimiento

`medir-3d` comprobó el motor al principio y al final. Celular emulado de 390 × 844, densidad 2, tema oscuro, CPU frenada cuatro veces. Una muestra de diez segundos desde el segundo seis por caso, sin descartes. No es un teléfono físico ni la mejor de cuatro corridas.

| Personas | 2D: cuadros/s · p95 | 3D: cuadros/s · p95 |
| ---: | ---: | ---: |
| 18 | 16,3 · 133 ms | 13,5 · 133 ms |
| 60 | 24,5 · 67 ms | 5,8 · 517 ms |

Ambos comandos salieron con 1 (0/2 cada uno). Se necesitan al menos 30 cuadros/s y un p95 de hasta 70 ms. Repetir con los intentos normales antes de decidir.

```sh
CDP_PORT=19780 node scripts/medir-3d.mjs --base "$base" --juegos bolillas --motor pixi --vistas celular --n 18,60 --intentos 1
CDP_PORT=19781 node scripts/medir-3d.mjs --base "$base" --juegos bolillas --motor 3d --vistas celular --n 18,60 --intentos 1
```

## Material para quien coordina la comparación

Los registros, los dos resúmenes de audio, las cuatro mediciones y las imágenes quedaron localmente en `docs/capturas/auditorias/bolillas-5c12d7f4/`. Git ignora esa carpeta. No hay un informe de batería completa. Para regenerar las imágenes:

```sh
CDP_PORT=19782 node scripts/audit-nino.mjs bolillas --base "$base" --motor pixi --personas 18 --semillas 1 --tamanos 390 --out "$dir/nino-pixi"
CDP_PORT=19783 node scripts/audit-nino.mjs bolillas --base "$base" --motor 3d --personas 18 --semillas 1 --tamanos 390 --out "$dir/nino-3d"
```

En la primera pasada se agregó `--json` a estos comandos. Guardaron seis imágenes cada uno (tema claro, sin subtítulos) y **ambos salieron con 1** al emitir el JSON: `TypeError: Cannot read properties of undefined (reading 'map')` en `scripts/lib/resumen.mjs:43`. No se ejecutó `--juzgar`. Las fotos y tiras coinciden en lista, ganador y tiempos de juego: 7,43 s, 17,84 s y 30,72 s. En las fotos del 25 % se lee que quedan 11 de 18, pero no se ven nombres junto a las canicas en ninguna versión.

Para preparar los dos juegos de imágenes sin revelar el motor, ejecutar desde la raíz con `dir` apuntando a los resultados. Usar una carpeta sin una comparación anterior. Entregar solo `pares/`, nunca la clave, las carpetas originales ni este informe.

```sh
node --input-type=module - "$dir" <<'JS'
import { randomInt } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { deepStrictEqual, strictEqual } from 'node:assert'
const dir = process.argv[2]
const motores = ['pixi', '3d']
if (randomInt(2)) motores.reverse()
const [a, b] = motores.map(m => JSON.parse(readFileSync(`${dir}/nino-${m}/oculto/verdad.json`, 'utf8')).capturas)
strictEqual(Object.keys(a).length, 6)
for (const [id, toma] of Object.entries(a)) {
  for (const campo of ['nombres', 'ganadores', 't', 'punto', 'imagen']) deepStrictEqual(toma[campo], b[id][campo])
}
mkdirSync(`${dir}/pares`)
writeFileSync(`${dir}/clave.txt`, `A: ${motores[0]}\nB: ${motores[1]}\n`, { flag: 'wx' })
for (const [id, toma] of Object.entries(a)) {
  motores.forEach((m, i) => copyFileSync(`${dir}/nino-${m}/capturas/${id}.png`, `${dir}/pares/${i ? 'B' : 'A'}-${toma.punto}-${toma.imagen}.png`))
}
JS
```

Mostrar primero las fotos y luego las tiras en orden `p25`, `p60`, `fin`. Alternar cuál versión se muestra primero. Para evaluar movimiento y ritmo, repetir con las escenas completas en el mismo equipo, sin mostrar la dirección ni los controles. Usar `?pose=bolillas&n=18&pace=normal&theme=light&motor=pixi` y cambiar solo `motor` a `3d`. Para igualar las capturas agregar a ambas direcciones `&semilla=HEX&ganador=HEX`, reemplazando `HEX` por el SHA-256 hexadecimal de `semilla-nino-1` sin salto de línea. Confirmar en privado que solo la versión 3D dibuja `#tres-canvas` y descartar el par si hubo un cambio de motor. Repetir en proyector y con 60 personas. Las tiras no bastan para evaluar la fluidez.

### Ficha para copiar antes de revelar la clave

| Pantalla y cantidad | Versión | ¿Cuántas quedan y quién salió? | ¿Se lee el nombre? | ¿Se entiende el último golpe y quién gana? | ¿Hubo saltos? |
| --- | --- | --- | --- | --- | --- |
| | A | | | | |
| | B | | | | |

Preferencia (A, B, empate o no se puede decidir): ____ · Motivo y momento: ____
