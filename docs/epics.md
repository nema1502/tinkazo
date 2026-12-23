---
stepsCompleted: [1, 2, 3, 4]
inputDocuments: ['docs/prd.md', 'docs/architecture.md', 'docs/protocolo.md']
status: approved-draft
updated: 2026-09-16
---

# Tinkazo - Épicas e historias

## Resumen

Descomposición del [PRD](prd.md) y la [Arquitectura](architecture.md) en historias implementables por una sesión de desarrollo cada una. Cada épica entrega valor por sí sola y habilita las siguientes sin depender de ellas. El estado se marca en el título de cada historia: **hecho**, **en curso** o sin marca (pendiente).

## Inventario de requisitos

### Funcionales

FR-1 Pegar lista · FR-2 Subir CSV · FR-3 Umbral mínimo · FR-4 Conectar wallet · FR-5 Sellar · FR-6 Estado del sello · FR-7 Solo el organizador sella · FR-8 Texto del sorteo · FR-9 Obtener la ronda · FR-10 Sortear en el contrato · FR-11 Selección determinista · FR-12 Sorteo sin permiso · FR-13 Múltiples ganadores · FR-14 Carrera de llamas · FR-15 Ruleta · FR-16 Revelación · FR-17 Comprobante · FR-18 Página de verificación · FR-19 Veredicto · FR-20 Enlaces externos · FR-21 Recomputar a mano · FR-22 Sorteo sin anclaje · FR-23 Actualizar a anclaje (no) · FR-24 ES/EN · FR-25 Tema claro/oscuro.

### No funcionales

NFR-1 Determinismo verificable · NFR-2 Sin servidor para sortear · NFR-3 Costo < 0,1 XLM · NFR-4 Sin secretos en el repo · NFR-5 < 90 s de sello a show · NFR-6 Solo el hash en la cadena · NFR-7 Testnet y mainnet por configuración.

### Adicionales (arquitectura)

A-1 Vectores cruzados Rust/TS en `docs/vectors.json` · A-2 Adaptador de wallet intercambiable · A-3 Direcciones de contrato en `deployments.ts` + `deployments.md` · A-4 CI con `cargo test`, build WASM, `pnpm test` y `pnpm build` · A-5 Contrato inmutable · A-6 Toda cadena visible en ES y EN.

### Mapa de cobertura

| FR | Épica |
|---|---|
| FR-1, FR-2, FR-3 | 2 |
| FR-4, FR-5, FR-6, FR-8 | 3 |
| FR-7, FR-10, FR-11, FR-12, FR-13 | 1 (contrato) y 3 (interfaz) |
| FR-9 | 2 (modo libre) y 3 (anclaje) |
| FR-14, FR-15, FR-16 | 2 |
| FR-17, FR-18, FR-19, FR-20, FR-21 | 4 |
| FR-22, FR-23 | 2 |
| FR-24, FR-25 | 2 (y regla A-6 en todas) |
| FR-26 | 7 |
| FR-27 | 9 |
| FR-28 | 8 |
| FR-29 | 2 (la lista canónica no cambia: la columna se elige antes) |
| NFR-3, NFR-7 | 1 y 5 |
| D-07 (Pollar) | 6 |

## Lista de épicas

### Épica 1: Contrato de sorteos verificables
El organizador compromete una lista y cualquiera finaliza el sorteo con la firma del faro, verificada en la cadena. **FRs:** 7, 10, 11, 12, 13. NFR-1, 3, 7.

### Épica 2: Sitio con protocolo v2 y modo libre verificable: hecha
El sitio pasó a Vite con pnpm, adoptó quicknet y el protocolo v2, verifica la firma del faro en el navegador y emite comprobantes. **FRs:** 1, 2, 3, 9, 11, 14, 15, 16, 22, 23, 24, 25. NFR-2.

### Épica 3: Anclaje en Stellar desde la interfaz: hecha
El organizador conecta su wallet, sella y sortea en el contrato desde la pantalla, con cuenta regresiva, costo a la vista antes de firmar y show. **FRs:** 4, 5, 6, 7, 8, 9, 10, 12, 13. NFR-5, 6.

### Épica 4: Verificación pública: hecha
Cualquiera abre el comprobante, ve el sello y el registro leídos de la cadena y obtiene un veredicto recomputado en su navegador, y puede finalizar un sorteo que quedó pendiente. **FRs:** 17, 18, 19, 20, 21.

### Épica 5: Lanzamiento a mainnet
Contrato en mainnet con checklist de despliegue, documentación final y distribución en el ecosistema. NFR-3, 7.

### Épica 7: Catálogo de juegos: ocho juegos, todos aprobados por los tres auditores
El show es lo único que se personaliza y lo que hace que una comunidad elija Tinkazo sobre una ruleta cualquiera. Cada juego nuevo pasa el auditor de `docs/juegos.md` antes de entrar.

### Épica 8: Que el juego enseñe: hecha
Después del ganador aparece una tarjeta que contesta la pregunta que el juego deja picando, con fuente primaria. Es lo que convierte un sorteo en un minuto de divulgación sobre Stellar, sin frenar nada.

### Épica 9: El narrador habla: hecha
La voz usa la API del navegador, elige una voz en español de verdad instalada y sube el ritmo con la tensión. Sin voz en la máquina, el sorteo funciona igual.

### Épica 6: Entrar con Google sin instalar nada: hecha, el login ya se probó con una cuenta real
El organizador entra con Google y sella sin instalar wallet. Decisión D-07. El relayer resultó innecesario: la cuenta custodial de Pollar firma y envía la invocación por su cuenta.

---

## Épica 1: Contrato de sorteos verificables

Un contrato Soroban inmutable que guarda sellos y registros, verifica la firma BLS de quicknet y selecciona ganadores de forma determinista.

### Historia 1.1: Sellar una lista: hecho

Como organizador,
quiero comprometer el hash de mi lista, la cantidad de entradas, los ganadores y una ronda futura,
para que nadie (ni yo) pueda cambiar la lista después de conocer la semilla.

**Criterios de aceptación:**

**Dado** un organizador que autoriza la llamada
**Cuando** llama `seal` con `count ≥ 2`, `1 ≤ num_winners ≤ min(count, 300)`, `meta ≤ 160` y una ronda cuyo `round_time` está entre 30 s y 30 días después del ledger
**Entonces** el contrato guarda el `Raffle` con `status = Sealed`, `sealed_at` y `sealed_ledger`, devuelve un `id` secuencial desde 1 y emite `sealed`
**Y** rechaza con `TooFewEntries`, `BadWinnerCount`, `MetaTooLong`, `RoundTooSoon` o `RoundTooFar` cada violación
**Y** la autorización del organizador es obligatoria.

### Historia 1.2: Registrar el resultado con la firma de quicknet verificada: hecho

Como participante,
quiero que el contrato solo acepte la firma auténtica de la ronda comprometida y derive de ella los ganadores,
para que el resultado no dependa de confiar en el organizador ni en Tinkazo.

**Criterios de aceptación:**

**Dado** un sorteo sellado y `ledger_ts ≥ round_time(round)`
**Cuando** cualquiera llama `draw(id, firma G1 de 96 bytes)`
**Entonces** el contrato verifica `e(sig, G2) = e(H(sha256(be64 round)), PK_quicknet)` y, si falla, devuelve `InvalidSignature`
**Y** si verifica, comprime la firma, calcula `randomness = sha256(sig48)` igual al de drand, ejecuta la selección del protocolo §5 y guarda el `Draw` con `status = Drawn`, emitiendo `drawn`
**Y** rechaza `RoundNotReady` antes de tiempo, `AlreadyDrawn` en una segunda llamada y `NotFound` para ids inexistentes
**Y** el test usa la ronda real 32254977 y reproduce los índices de `docs/vectors.json`.

### Historia 1.3: Consultas, TTL y utilidades: hecho

Como verificador,
quiero leer el sello y el registro por id, renovar su vigencia y calcular rondas,
para poder auditar meses después sin depender de Tinkazo.

**Criterios de aceptación:**

**Dado** un sorteo existente
**Cuando** llamo `get_raffle`, `get_draw`, `next_id`, `extend`, `round_at` o `round_time`
**Entonces** obtengo los datos sin autorización, `extend` renueva el TTL de sorteo y registro y devuelve `NotFound` si el id no existe
**Y** los TTL se extienden a 120 días cuando bajan de 60 en cada escritura.

### Historia 1.4: Desplegar en testnet y medir: hecho

Resultado (2026-09-16): contrato `CD2SSHBU…RENH` en testnet; sorteo real `id=1` contra la ronda 32255926 con `seal` (0,099 XLM), `draw` (0,083 XLM) y `extend` (15,15 XLM por la renta del código). La primera versión desplegada cobraba la renta del código dentro de `seal`; se corrigió y redesplegó el mismo día. Detalle en [deployments.md](deployments.md).

Como equipo,
quiero el contrato desplegado en testnet con un sorteo real ejecutado por CLI y su costo medido,
para validar NFR-3 y tener una dirección estable para el frontend.

**Criterios de aceptación:**

**Dado** el WASM compilado con `stellar contract build`
**Cuando** ejecuto `scripts/deploy.sh testnet` con una identidad de la CLI que no está en el repo
**Entonces** el script despliega, imprime la dirección `C…` y agrega a `docs/deployments.md` fecha, red, dirección, hash del WASM, commit y cuenta de despliegue
**Y** un `seal` y un `draw` reales contra una ronda futura de quicknet terminan en éxito y quedan documentados con sus hashes de transacción
**Y** `stellar contract invoke --send=no` reporta el costo de `draw`; si el fee de `seal + draw` supera 0,1 XLM equivalente, se abre la brecha del plan B de D-02
**Y** la dirección se agrega a `src/stellar/deployments.ts` (o a un JSON provisional si la épica 2 no empezó).

### Historia 1.5: Integración continua del contrato: hecho (primera corrida en verde)

Como mantenedor,
quiero que cada push ejecute los tests y compile el WASM,
para que una regresión en la matemática no llegue a `main` sin aviso.

**Criterios de aceptación:**

**Dado** un push o pull request
**Cuando** corre `.github/workflows/ci.yml`
**Entonces** `cargo test --workspace` y `cargo build --release --target wasm32v1-none` pasan y el tamaño del WASM queda en el log.

---

## Épica 2: Sitio con protocolo v2 y modo libre verificable

### Historia 2.1: Migrar el sitio a Vite, TypeScript y pnpm con paridad visual: hecho

Resultado (2026-09-16): `index.html` es la entrada de Vite 8; el CSS vive en `src/styles.css` y el JavaScript en módulos TypeScript 7 (`src/i18n.ts`, `src/state.ts`, `src/ui/*`, `src/games/*`, `src/protocol/legacy-v1.ts`). Clerk retirado. Verificado con Chrome headless: idioma por URL, demo de ruleta y de carrera con drand real, tema oscuro. El algoritmo sigue siendo el v1 hasta la historia 2.2.

Como organizadora,
quiero que Tinkazo siga viéndose y funcionando igual mientras el código pasa a módulos,
para no perder lo que ya funciona en producción.

**Criterios de aceptación:**

**Dado** el `index.html` actual
**Cuando** se crea `package.json` (pnpm), `vite.config.ts`, `tsconfig.json`, `vercel.json` y el JS inline se mueve a `src/` (juegos, i18n, UI) en TypeScript
**Entonces** `pnpm dev` sirve el sitio, `pnpm build` genera `dist/` y Vercel despliega desde el repo
**Y** las capturas de referencia (landing, ruleta, estadio, modo oscuro, EN) se reproducen sin diferencias visibles
**Y** Clerk se retira del HTML y del flujo de sellado (D-06) y la decisión queda anotada en el commit.

### Historia 2.2: Protocolo v2 en TypeScript con vectores cruzados

Como verificador,
quiero que el navegador calcule la lista canónica y la selección exactamente como el contrato,
para que ambos lleguen al mismo ganador.

**Criterios de aceptación:**

**Dado** `docs/vectors.json`
**Cuando** corren los tests de `canonical.ts` y `select.ts` con Vitest
**Entonces** `listHash(SAMPLE)` es `32e2099c…21ef` y `select` reproduce todos los casos del archivo
**Y** la normalización sigue el protocolo §1 (recorte, longitud ≥ 2, duplicados exactos fuera, orden de entrada).

### Historia 2.3: Quicknet en el navegador y modo libre verificable: hecho

Resultado (2026-09-16): el sello elige `targetRound(now + 45 s)`, el botón de sortear muestra la cuenta regresiva, `draw` obtiene la firma rotando relays, la verifica con `@noble/curves` y selecciona con el protocolo v2; el resumen y la prueba muestran ronda, firma verificada, `list_hash` e índices. `?lead=N` acorta la espera en demos. Verificado con `scripts/smoke.mjs` (Chrome headless vía DevTools) contra rondas reales. El texto "sin anclaje en Stellar" y el comprobante llegan con la 2.4.

Como organizadora sin wallet,
quiero sortear con una ronda futura de quicknet cuya firma el navegador verifica,
para que el modo libre también sea honesto.

**Criterios de aceptación:**

**Dado** una lista sellada localmente
**Cuando** pulso "Sortear"
**Entonces** la app elige la ronda `round_at(now + 45 s)`, muestra la cuenta regresiva, obtiene la firma rotando relays con reintentos, la verifica con `@noble/curves` contra la clave de quicknet y solo entonces ejecuta la selección y el show
**Y** una firma inválida o un relay caído producen mensajes claros en ES/EN y permiten reintentar sin perder el sello
**Y** el resumen indica "sin anclaje en Stellar".

### Historia 2.4: Comprobante: hecho

Resultado (2026-09-20): `src/protocol/proof.ts` arma el comprobante y lo comprime con deflate a base64url. Va en el fragmento de la URL, que no viaja al servidor: los nombres nunca salen del navegador de quien abre el enlace. Un sorteo de 18 nombres da un enlace de 500 caracteres. El QR y los avisos al ganador apuntan ahí.

Como participante,
quiero un enlace o archivo que contenga todo lo necesario para recomputar,
para verificar en mi celular sin pedirle nada al organizador.

**Criterios de aceptación:**

**Dado** un sorteo terminado (modo libre)
**Cuando** pulso "Compartir comprobante"
**Entonces** obtengo un enlace a `verificar.html#…` con red (`libre`), lista canónica comprimida (deflate + base64url), ronda y firma, y un botón para descargar el JSON equivalente
**Y** el QR de pantalla apunta a ese enlace.

---

## Épica 3: Anclaje en Stellar desde la interfaz

### Historia 3.1: Conectar wallet y detectar red: hecho

Resultado (2026-09-19): el botón "Conectar wallet" de la cabecera abre un selector con Varial, que entonces se llamaba Freighter (con enlace de instalación si no está) y la cuenta de prueba. Al conectar se muestra la red, la dirección abreviada enlazada al explorador y el botón de salir; si la wallet está en otra red aparece el aviso y el anclaje queda bloqueado. El SDK de Stellar se carga con `import()` recién al abrir el selector, así que quien solo sortea en modo libre no descarga esos 500 KB.

Como organizadora,
quiero conectar mi wallet y ver mi dirección y la red,
para sellar con mi identidad.

**Criterios de aceptación:**

**Dado** Stellar Wallets Kit inicializado con la red de `VITE_STELLAR_NETWORK`
**Cuando** pulso "Conectar wallet"
**Entonces** elijo una wallet del modal, veo mi dirección abreviada y la red
**Y** si la wallet está en otra red, veo el aviso y el botón "Sellar en Stellar" queda deshabilitado
**Y** sin wallet instalada, veo el enlace de instalación y el modo libre sigue disponible.

### Historia 3.2: Sellar en Stellar: hecho

Resultado (2026-09-19): el botón pasa a "Sellar en Stellar" con wallet conectada, firma la transacción y muestra cada paso con el enlace al explorador. El margen hasta la ronda se fuerza a 45 s al anclar, porque por debajo de 30 el contrato rechaza el sello.

Como organizadora,
quiero firmar una transacción que registre el sello en el contrato,
para que la lista quede comprometida con timestamp público.

**Criterios de aceptación:**

**Dado** una lista válida, ganadores elegidos y wallet conectada
**Cuando** pulso "Sellar en Stellar"
**Entonces** la app calcula `list_hash`, `count`, la ronda `round_at(now + 45 s)`, construye `seal` con `contract.Client`, simula, pide firma y envía
**Y** al confirmarse muestra `id`, hash, ronda, hora del ledger, enlace a stellar.expert y bloquea lista y premio
**Y** un rechazo de la wallet, falta de XLM o un error del contrato (por código) se muestran en ES/EN sin dejar la pantalla en estado intermedio.

### Historia 3.3: Sortear en Stellar y revelar desde el registro: hecho

Resultado (2026-09-19): `draw` va al contrato, el show usa los índices registrados y, si otro finalizó antes, se lee el registro en vez de fallar. Probado de punta a punta en el navegador con la cuenta de prueba: sorteo #4 en testnet.

Como organizadora,
quiero que al llegar la ronda la app finalice el sorteo en el contrato y el show use el resultado registrado,
para que lo que se ve en pantalla sea exactamente lo que dice la cadena.

**Criterios de aceptación:**

**Dado** un sorteo sellado y la cuenta regresiva en cero
**Cuando** pulso "Sortear"
**Entonces** la app obtiene la firma de la ronda, la descomprime a 96 bytes, llama `draw` (sin autorización), espera confirmación y lee el `Draw`
**Y** el show (carrera o ruleta) se siembra con `randomness` del registro y termina en los índices del registro
**Y** si el sorteo ya fue finalizado por otra persona, la app lo detecta (`AlreadyDrawn`) y pasa directo al show
**Y** al recargar la página con un sello pendiente, la app ofrece reanudar el sorteo por `id`.

### Historia 3.5: Cuenta invitada en testnet: hecho

Resultado (2026-09-19): el navegador genera el par de llaves, lo fondea con friendbot y lo guarda solo en ese dispositivo. Solo se ofrece en testnet. Falta exponer el exportar y borrar la llave en la interfaz.

Como organizadora que quiere probar sin instalar nada,
quiero que Tinkazo me cree una cuenta de Stellar en testnet con un clic,
para sellar y sortear anclado sin wallet ni XLM propios.

**Criterios de aceptación:**

**Dado** la red configurada en testnet y ninguna wallet conectada
**Cuando** pulso "Probar sin wallet"
**Entonces** el navegador genera un par de llaves, lo fondea con friendbot, lo guarda solo en este dispositivo y lo expone por el mismo adaptador de wallet que Varial
**Y** la interfaz deja claro que es una cuenta de prueba de testnet, ofrece exportar o borrar la llave y no aparece cuando la red configurada es mainnet
**Y** `seal` y `draw` funcionan igual que con una wallet externa.

Justificación: mientras el proyecto viva en testnet, esta es la forma más rápida de demostrar el anclaje a cualquier comunidad. Se decidió el 2026-09-16 como alternativa gratuita a Pollar para esta etapa.

### Historia 3.4: Errores y estados de transacción: hecho

Resultado (2026-09-20): los nueve errores del contrato, más los de wallet, fondos y red, se traducen a mensajes que dicen qué hacer. El costo sale de la simulación y se muestra en el paso de firma, antes de que el organizador apruebe nada.

Cambio (2026-10-19): con una cuenta de Pollar (Google o correo) el costo no se muestra y no hay pantalla de fondos, porque la comisión puede pagarla la app y quien entra solo quiere sortear; si hace falta ayuda, sellar la pide solo (ver D-16 en `docs/architecture.md`). Con Varial y con la cuenta de prueba sigue como estaba.

Como organizadora,
quiero mensajes claros y un estado visible en cada paso,
para saber qué pasó y qué hacer.

**Criterios de aceptación:**

**Dado** cualquier transacción
**Cuando** se construye, simula, firma, envía y confirma
**Entonces** la UI muestra el paso actual, evita doble envío y muestra el hash apenas existe
**Y** los errores de contrato (1 a 9), de red (RPC caído, timeout), de wallet (rechazo, red equivocada, sin fondos) y de drand tienen mensajes propios en ES/EN
**Y** el costo estimado de la simulación se muestra antes de firmar.

---

## Épica 4: Verificación pública

### Historia 4.1: Página de verificación: hecho

Resultado (2026-09-20): `verificar.html` lee el comprobante, rehace el sorteo y da un veredicto. Sin wallet y sin servidor.

Como verificador,
quiero abrir un comprobante y ver el sello, el registro, la ronda y la lista,
para juzgar por mí mismo.

**Criterios de aceptación:**

**Dado** un enlace `verificar.html#…` con red, contrato, id y lista
**Cuando** lo abro sin wallet
**Entonces** la página lee `get_raffle` y `get_draw` por RPC, obtiene la ronda de drand y muestra los cuatro bloques con sus valores
**Y** funciona también para comprobantes de modo libre (sin contrato).

### Historia 4.2: Veredicto y finalización: hecho

Resultado (2026-09-20): **tres veredictos, no dos.** Verde solo cuando el contrato atestigua la huella de la lista. Amarillo en modo libre, donde la cuenta cierra pero nadie garantiza que esa fuera la lista original, porque el comprobante trae lista y firma juntas. Rojo cuando algo no cuadra. Probado: lista manipulada sobre un sorteo anclado da rojo con el motivo exacto. Ese amarillo es justo lo que compra anclar.

La finalización también está: si el sorteo quedó sellado sin sortear y la ronda ya existe, la página ofrece cerrarlo. Como `draw` no pide permiso a nadie, lo puede hacer cualquiera que abra el comprobante, y el resultado es el mismo porque lo fija la ronda del faro. Probado de punta a punta: sorteo #5 sellado y abandonado a propósito, cerrado desde la verificación por una cuenta que el navegador armó en el momento.

Como participante,
quiero un veredicto claro y la posibilidad de finalizar un sorteo pendiente,
para no depender de que el organizador vuelva a la app.

**Criterios de aceptación:**

**Dado** la página cargada
**Cuando** pulso "Recomputar aquí"
**Entonces** el navegador recomputa `list_hash`, verifica la firma BLS, ejecuta la selección y compara con el registro, y muestra verde solo si todo coincide o rojo con el paso que falló
**Y** si el sorteo está sellado pero sin registro y la ronda ya existe, la página ofrece "Finalizar" (llamada `draw` con cualquier wallet).

### Historia 4.3: Recomputar a mano y enlaces: hecho

Resultado (2026-09-20): la página imprime los cuatro pasos del protocolo con los valores concretos del sorteo, listos para pegar en una terminal, y enlaza al contrato y a la ronda de drand.

Como auditora técnica,
quiero los pasos del protocolo con los valores concretos de este sorteo,
para rehacerlos con mis herramientas.

**Criterios de aceptación:**

**Dado** la página cargada
**Cuando** abro "Cómo recomputar"
**Entonces** veo los pasos de protocolo §7 con los valores reales (hash, ronda, firma, semilla, índices) y enlaces al contrato y transacciones en stellar.expert y a la ronda en drand.

---

## Épica 5: Lanzamiento a mainnet

### Historia 5.1: Despliegue a mainnet con checklist

Como equipo,
quiero pasar la comprobación previa (`pnpm preflight:mainnet`) y desplegar,
para lanzar sin sorpresas.

**Criterios de aceptación:**

**Dado** el contrato validado en testnet
**Cuando** completo la puerta 1 (tests, auth, TTL, sin `unwrap` en rutas de usuario, decisión de inmutabilidad documentada, custodia de la cuenta de despliegue)
**Entonces** despliego con `scripts/deploy.sh mainnet`, registro dirección, hash y commit en `deployments.md`, verifico en stellar.expert y actualizo `deployments.json`
**Y** el sitio en producción apunta a mainnet por configuración.

Avance (2026-09-20): `pnpm preflight:mainnet --account G…` comprueba de una vez todo lo que se puede comprobar **sin gastar un centavo**: los tests del contrato y del protocolo, el tamaño del WASM, que el `.gitignore` cubra lo sensible, que no se haya colado ninguna semilla en el repositorio, que los cuatro relays de drand respondan, que el RPC de mainnet esté vivo y que la red soporte BLS12-381, y que la cuenta exista y tenga saldo.

Estado hoy: todo en verde menos una cosa. **La cuenta `GB3OND7F…` no existe en mainnet**, o sea que nunca se fondeó. Hacen falta unos 70 XLM para desplegar y cubrir el primer año de alquiler con colchón. Ese es el único bloqueo de la épica 5.

### Historia 5.2: Documentación y README finales

Como comunidad interesada,
quiero entender qué es Tinkazo, cómo usarlo y cómo verificar,
para adoptarlo o auditarlo.

**Criterios de aceptación:**

**Dado** el producto en mainnet
**Cuando** leo el README
**Entonces** encuentro qué es, cómo sortear, cómo verificar, direcciones de contrato, capturas actualizadas y cómo contribuir, con el resumen en inglés.

### Historia 5.3: Distribución en el ecosistema

Como autor,
quiero listar Tinkazo donde la comunidad de Stellar lo encuentre,
para conseguir usuarios.

**Criterios de aceptación:**

**Dado** el lanzamiento
**Cuando** lo lanzo
**Entonces** hay PR a `lumenloop/stellar-ecosystem-db`, y un anuncio con enlace a stellar.expert.

---

## Épica 6: Entrar con Google sin wallet ni XLM (v1.1)

### Historia 6.1: App de Pollar configurada: hecho (testnet)

Como equipo,
quiero una app de Pollar en testnet con key publicable, dominios y wallet fondeada,
para prototipar el login social.

**Criterios de aceptación:**

**Dado** la cuenta de Pollar del autor
**Cuando** se crea la app "Tinkazo" (vía MCP con el PAT local)
**Entonces** existe la key `pub_testnet_…` en `.env.local` (fuera del repo), los orígenes `https://tinkazo.app`, `https://tinkazo.vercel.app` y `localhost` están permitidos y la wallet de la app está fondeada
**Y** tras la historia 1.4, el contrato y la función `seal` se agregan a Treasury → Auth Policy.

### Historia 6.2: Login con Google en el sitio: hecho, sin verificar de punta a punta

Resultado (2026-09-20): el selector de cuenta ofrece "Entrar con Google". `src/stellar/wallet-pollar.ts` implementa el adaptador y la sesión se retoma sola al volver del redirect.

Actualización (2026-09-21): el autor entró con Google en producción con su cuenta real y el login funciona.

**Pendiente de comprobar con una cuenta real:** que la política de transacciones de la app en el panel de Pollar acepte firmar una invocación de contrato. Si la rechaza, el error se muestra tal cual. Y para que aparezca en producción hay que cargar `VITE_POLLAR_PUBLISHABLE_KEY` en las variables de entorno de Vercel: el build local la lee de `.env.local`, que no está en el repo.

Como organizadora sin wallet,
quiero entrar con Google y tener una dirección de Stellar sin instalar nada,
para sellar igual que con wallet.

**Criterios de aceptación:**

**Dado** `@pollar/core` inicializado con la key publicable
**Cuando** pulso "Entrar con Google"
**Entonces** completo el OAuth, veo mi dirección custodial y el adaptador de wallet expone `getAddress` y `signAuthEntry`
**Y** el modo con wallet externa sigue disponible en el mismo menú.

### Historia 6.3: Relayer mínimo: ya no hace falta

Se descartó el 2026-09-20. `signAndSubmitTx` de Pollar acepta un XDR de Soroban ya construido, así que la cuenta custodial del propio organizador firma y envía. No hay relayer, no hay servidor, y NFR-2 queda intacto: el proyecto sigue sin backend.

La historia original, para referencia:

Como organizadora con sesión de Pollar,
quiero que alguien envíe la transacción y pague el fee por mí,
para no necesitar XLM.

**Criterios de aceptación:**

**Dado** una auth entry de `seal` firmada por Pollar para mi dirección
**Cuando** el sitio la envía al relayer (función `api/relay.ts` en Vercel con una cuenta patrocinadora, u OpenZeppelin Channels)
**Entonces** el relayer arma la transacción con esa entrada, simula, firma como fuente, envía y devuelve el hash
**Y** el relayer solo acepta invocaciones al contrato de Tinkazo (`seal`, `draw`), verifica la sesión de Pollar y aplica un límite por dirección y por día
**Y** la excepción a NFR-2 queda documentada en `architecture.md`.

---

## Épica 7: Catálogo de juegos

### Historia 7.1: Motor de carrera tematizable y Carrera Stellar: hecho

Resultado (2026-09-19): escenario, horizonte, pista, corredor y texto de largada salen de `src/games/themes.ts`. La Carrera Stellar es una entrada en ese archivo, no un juego duplicado. Documentada en [juegos/carrera-stellar.md](juegos/carrera-stellar.md).

### Historia 7.2: Auditor de juegos: hecho

Resultado (2026-09-19): `pnpm audit:game <juego>` corre un sorteo real en Chrome y comprueba doce cosas, entre ellas la única que no se negocia: que el ganador en pantalla sea exactamente el que fijó el protocolo. Contrato y checklist en [juegos.md](juegos.md).

### Historia 7.5: La tensión de la carrera: hecho

Resultado (2026-09-20): el ganador ya no arranca su sprint en el segundo 9. Corre en el tercio de atrás hasta el 80% de la carrera y remonta al final, con la velocidad calculada para llegar justo al acabarse el tiempo. La punta se la pelea el pelotón y el narrador la canta. Comprobado en una corrida real: tres líderes distintos antes del final y el ganador aparece recién al cruzar. Los tres juegos siguen aprobando el auditor.

### Historia 7.6: Constelación Stellar, que deja de ser un reskin: hecho

Resultado (2026-09-20): la Carrera Stellar era la carrera de llamas con otra piel, y se notaba en el código, que tenía que aclarar la pista "para que los cohetes no se pierdan". Se reemplazó por [Constelación Stellar](juegos/constelacion-stellar.md): un pago que salta de estrella en estrella como un path payment, donde cada participante tiene su estrella y al terminar queda dibujada una constelación. La carrera de cohetes quedó como juego propio (`rockets`).

### Historia 7.7: Cierre de Libro, para doscientas personas: hecho

Resultado (2026-09-20): no había nada para doscientos. La ruleta muere a los veinticuatro nombres y la carrera solo muestra ocho carriles. [Cierre de Libro](juegos/cierre-de-libro.md) barre tarjetas hasta que queda una sellada, y se ve mejor cuanta más gente hay. Dura lo que tarda Stellar en cerrar un ledger.

### Historia 7.8: La ruleta, de nuevo: hecho

Resultado (2026-09-20): con dos o tres participantes no se veía girar, y no era estilo sino geometría: una rueda de n gajos se ve igual cada 360/n grados. Ahora cada persona se lleva varios gajos intercalados y la rueda siempre tiene cerca de veinticuatro. Además frena integrando una velocidad en vez de interpolar el ángulo, la paleta se traba en los pernos, y los 64 dígitos de la semilla están escritos en el aro. Detalle en [ruleta.md](juegos/ruleta.md).

### Historia 7.9: Pasanaku: hecho (desde el 28 de septiembre se llama Aguayo)

Resultado (2026-09-20): el juego con nombre boliviano. El *Diccionario de americanismos* define `pasanacu` como "juego que consiste en sortear el dinero de las cuotas" de un grupo, así que ya era un sorteo. Por eso mismo dejó de llamarse así el 28 de septiembre: un pasanaku de verdad es plata, con cuota y pozo, y en Tinkazo nadie pone nada. Un aguayo que se cierra sobre los bultos hasta que queda uno en el nudo, y los hilos entre vecinos son las trustlines. Detalle en [pasanaku.md](juegos/pasanaku.md).

### Historia 7.10: El andamiaje compartido: hecho

Resultado (2026-09-20): `src/games/overlay.ts` concentra el montaje del estadio, el azar sembrado con la ronda, los chips con avatar, el botón de saltar, la pantalla completa, el bloqueo de apagado y el desmontaje. Estaba dentro de la carrera, así que cada juego nuevo lo copiaba. Los seis juegos lo usan.

### Historia 7.11: Lo que encontró el control de calidad: hecho en parte

Una revisión de los seis juegos con 2, 3, 5, 24, 60 y 200 participantes, en tres relaciones de pantalla, los dos temas y los dos idiomas: 66 corridas, cero errores de consola, cero excepciones, y los seis a sesenta cuadros por segundo con doscientos participantes.

Arreglado (2026-09-20):

- **La carrera delataba al ganador antes de largar.** Corrían ocho, y eran los siete primeros de la lista más el ganador. Con una lista alfabética la sala veía seis apellidos con A y uno del medio, y ganaba ese. El sorteo estaba bien; el juego lo cantaba. Ahora los ocho salen del azar sembrado, y el carril del ganador también.
- **Las dos carreras eran los únicos juegos sin tarjeta de ganador.** El nombre salía solo en la caja del narrador.
- **No se decía que corrían ocho de doscientos.** Callarlo hacía pensar que el sorteo había sido entre ocho.
- **El botón con la cuenta regresiva era ilegible:** apagar con opacidad lo dejaba en 1,47 a 1, y es lo que toda la sala mira fijo. Ahora 5,39.
- **La huella de la lista, en teal sobre blanco, daba 2,98 a 1.** Es el dato técnico más importante de esa fila. Se agregaron variantes de texto de los acentos, oscurecidas solo lo necesario.
- **En Cierre de Libro el nombre no escalaba con la densidad de píxeles:** en una pantalla HiDPI salía más chico que el rótulo de al lado.
- **Los chips se pisaban** en Pasanaku, y el de la carrera invadía el carril de arriba.
- **Los dígitos de la semilla salían cabeza abajo** en la mitad inferior del aro de la ruleta. El código decía "sacá la foto y comprobalos" y con la mitad ilegible eso era mentira.
- **En 4:3 la ruleta cortaba el nombre.** Es justo el proyector de sala.

Segunda tanda, también hecha (2026-09-20):

- **Los nombres largos hacían que todos se vieran iguales.** Cortar por el final convierte a "María Fernanda Quispe Mamani" y "María Fernanda Quispe Rojas" en la misma cosa, y en una sala llena de apellidos compartidos eso pasa seguido. Ahora se corta por el medio, que conserva las dos puntas.
- **La carrera terminaba con el ochenta por ciento de la pantalla vacío.** La cámara fijaba la meta al 86% del ancho. Ahora se destraba en el último tramo y la deja cerca del centro.
- **La llama cambiaba cuatro veces de tamaño** según cuánta gente hubiera: con dos ocupaba el 15% de la pantalla y con ocho el 3,9%. Es el mismo animal.
- **El confeti caía encima del nombre del ganador** justo cuando la gente saca la foto. Ahora va detrás.
- **Cierre de Libro duraba lo mismo con dos que con doscientos.** Ahora las pasadas duran más cuanta más gente hay, y queda un respiro antes de sellar para leer a los tres que quedaron.
- **Constelación con dos o tres participantes** era un campo de rombos con un par de estrellas perdidas. Ahora hay menos rombos y los nombres quedan puestos todo el tiempo.
- **El número de ronda iba a diez píxeles fijos.** Es el dato que hace verificable el sorteo y en un proyector no se leía. Ahora escala, como el narrador.

Medido el 22 de septiembre de 2026 (ver abajo): doscientos no es el techo.

Pendiente, para cuando haya un evento real donde probarlo:

Medido el 22 de septiembre de 2026, en Chrome sin ventana a 1600x900, con la
cuenta de prueba y anclando de verdad en testnet:

| Juego | Gente | Congelar | Sorteo | Cuadros | Peor cuadro | Memoria |
|---|---|---|---|---|---|---|
| Constelación | 200 | 3,3 s | 36,5 s | 58,8/s | 67 ms | 8 MB |
| Constelación | 500 | 8,2 s | 35,5 s | 56,9/s | 117 ms | 9 MB |
| Constelación | 1000 | 7,5 s | 38,0 s | 59,7/s | 83 ms | 11 MB |
| Cierre de Libro | 500 | 2,9 s | 33,6 s | 59,8/s | 50 ms | 9 MB |
| Cierre de Libro | 1000 | 5,0 s | 34,5 s | 59,7/s | 50 ms | 12 MB |
| Pasanaku | 500 | 8,2 s | 39,1 s | 55,6/s | 50 ms | 15 MB |

O sea: **doscientos no es el techo**. A mil personas el sorteo sigue a sesenta
cuadros por segundo, el cartel del ganador se lee igual y el sello queda en la
cadena. Lo que sí cambia es la lista en pantalla: con mil nombres ya no se lee
ninguno, y eso es lo que fija el tope útil de cada juego, no el rendimiento.

- ~~Un aviso cuando la renta del contrato se acerque al vencimiento~~: hecho el 22 de septiembre de 2026. `pnpm check:renta` lee cuántos días le quedan a la instancia y al código, y sale con error por debajo de treinta (se le puede pedir otro umbral con `--dias`). Hoy: 113,9 días en testnet.
- ~~Un indexador propio de sellos~~: no hizo falta. `sealsOnChain` recorre el estado del contrato, que no tiene ventana temporal, así que la enumeración dejó de depender de los siete días de eventos del RPC.

### Historia 7.12: El auditor exigente: hecho

Como organizadora,
quiero que lo que se revisaba "a ojo" se mida,
para que un juego no llegue al evento con cinco segundos muertos que nadie vio.

Hecho (2026-09-24): `scripts/audit-rigor.mjs`. Cambia el reloj antes de que cargue la página, de modo que cada cuadro avanza un sesentavo de segundo exacto, y toma una huella de la pantalla cada seis cuadros. Con eso dos corridas se comparan cuadro contra cuadro, y el ritmo, la fluidez y la legibilidad dejan de depender de la máquina que audita. Son veinte comprobaciones por juego, en once corridas: dos iguales, tres saltando, dos duraciones más, celular, tema claro, y con dos y con doscientas personas (veinticuatro en la ruleta). El detalle está en `docs/juegos.md`.

La primera pasada sobre los seis juegos dio 95 de 102, y las siete fallas eran reales:

- **La Constelación arrancaba con 7,7 segundos casi quietos.** Estrellitas apareciendo sobre fondo fijo y un paquete de once píxeles: de cerca se veía, desde el fondo era una foto. Ahora la cámara entra mientras se arma el cielo, el paquete es del doble con un halo, y cada estrella que toca abre una onda.
- **El Cierre de Libro llegaba al clímax con tres tarjetas de 260 por 94 en medio de la pantalla**, nombres a 22 píxeles y cruces finitas: 6,7 segundos sin cambio visible. Ahora la mesa final se acerca, una columna de tarjetas del doble con nombres de hasta 46, y las finalistas laten con el corazón que ya sonaba.
- **El Pasanaku tartamudeaba en el nudo**: `if (knotHits === 1) say(...)` se cumplía catorce cuadros seguidos y el comentario cambió de frase ocho veces en dos décimas. Ahora es un cierre booleano, y el auditor tiene una comprobación propia para eso.
- **El tercer apretón del Pasanaku eran cuatro segundos de zumbido parejo** sin nada nuevo. Ahora cada apretón son tres tirones con golpe y sacudida de la tela.
- **Los avatares se decodificaban cuando el navegador quería**, así que los primeros cuadros de cada ficha salían sin cara y la misma ronda no se dibujaba igual dos veces. Ahora se pintan directo en el lienzo, desde el primer cuadro.
- **Los adornos giraban con la hora de la página**, no la del juego: el sol de la ruleta y las nubes de la carrera salían distintos según cuánto rato estuvo abierta la pestaña.
- **La caja del relator no se vaciaba al montar el estadio**: en un evento con varios sorteos seguidos, el juego nuevo arrancaba mostrando "¡ganó fulano!" del anterior.

Y tres errores del propio auditor, encontrados antes de culpar a nadie: tomaba las huellas contadas desde que abrió la página y no desde que arrancó el juego; buscaba el cartel del ganador por el color, que en el Pasanaku coincide con una franja del aguayo (ahora `drawWinnerPlate` anota en el lienzo el rectángulo donde lo dibujó); y su reloj avanzaba de a un sesentavo de segundo, que no es exacto en binario, así que en un juego con física dos corridas iguales diferían en un píxel. Ahora avanza de a un sesenta y cuatroavo.

La segunda vuelta, ya con ocho juegos y las corridas con dos y con doscientas personas, dio 158 de 160, y las dos fallas volvieron a ser reales:

- **La Constelación con dos personas** era un cielo de dieciocho rombos de catorce píxeles y dos estrellas. Casi todos los saltos caían en rombos, que no reaccionaban al tocarlos. Ahora los rombos aparecen de a uno con una onda, crecen cuando hay poca gente y hacen onda cuando los toca el paquete; y en los saltos lentos del final la cámara se acerca y sigue al paquete, y se aleja en la nova para mostrar la constelación entera. Eso mejoró el final con cualquier cantidad de gente.
- **El Pasanaku con dos personas** tiene un solo apretón de siete segundos y medio, y los tirones iban en tercios del apretón: uno cada cuatro segundos reales. Ahora tienen ritmo propio, uno por segundo de juego como mucho.

De paso apareció algo que ningún auditor miraba: **con varios premios, el Cierre de Libro mostraba un solo nombre** en su tarjeta sellada. El relator cantaba los dos y la pantalla uno. Ahora usa el cartel común con todos.

Y el auditor de juegos, corrido de nuevo sobre los ocho contra drand de verdad, encontró uno en el cartel común: ajustaba el tamaño para entrar al 94% del ancho a tamaño final, pero el cartel entra con un rebote que llega a un 10% de más y lleva la sombra corrida. En un celular, con dos premios y un nombre largo, tocaba los dos bordes y la sombra quedaba cortada. Dependía de qué ganador saliera, así que fallaba de a ratos. Ahora el ajuste cuenta el rebote y la sombra, y lo arregla en los ocho juegos a la vez.

Al cierre (2026-09-25): los ocho juegos, 20 de 20 en el auditor exigente y 20 de 20 en el auditor de juegos; el de sonido, 8 de 8; el de interfaz, 44 de 44 (contaba seis miniaturas escritas a mano, ahora cuenta los botones del selector); las páginas de lectura, el QR y las trece fuentes de las tarjetas, sanos.

### Historia 7.13: Teleférico: hecho

Un convoy de cabinas sube por el cable y en cada estación se baja la mitad, hasta que una sola llega a la cumbre. Las cabinas llevan los colores de las diez líneas de Mi Teleférico, y la tarjeta de historia cita al fabricante. Detalle en `docs/juegos/teleferico.md`.

Nació pasando el auditor exigente, y lo que se corrigió antes de subirlo salió de mirarlo en fotos: el número de la estación y la cuenta de los que se bajaban quedaban tapados por la cabina que llegaba; el embarque decía "subieron 8" con cinco caras en las ventanas; y el fondo era un nevado de tres picos, que `docs/marca.md` pide no poner. Ahora es una cordillera genérica.

### Historia 7.14: Tómbola: hecho

El bombo de las kermeses: una bola por persona con su número en la lista sellada, tres vueltas de manivela, y la que sale por la compuerta es la ganadora. Es el único juego donde sale una sola en vez de ir sacando gente, como en una tómbola de verdad, y el sorteo que cualquier sala entiende sin explicación. Física de paso fijo en radios del bombo, así que girar el celular no mueve ninguna bola. Detalle en `docs/juegos/tombola.md`.

Lo que se corrigió mirándola en fotos antes de auditarla: las guirnaldas se cruzaban con el bombo y con el contador; la bola rodaba dentro de la canaleta en vez de encima; el vaso era una caja amarilla; y el cartel final tapaba el bombo. Y al saltar, la física seguía corriendo con paletas que ya no se dibujaban: ahora saltar deja las bolas asentadas en una pila calculada.

Y una que encontró el auditor de juegos, contra drand de verdad: en un celular, con dos premios, el cartel no aparecía. Se le pasaba la escala de la escena en vez de la de pantalla, que en un teléfono es la mitad, y los dos nombres salían a quince píxeles. Ahora usa la misma que los demás juegos.

### Historia 7.15: El director de emoción: hecho en todos los juegos

Como organizadora,
quiero que la carrera cuente una historia y no una simulación,
para que la sala grite, se ría y no sepa quién gana hasta el final.

Nació de mirar la carrera en un celular: las llamas medían veinte píxeles, los nombres las tapaban, y todas caminaban igual. Por dentro, cada una tenía una velocidad que subía y bajaba sola, y la ganadora remontaba siempre desde atrás al 80%.

Hecho (2026-09-25), en la carrera de llamas y la de cohetes, que comparten motor:

- **`src/games/drama.ts`**, el director: escribe la historia sembrada con la ronda. Cuatro arcos para la ganadora (remontada, susto, duelo, tapada), de una a tres historias chicas para el resto (se planta, tropieza, pega un pique, le escupe a la de al lado), y una curva de tensión para el sonido y el relator. En dieciséis semillas salieron los cuatro arcos: cinco remontadas, cinco sustos, cuatro duelos y dos tapadas.
- **La carrera lo actúa**: cada llama tiene su propio reloj, que se detiene al plantarse y se adelanta en el pique. Todo sigue siendo función del tiempo, así que la misma ronda dibuja lo mismo y saltar funciona.
- **El cuerpo cuenta**: paso según la velocidad real, inclinación al picar, polvareda al tropezar, un "!" al plantarse, la escupida cruzando de carril. El cohete cabecea, se le apaga el motor, larga humo.
- **En celular**: llamas del alto del carril, el nombre de pila detrás de cada una, una tabla de posiciones en vivo como en la tele, y la pista termina arriba de la caja del relator. La caja, de paso, se cortaba a la mitad de la pantalla por su posición y quedaba en cuatro renglones: ahora toma el ancho de lo que dice.
- **El relator** tiene líneas para cada momento, en dos voces (la llama se planta; al cohete se le apaga el motor), y no pisa una línea con otra de menos calor.

Pasó los tres auditores: 20 de 20 en el exigente y en el de juegos, y el de sonido, en las dos carreras.

Después, el mismo día, el director llegó a los otros seis juegos, cada uno con su giro para el susto o el duelo: la parada falsa de la ruleta, la puerta del Teleférico, el rebote de la Tómbola, la barrida y el sello que duda del Cierre de Libro, el filo del Pasanaku y el roce de la Constelación. El detalle está en `docs/juegos.md`. De paso aparecieron dos defectos viejos: el chip del nombre perdía la foto cuando se corría para entrar en pantalla, y la mesa final del Cierre de Libro quedaba medio tapada por la caja del relator.

Y el auditor de emoción, `scripts/audit-emocion.mjs`: dieciséis semillas por juego con el reloj en turbo, midiendo que los arcos varíen y que en la carrera el puesto de la ganadora a la mitad no la delate. Encontró justo eso en la primera corrida: la ganadora iba primera o última a la mitad en casi todas las carreras, y en los cohetes atrás en trece de dieciséis. Ahora ese puesto se sortea según el arco y la curva se corrige hasta ocuparlo.

### Historia 7.16: El Teleférico, con un giro por arco y banderas: hecho

Como alguien que ya vio el Teleférico dos veces,
quiero que la tercera no termine igual,
para seguir mirando la pantalla y no el celular.

**Criterios de aceptación:**

**Dado** un sorteo en el Teleférico
**Cuando** el director de emoción elige el arco
**Entonces** cada uno de los cuatro arcos tiene su giro: la puerta (susto), la mordaza (duelo), el apagón (tapada) y la ráfaga (remontada)
**Y** en la mordaza se suelta la cabina de atrás, que a veces es la del ganador y a veces no
**Y** el apagón no alarga el show: se lleva un pedazo del viaje, y el convoy frena con una curva continua que nunca retrocede
**Y** hay banderas que flamean con el viento: una por estación, un banderín por cabina y banderines en la cumbre
**Y** todo sigue siendo función del tiempo de juego: el auditor exigente da 20 de 20 en una semilla de cada arco.

Resultado (2026-09-26): los cuatro giros y las banderas en `src/games/cablecar.ts`; el detalle, con los tiempos y el sonido, en [juegos/teleferico.md](juegos/teleferico.md). Sale de lo que mejor funcionó en la ruleta, que se para y después se mueve: finales que no se adivinan.

### Historia 7.17: El motor nuevo, PixiJS con director de cámara: hecho, y es el de todos

Resultado (2026-09-27): la misma carrera, dibujada con la placa de video, para decidir si vale la pena cambiar de motor. Se prende con `?motor=pixi` (en un sorteo de verdad con la carrera elegida, o en `?pose=1&motor=pixi`) y se carga solo cuando se pide: 118 KB comprimidos aparte, el sitio no pesa más.

- **El plan, sin dibujo,** en [`src/games/llamas/plan.ts`](../src/games/llamas/plan.ts): quiénes corren, la historia del director y dónde va cada una, en fracción de pista. Consume el azar en el mismo orden que `race.ts`, así que la misma ronda cuenta la misma historia en los dos motores, línea por línea.
- **El dibujo** en [`src/games/llamas/pixi-race.ts`](../src/games/llamas/pixi-race.ts): paisaje en capas con paralaje, una tribuna con la hinchada que salta con la tensión y levanta los brazos con el ganador, llamas armadas por partes con galope, manta de aguayo y número, polvo, líneas de velocidad, escupidas, minimapa de la carrera, tabla de posiciones, cuenta regresiva y podio con papel picado. La cuenta y el podio son líneas de tiempo de GSAP en pausa que se llevan a la hora del juego; el polvo y el papel picado se calculan desde la hora, no se acumulan.
- **Medido:** 60 cuadros por segundo parejos en una placa integrada Intel Iris Xe, igual que la carrera de siempre. En Chrome sin interfaz, que dibuja WebGL sin placa, baja a unos 31: los auditores van a necesitar una placa o un reloj propio.

La decisión se tomó al día siguiente con un video lado a lado (que no se versiona): seguir implicaba que `race.ts` pasara a usar el plan, adaptar los auditores al lienzo de WebGL y probar en celulares de verdad.

Después (2026-09-28): se siguió. Los ocho juegos pasaron al motor nuevo con un director de cámara compartido (`src/games/pixi/`), cada uno con 20/20 en el auditor exigente y en el de juegos contra drand real, y el motor nuevo pasó a ser el de todos. El anterior queda de respaldo: con `?motor=clasico`, en un equipo sin WebGL o si el motor nuevo no arranca. El detalle está en [docs/motores.md](motores.md).

### Historia 7.3: Mejoras transversales de presentación

Como organizadora,
quiero que el momento del ganador se sienta como el clímax del evento,
para que la sala reaccione y la gente quiera repetirlo.

**Criterios de aceptación:**

**Dado** un sorteo terminado
**Cuando** se revela al ganador
**Entonces** hay una transición entre el juego y la tarjeta, partículas o destello en el instante exacto, y el nombre entra con una animación propia
**Y** las mejoras aplican a los tres juegos por igual, sin duplicar código
**Y** todos los juegos siguen aprobando el auditor.

Hecho (2026-09-22): lo último que faltaba era que el nombre tuviera animación propia. Ahora entra medio tiempo después que el cartel, subiendo desde el borde de abajo, y sale del mismo `scale` que cada juego ya le pasa a `drawWinnerPlate`: los seis lo tienen sin tocar ni una línea de los juegos. La transición, el destello y el temblor estaban desde la 10.5.

De paso se arregló el auditor, que fallaba solo una de cada dos corridas en "el cartel entra en la pantalla": contaba píxeles amarillos sueltos y el confeti también es amarillo y cae contra los dos bordes. Ahora mide el cartel como banda contigua, quedándose con el tramo más largo de cada fila. Validado contra un cartel roto a propósito, más ancho que la pantalla: lo rechaza; con el de verdad, aprueba tres corridas seguidas.

### Historia 7.4: Juegos nuevos del catálogo

Como comunidad organizadora,
quiero elegir entre varios juegos según el evento,
para que el sorteo encaje con el tono de mi público.

**Criterios de aceptación:**

**Dado** el diseño de un juego nuevo
**Cuando** se implementa
**Entonces** cumple el contrato de `docs/juegos.md`, tiene su documento en `docs/juegos/`, textos en ES y EN, y aprueba las veinte comprobaciones del auditor de juegos y las del auditor de sonido
**Y** si es una carrera, se agrega como tema y no como módulo nuevo.

Resultado parcial (2026-09-20): seis juegos en el catálogo, todos con 15/15. Constelación Stellar, Cierre de Libro, Pasanaku, Carrera de llamas, Carrera de cohetes y Ruleta.

Resultado (2026-09-24): ocho. Entraron el Teleférico (historia 7.13), el primero que nace pasando el auditor exigente, y la Tómbola (7.14).

Resultado (2026-09-28): doce, casi todos de la cultura boliviana y latinoamericana. Entraron el Trompo, las Balsas de totora (un tema de la carrera, como pide el criterio), la Piñata y el Carnaval de Oruro, que nacen en el motor nuevo y pasan los cuatro auditores: el exigente y el de juegos con 20/20, el de emoción y el de sonido. Cada uno trae su tarjeta de historia con fuente viva. El Pasanaku pasó a llamarse Aguayo y dejó de mostrar plata: el pasanaku de verdad es un ahorro con pozo, y un sorteo gratuito no tiene por qué parecerse a eso.

Después (2026-09-29): los botones de esos cuatro juegos **no hacían nada** en el sitio. La lista de botones de `setGame` y los clics de `main.ts` se habían quedado con los ocho primeros, y los auditores entran con `?demo=`, que no pasa por los botones, así que nadie lo vio. Ahora los clics salen de la misma lista que el selector (`GAME_BUTTONS` en `src/ui/freeze.ts`), y se probó el clic en los doce.

Cada uno tiene su documento en `docs/juegos/`: [trompo.md](juegos/trompo.md), [balsas-de-totora.md](juegos/balsas-de-totora.md), [pinata.md](juegos/pinata.md) y [carnaval-de-oruro.md](juegos/carnaval-de-oruro.md). El del Pasanaku se reescribió como Aguayo.

---

## Épica 8: Que el juego enseñe

### Historia 8.1: La tarjeta de "¿por qué se llama así?": hecho

Resultado (2026-09-20): doce tarjetas, cada una con su fuente primaria comprobada. Aparecen después del ganador y nunca antes, porque durante el sorteo nadie lee. Se sortean con la ronda, así que son deterministas. El auditor comprueba que salgan después del ganador, que citen una fuente y que estén en los dos idiomas.

### Historia 8.2: Más tarjetas y verificación viva de las fuentes

Como organizadora,
quiero que los datos que muestra mi sorteo sigan siendo ciertos dentro de un año,
para no quedar mal delante de gente que sabe del tema.

**Criterios de aceptación:**

**Dado** el catálogo de tarjetas
**Cuando** corre la integración continua
**Entonces** se comprueba que cada enlace de fuente responde
**Y** una fuente caída falla la corrida en vez de pasar desapercibida.

Resultado (2026-09-20): `pnpm check:lore` comprueba las doce fuentes y que las dos mitades del texto estén en los dos diccionarios. Corre en la integración continua. Lo que no puede comprobar es que la fuente diga lo que la tarjeta dice: eso lo comprueba una persona al escribirla, y está anotado en el script.

---

## Épica 9: El narrador habla

### Historia 9.1: Voz con la API del navegador: hecho

Resultado (2026-09-20): `src/narrator.ts` elige una voz en español, prefiriendo boliviana y cayendo por vecinos, y prioriza las locales, que arrancan al instante y no dependen del wifi del evento. Cada línea lleva una tensión de 0 a 1 que sube el ritmo y el tono. El botón de sonido del estadio la apaga junto con los pitidos. Sin voz en la máquina no pasa nada.

De paso se arregló que las frases se sorteaban con `Math.random()`: ahora también salen de la semilla, así que la misma ronda narra siempre igual.

Después (2026-09-28), a pedido de quien lo usa: **hablaba demasiado y con frases forzadas.** Ahora la voz dice menos que la caja: la primera línea del sorteo, las de tensión alta y, de las demás, solo las que llegan después de tres segundos de silencio, que quedan para la música y la cámara. Medido con el auditor de sonido, de 87 a 57 frases entre los ocho juegos. Las frases se reescribieron: sin "señores" en cada juego, sin el "¡Ahora manda fulano!", y cada juego cierra con lo suyo en vez de repetir "¡No respira nadie!" en cinco. "¡Viene rodando!" de la Tómbola y "¡Pasa por fulano!" de la Ruleta se repetían cada medio segundo con tensión alta y la voz los encadenaba: siguen en la caja y bajaron a tensión media.

Después (2026-09-28): **el relator con voz se sacó del todo.** Al autor no le gustaba ni con menos frases ni con otras palabras, y un sorteo se entiende sin voz. Quedaron los subtítulos de la caja del estadio, que cuentan cada momento, y la música de fondo pasó a arrancar prendida, más baja, siguiendo la misma tensión. Los auditores no cambiaron de fondo: ya medían la caja, no la voz; el de sonido ahora cuenta la música aparte de los efectos.

### Historia 9.2: Probarla con voz real en el equipo del evento: ya no aplica

Como organizadora,
quiero saber antes del evento si la máquina tiene voz en español,
para no descubrirlo con la sala mirando.

**Criterios de aceptación:**

**Dado** el estadio
**Cuando** la página carga
**Entonces** se puede saber si hay voz y cuál se eligió
**Y** si no hay ninguna, se dice antes del sorteo y no durante.

---

## Épica 10: Que el juego se oiga y se sienta

Nació de una auditoría de experiencia sobre los seis juegos, medida en el navegador contra el sitio construido: cada oscilador que arrancaba y cada cambio de la caja del narrador, cronometrados. Encontró un cuelgue, un golpe que sonaba catorce veces y una pasada que el narrador anunciaba como la última sin eliminar a nadie.

### Historia 10.1: Que Pasanaku no cuelgue el navegador: hecho

Resultado (2026-09-20): el aguayo dibujaba los rombos del pallay con `for (px = ...; px < ...; px += step)`, y en el primer cuadro `step` valía cero. No es que fuera lento: `ease.outBack(0)` no devuelve cero sino 2,2e-16, así que la tela medía 1e-13 píxeles de alto, la resta contra la coordenada de arriba se redondeaba al propio valor y el paso se iba con ella. Un `for` que avanza de a cero no termina nunca: la pestaña se colgaba entera, sin excepción y sin un solo cuadro dibujado.

Arreglado con un piso de medio píxel, que no dibuja nada igual, y de paso `u()` en `overlay.ts` ya no puede devolver cero, que protege a los otros bucles de dibujo que avanzan de a `algo * u()`.

### Historia 10.2: El diseño sonoro de los seis juegos: hecho

Resultado (2026-09-20): el problema no eran los sonidos sueltos sino que no había reglas, y ahora están en [juegos.md](juegos.md).

- `beep` ponía la ganancia en su máximo de un salto, y un salto de amplitud es un clic. Ese clic sonaba delante de cada una de las cincuenta notas del producto: era la mitad de por qué esto sonaba a aparato. Ahora hay doce milésimas de ataque, cierre a cero y un paso bajo a 4,5 kHz que le saca el filo a las ondas cuadradas.
- Dieciséis de los veintiún puntos de sonido fuera de la Constelación estaban fuera de la pentatónica. Ahora todos pasan por `note()`.
- Había sesenta y seis sonidos entre 0,008 y 0,016 de volumen, o sea por debajo del murmullo de una sala: estaban escritos y no existían. Y golpes de clímax a 70 y 90 Hz, que el parlante de un proyector no reproduce.
- La traba de la ruleta se disparaba **catorce veces** encima de la fanfarria, al volumen más alto del juego, porque la condición era `flash === 0` y `flash` vuelve a cero a los 0,12 s. El puntero parpadeaba en blanco las catorce.
- La carrera tenía catorce sonidos en veintiséis segundos, con huecos de casi cinco. Ahora tiene galope, que además marca el paso de las patas, y un zumbido de tribuna que sube un grado cada tercio.
- El tejido del Pasanaku, que es la escena que enseña qué es una trustline, era mudo.

### Historia 10.3: El ritmo, que no puede dividir por igual al sonido y a la imagen: hecho

Resultado (2026-09-20): el selector de duración divide el `dt` del juego, pero `beep` mide en segundos reales. Los dos sistemas convivían sin saberlo, y en modo épico el zumbido de 0,7 s que tapaba un apretón entero del Pasanaku dejaba 2,4 s de tela cerrándose en silencio, en el momento de más tensión.

Ahora hay dos funciones y la elección es explícita: `beepFor` para lo que tiene que durar una fase, `beep` para lo que le habla a una persona. La cuenta regresiva avanza en segundos reales, porque una cuenta que no va a un pitido por segundo se lee como una pantalla colgada, y el cartel del ganador se sostiene tres segundos reales en los cinco módulos de juego: leer un nombre proyectado lleva casi un segundo y la reacción de la sala recién llega a su pico a los dos.

### Historia 10.4: La última pasada del Cierre de Libro, que no eliminaba a nadie: hecho

Resultado (2026-09-20): eran tres pasadas fijas con cortes 0,62 / 0,74 / resto. Con dieciocho participantes la primera mataba once, la segunda cuatro y la tercera **cero**: el narrador anunciaba "¡última pasada!", la barra verde cruzaba la pantalla entera y no pasaba nada. La curva estaba al revés, y mordía justo en el caso común de veinte a cuarenta personas.

Ahora el plan de pasadas depende de cuánta gente hay (una a cuatro), los cortes suben, cada pasada tiene piso y techo para que siempre saque a alguien, y "última pasada" se dice sólo en la última de verdad.

### Historia 10.5: Lo que falta de la auditoría de experiencia

Como organizadora,
quiero que el sorteo se entienda desde el fondo de la sala,
para que la gente mire la pantalla y no el teléfono.

**Criterios de aceptación:**

**Dado** un sorteo proyectado y mirado al 25%
**Cuando** corre cualquiera de los seis juegos
**Entonces** se sabe quién va ganando sin leer texto
**Y** hay un hecho legible nuevo cada 1,5 a 2,5 segundos, nunca más de 4 sin novedad
**Y** el efecto del revelado se ve medio segundo antes de que entre el cartel, no debajo.

Hecho (2026-09-20): el destello de dos o tres cuadros en el instante del revelado, en los cuatro juegos que no lo tenían; el temblor del golpe en la ruleta, el Cierre de Libro y el Pasanaku; apagar a los perdedores de la carrera cuando sale el cartel, que hasta ahora seguían corriendo detrás y uno asomaba por el borde; un cuarto de segundo de silencio antes del golpe en la constelación, el Pasanaku y el Cierre; y **la espera de la ronda puesta en escena**, que era el pendiente más grande.

Esa espera son los segundos entre sellar la lista y que la ronda exista, y es el único momento en que este producto es distinto de cualquier ruleta: la lista ya está cerrada y el número que la va a decidir **todavía no existe**. Vivía como una etiqueta chica en un botón gris. Ahora es un panel con el número de la ronda que falta nacer, los segundos que le quedan latiendo, y la frase que lo explica.

De paso, el temblor dejó de salir de `rng()`. Llamar al azar sembrado dentro del dibujo consume la secuencia a la velocidad de los cuadros, así que la misma ronda no se dibujaba igual a 60 Hz que a 144. No cambiaba quién ganaba, pero contradecía la promesa de animación reproducible. Ahora sale del reloj.

Pendiente: cámara lenta en el último 10% de cada juego. Se dejó afuera a propósito porque cambia el `dt` y eso interactúa con el modelo de duración; conviene mirarlo corriendo antes de meterlo.

### Historia 10.6: Que el show dure lo que el organizador eligió: hecho

Resultado (2026-09-20): `PACES` dejó de ser un multiplicador y pasó a ser un objetivo de duración en segundos (`rápido 20 · normal 30 · épico 42`). Cada juego declara con `setGameLength(nominal, fijo)` cuánto dura sin estirar, y `paceFactor()` sale de ahí, acotado entre ×0,55 y ×2,2. Medido, "normal" son treinta segundos en los seis.

Lo que no alcanzaba era subir el multiplicador, y por eso tres juegos recibieron **contenido**: la ruleta pasó de 7,65 a 17,2 segundos nominales acortando el borrón del crucero de 2,2 a 1,6 y llevando la frenada de 1,3 a 4,4, el arrastre de 0,55 a 2,4 y el amague de 0,25 a 1,2; el Cierre de Libro llegó a seis pasadas con listas grandes, con barridas de dos a tres segundos y sellos cada 0,7; el Pasanaku le dio al tejido de los hilos 2 segundos en vez de 0,8 y al apretón 7,5 en vez de 4,2; y la constelación subió el armado a 3 segundos y la suma de los saltos de 9,3 a 14,5.

Y el selector muestra los segundos: "Normal · 30 s". El número sale de `PACES`, así que no se puede despegar del código.

Lo que sigue estando escrito abajo es el análisis que llevó a esto.

`PACES` era un multiplicador (`rápido 0,8 · normal 1,4 · épico 2,2`) y los seis juegos no duran lo mismo sin estirar. Medido, en segundos reales:

| Juego | Base, en segundos de juego hasta el revelado | Normal | Épico |
|---|---|---|---|
| Carrera / Cohetes | 3 de cuenta (ya en segundos reales) + 15 | 23,5 | 36,0 |
| Constelación | 11,48 | 16,2 | 25,3 |
| Pasanaku | 8,60 | 11,8 | 18,9 |
| Ruleta | 7,65 | 11,5 | 16,8 |
| Cierre de Libro (n=18) | 6,21 | 9,3 | 13,7 |

Más tres segundos reales de sostén del cartel en todos. El pedido es que el mínimo sea alrededor de treinta segundos, y hoy no lo alcanzan cuatro de los seis ni en épico.

**Subir el multiplicador no sirve.** Para que el Cierre de Libro llegue a treinta segundos haría falta ×4,35 y la ruleta ×3,53. La ruleta ya tiene 2,2 segundos de crucero en los que la imagen es un borrón: a ×3,5 son casi ocho segundos de nada. Estirar no es alargar.

Van dos pasos, en este orden. Primero, que el selector sea un **objetivo de duración**: cada juego declara cuánto dura sin estirar y el factor sale de `(objetivo menos lo fijo) / nominal`, acotado a ×2,2. Con objetivos de 20, 30 y 42 segundos, "normal" pasa a dar 30 en la carrera, 28 en la constelación y entre 17 y 22 en los otros tres, y el botón por fin significa lo mismo en los seis.

Segundo, y es lo que de verdad falta: **contenido en los tres que topean**. La ruleta tiene que acortar el crucero y darle ese tiempo a la frenada y al amague, que es donde está la tensión, y a la carga inicial, que hoy son 0,9 segundos con la rueda quieta. El Cierre de Libro necesita más pasadas con listas grandes, donde hoy el tope son cuatro, y un desfile de sellos menos apurado que uno cada 0,33 segundos. El Pasanaku tiene el tejido de los hilos en 0,8 segundos, y es la escena que enseña qué es una trustline.

### Historia 10.8: Una voz que se entienda y un modo con música: hecho

Resultado (2026-09-26): el relator sonaba robótico y con acento de España, y los videos de prueba no tenían sonido. Tres cosas:

- **La voz.** En Windows, Chrome solo trae voces de escritorio de España, y el puntaje premiaba la voz instalada sobre la calidad. Ahora manda la calidad: en Edge el relator es Marcelo, la voz neural boliviana, y la página deja elegir y probar la voz. Sin tono de ardilla: la tensión va en la velocidad. Y un relator que se corta cuando pasa algo más grande, que es lo que hacía perder el apagón del Teleférico.
- **La música.** Andina con beat, generada en el navegador y sembrada con la ronda, que sigue la tensión del relator. Detalle en [juegos.md](juegos.md#la-música).
- **Videos con sonido.** Se graban en tiempo real con el audio de la página (efectos y música), y la voz se agrega después con la misma voz neural que usa Edge, en los momentos en que el narrador habló. Así se escucha lo que escucha la sala, que era lo que faltaba para juzgar el sonido.

Pasó el auditor de sonido en los ocho juegos, dos veces, con la regla de líneas cortadas ajustada a la nueva política, el de interfaz y el exigente en la carrera.

### Historia 10.7: Que el estadio se vea en un celular: hecho

Resultado (2026-09-20): el auditor corría todo a 1280 por 720, que es un proyector, y el estadio nunca se había mirado en vertical. El organizador prueba el sorteo en su teléfono antes del evento, así que ahí se ve primero. Cinco defectos, todos reales:

- **El cartel del ganador** saca su tamaño del alto de la pantalla, y en vertical eso no dice nada del ancho: a 390 por 844 salía con tipografía de 150 píxeles sobre un lienzo de 780. Un nombre largo se iba de los dos bordes y el lienzo lo recortaba sin avisar. Ahora se achica hasta entrar.
- **La ruleta** dibujaba la placa del nombre en una columna a la izquierda que en vertical no existe: quedaba **encima de la rueda**, tapándola entera. Ahora tiene su propia disposición: rueda arriba, centrada, placa debajo.
- **El Cierre de Libro** repartía las tarjetas con `sqrt(m * 1.7)` columnas, donde 1,7 es la proporción de un proyector. En un celular once tarjetas caían en cinco columnas diminutas, apretadas arriba a la izquierda, con los nombres reemplazados por barritas y media pantalla vacía. Ahora las columnas salen de la forma de la pantalla.
- **El contador de saltos** de la constelación y los números de ronda quedaban debajo de la barra de la interfaz y de la caja del comentario, que son HTML por encima del lienzo y el juego no ve. `chrome()` en `overlay.ts` los mide.
- **Los chips** se anclan a su nodo, y un nodo cerca del borde los empujaba fuera: medio nombre cortado contra el filo. Ahora se acotan al lienzo.

Y de paso, dos que no eran de vertical: la pila de monedas del Pasanaku eran catorce barras rectas del ancho de la caja del pote, que a tamaño de celular se leen como un código de barras naranja flotando en una esquina; y `?pose=` dibujaba **siempre la carrera**, así que las comprobaciones de tema claro, tema oscuro y celular venían mirando la carrera para los seis juegos. Nadie había visto nunca la ruleta ni el pasanaku en tema claro.

El auditor pasa de dieciséis a veinte comprobaciones, cuatro de ellas en 390 por 844.

### Historia 10.9: Los choques del trompo, de verdad: hecho

Resultado (2026-09-29): el autor dijo que los choques del trompo eran "una basofia", y tenía razón. Pasaban tres cosas:
- el trompo que salía volaba solo;
- el que "le pegaba" era el más cercano aunque estuviera lejos;
- en el mano a mano las chispas salían a una hora fija en la mitad del camino entre los dos, se tocaran o no.

Ahora cada golpe es un golpe:
- **Quién pega y cómo.** Cada golpe tiene un trompo que lo da. Lo acecha, se echa atrás y embiste, y el golpe pasa cuando los dos se tocan.
- **La física.** Es la de dos masas con rebote. El giro desvía el golpe de costado, y el sacado vuela, pica dos veces y queda acostado.
- **Lo que lo hace sentir.** Lo del animé y los juegos de pelea: la parada de un instante, el destello, la estrella, la onda en el piso, las chispas de costado, el aplastón, la estela, las líneas de velocidad y la cámara lenta en el último choque del mano a mano.
- **La cámara llega antes que el golpe grande.**

Detalle en [juegos/trompo.md](juegos/trompo.md).

Y un auditor nuevo, `scripts/audit-choques.mjs`, que mira la física en ocho semillas y con 2, 3, 60 y 200 personas. Comprueba:
- contacto de verdad en cada golpe;
- acción y reacción;
- que nadie atraviese a nadie;
- que el sacado termine afuera;
- paradas sin amontonarse;
- que la ganadora nunca salga;
- que la misma semilla dé los mismos golpes.

En la primera corrida encontró que los golpes de refilón nunca tocaban, que las embestidas llegaban lentas y que en un ruedo lleno quedaban trompos encimados hasta la mitad del diámetro. Ahora pasa 132 de 132. El exigente, el de juegos, el de sonido y el de emoción siguen aprobando el trompo, y la duración elegida se cumple: 30,1 de 30 segundos en normal.

### Historia 10.10: Física, choques y personajes en los demás juegos: hecho

Resultado (2026-09-29): después del trompo, el autor pidió lo mismo para todos los juegos: "que sea correcto, jugable y divertido". Se revisaron los once restantes con capturas en nueve momentos de cada sorteo, y se arregló de lo peor a lo mejor:

- **Tómbola.** Las bolas se veían encimadas: una sola pasada de separación, y un bloque que despejaba la compuerta a la fuerza después de los choques y las sacaba del bombo. Ahora hay varias pasadas (hasta 40 con más de cien bolas), rebote y giro por el roce. La canaleta es de madera, con rieles y postes, y la bola rueda de verdad: el número gira lo que avanza y salta en cada curva. El vaso es de vidrio, con rebote y chispitas. Las bolas tienen un brillo que no gira con ellas.
- **Aguayo (Pasanaku).** Los cuadrados se pisaban medio cuerpo porque el choque era un círculo aplastado y el dibujo un cuadrado entero. Ahora son q'epis con su nudo, caen de a uno con rebote, se ordenan por profundidad y chocan con varias pasadas. Los hilos se tejen solo entre los que ya cayeron.
- **Piñata.** Estrella y papelitos en cada palo, la piñata que se aplasta, la estela del palo, caramelos más grandes que rebotan, ruedan y se apilan, y una rotura con destello y la olla en pedazos.
- **Carreras.** La llama tiene rodillas: la pata se dobla cuando va hacia adelante. En la totora cada palada salpica.
- **Carnaval de Oruro.** El diablo baila entero: brazos al ritmo, tridente, piernas con la rodilla alta, lentejuelas, cuernos anillados y la culebra en la frente.
- **Ruleta.** La lengüeta es un resorte amortiguado que tiembla al soltarla. El destello al trabarse no hacía nada (pintaba blanco sobre blanco) y ahora es un golpe.
- **Cierre de Libro.** El sello aplasta la tarjeta y salpica tinta.

Y un auditor nuevo, `scripts/audit-fisica.mjs`, para los juegos con cuerpos que chocan. Comprueba en cuatro semillas y con 2, 60 y 200 personas:
- que nadie quede encimado más de un 12% del diámetro;
- que nadie se escape de donde tiene que estar;
- que la misma semilla anote lo mismo.

La primera vez que se midió, a mitad del arreglo, la tómbola encimaba bolas hasta un 80% con 200 personas; ahora queda por debajo del 9%, y el aguayo por debajo del 1%. Una trampa de PixiJS que apareció en el camino: un `arc` sin `moveTo` se une con una línea desde el origen, y dibujaba una raya larga que cruzaba la pantalla hasta el vaso.

### Historia 10.11: Luz roja, luz verde, y diez juegos en vez de doce: hecho

Resultado (2026-09-30): el autor pidió "el juego del calamar". Se hizo el juego de patio que usa la serie, luz roja, luz verde, sin la marca ni la muñeca de Netflix y sin nada de apuestas.

Quien mira es el Faro, que es lo que es drand para Tinkazo:
- **Luz verde:** de espaldas, canta y los corredores avanzan.
- **Luz roja:** se da vuelta y barre la cancha con un haz rojo.

Cada corredor frena con su inercia, y al que no le alcanza el freno el haz lo agarra moviéndose ("¡te vi!") y se sienta. La cancha se ve en perspectiva, con una cámara que avanza detrás del grupo desde tres metros de alto. Detalle en [juegos/luz-roja-luz-verde.md](juegos/luz-roja-luz-verde.md).

El auditor de física suma sus comprobaciones y pasa 50 de 50:
- a nadie lo agarran quieto;
- el haz los agarra cuando pasa por encima;
- con luz roja nadie más se mueve;
- nunca agarra a la ganadora.

El exigente encontró que con dos personas la presentación quedaba quieta 4,4 segundos, con dos corredores diminutos en las puntas de la cancha. Ahora la cámara entra desde atrás, los carriles se juntan y los corredores calientan en el lugar.

**Salieron del selector** la carrera de cohetes y las balsas de totora, que eran la misma carrera de llamas con otra piel, y el Cierre de Libro, el menos visual. El código sigue y abren con `?demo=`. La ruleta con más de 24 personas pasa ahora a la carrera de llamas.

Y dos arreglos de interfaz que pidió el autor:
- **El resaltado del título.** El recuadro amarillo de "cualquiera puede comprobar" le tapaba las colas a la "q" de la línea de arriba. Se arregló con tres cambios: más interlineado, el resaltado que no sube hasta la otra línea, y el resaltado siempre debajo del resto del texto. El auditor de interfaz lo comprueba ahora por píxeles: dos fotos del título, con y sin el resaltado, y cuenta las letras que el amarillo tapó. Con el CSS viejo marca miles de píxeles; con el nuevo, cero.
- **El logo.** Perdió la sombra morada debajo de las letras, que hacía un relieve que ensuciaba el nombre. El estadio muestra ahora el mismo logo que la cabecera, con la llamita.

### Historia 10.12: La revisión visual: hecho

Resultado (2026-09-30): el autor pidió una revisión visual que revise todo. La herramienta es local y no se versiona. Mira el sitio y los juegos con capturas reales, en escritorio y celular y en los dos temas, con el reloj congelado para caer en el segundo exacto. Devuelve una lista de lo más grave a lo menos grave, cada punto con su evidencia y su arreglo concreto. No toca el código.

En su primera pasada encontró 23 cosas, y se arreglaron casi todas:

- **El resaltado del título** seguía cortando la cola de la "q" de "cualquiera", esta vez por el fondo del renglón de abajo del mismo resaltado. El arreglo anterior estaba a medias. La comprobación por píxeles del auditor de interfaz no lo vio, porque solo miraba las letras de afuera del resaltado. Ahora mira todas: con el CSS de antes falla en los cinco anchos y con el de ahora da cero.
- **El botón principal** de la portada se veía como un link azul del navegador, porque el estilo alcanzaba a `button.primary` y no a `a.primary`.
- **La cabecera** decía "Conectar wallet" al lado de "entrás con Google en dos toques". Ahora dice "Entrar".
- **Trompo.** El mano a mano se anunciaba con la cámara siguiendo al último que salió volando. Ahora corta rápido a los dos.
- **Luz roja, luz verde:**
  - una franja vacía entre los cerros y el pasto al acercarse la cámara;
  - la mitad de abajo vacía;
  - un final lejos y chico;
  - los sentados como fantasmas gigantes delante de la cámara;
  - los nombres amontonados en el celular.
- **Piñata.** El palo flotaba solo: ahora lo sostiene un chico con los ojos vendados. Además, el caramelo que acaba de caer muestra su nombre, y la cámara ya no corta la piñata cuando quedan dos.
- **Aguayo.** En el nudo, los tres últimos quedaban uno detrás del otro. Ahora se ponen lado a lado.
- **Tómbola.** El chip "N.º 4" dibujaba la cara del texto "N.º 4", que no era de nadie.
- **Carrera.** La barra de arriba pisaba el primer carril.
- **Todos los juegos.** El desenfoque de los acercamientos llegaba a volver ilegibles los nombres, y su tope bajó a la mitad.

Y lo menor:
- el selector en cinco columnas, sin fila huérfana;
- "SONIDO: SÍ" en el estadio, como en la página;
- la "RONDA" repetida abajo en el teleférico y la tómbola;
- la bandera que no se dibuja en Windows;
- los "doce" que quedaban;
- datos viejos de `marca.md`, que ahora están medidos: 27 pruebas del protocolo y 20 comprobaciones por juego;
- las tarjetas de la página de juegos, en el orden del selector.

Quedan sin tocar tres cosas menores, a propósito:
- los contadores que bajan un instante antes de que se vea caer al trompo o al bulto;
- la tabla de posiciones chica de la carrera;
- la jerga de Stellar ("path payment", "trustlines") en la página de juegos, que es parte de lo que se enseña.

### Historia 10.13: La piñata, Oruro, la ruleta y la sesión: hecho

Resultado (2026-10-02): el trabajo de un colaborador del equipo en el PR #1, 14 commits. Como todo cambio, pasó por la batería de auditores y por la revisión visual, y entra lo que la pasó:

- **La piñata:** cada caramelo que sale lleva su nombre en grande, y la lista de los que quedan ya no pisa la piñata.
- **Oruro:** cada diablo tiene su etiqueta desde el primer cuadro, unida a él por una línea, y una pasada de lista nombra a todos al menos una vez. El cambio venía con un error de una línea que hacía caer el juego en el primer cuadro y dejaba el sorteo colgado; lo encontró el auditor exigente y se arregló.
- **La ruleta:** sacude la cámara una sola vez, cuando corona al ganador de verdad. Antes sacudía también en la parada falsa y la trampa parecía tan elegida como el ganador.
- **La sesión se recuerda** al recargar: la cuenta de prueba, Varial o Google. Solo se guarda el tipo de sesión, nunca una llave, y al cargar nunca se abre un popup.
- **Animaciones reducidas:** quien las tiene así en su sistema ve el resultado directo, con un aviso y un botón para ver la animación igual.
- **Volver a la pestaña** con el contexto de la placa de video perdido rearma el cartel del ganador.
- **Las miniaturas del selector** se redibujan bien después de que el celular restaura la pestaña.

Quedan afuera, por ahora:

- **Plinko.** Es el juego insignia de los casinos cripto, y Tinkazo se postula a fondos que excluyen todo lo que se parezca a una apuesta. Además la pantalla quedaba casi quieta 18 segundos.
- **El Sapo y el Ahorcado,** que aguantaban hasta 12 personas, y los meetups son de 30 a 50. La revisión visual vio el Sapo como una mesa de póker y sin nombres en la mesa, y el Ahorcado es una horca y deja ver el largo del nombre. Se rediseñan aparte: el Sapo con una clasificatoria que lo lleva a 200 personas, y el Ahorcado como "¿Quién es?", cartas que se dan vuelta con cada letra.
- El Dockerfile, que no se pudo probar en esta máquina, y la configuración local de sus herramientas.

Un arreglo que salió de la revisión: si un juego recibía más nombres de los que sabe contar, el estadio podía quedar colgado. Ahora la entrada común a todos los juegos (`playPixi`) aplica la misma sustitución que el sorteo y pasa a la carrera.

### Historia 10.14: El Sapo y ¿Quién es?, para meetups de 50: hecho

Resultado (2026-10-02): los dos juegos que quedaron afuera en la 10.13 se rediseñaron y entran al selector, que pasa a tener doce. Las dos condiciones del autor:
- **aguantar un meetup de 30 a 50 personas**;
- **no tener nada que se lea como apuesta**.

**La clasificatoria** (`qualifier.ts`, compartida): en la mesa del sapo entran doce agujeros. Con más nombres aparecen todos en una grilla y saltan a la fuente del patio en una a tres oleadas, hasta que quedan doce en la mesa, siempre con los ganadores adentro. La pantalla se mueve desde el primer cuadro.

**El Sapo**, rediseñado en dos pasadas de la revisión visual:
- La mesa ya no es un óvalo de paño verde con una moneda dorada, que se leía como póker: es el cajón de madera con la rana.
- Cada agujero lleva su nombre afuera, anclado por el borde de adentro, con un aro del color de la cara de esa persona.
- Las etiquetas que chocan se alargan ("María Qu.") en vez de repetirse.
- La argolla es amarilla, grande y con agujero.
- El "casi" cae del lado de la rana, con una calcomanía de "¡Casi!".
- El agujero ganador estalla en amarillo.
- En el susto, el último tiro pega en el labio de la rana y rebota adentro.
- Los subtítulos dicen argolla: "ficha" y "token" suenan a casino y a cripto, y un test lo cuida.

**¿Quién es?** reemplaza al Ahorcado:
- La horca y el largo del nombre a la vista no tenían arreglo.
- Ahora son cartas con la cara y el nombre entero. Cada turno pregunta por la letra que más divide, y se dan vuelta las que no coinciden con quien ganó.
- 50 nombres se resuelven en unas seis preguntas.

La tercera pasada de la revisión visual encontró cuatro cosas graves, y se arreglaron:
- **Los nombres en el celular.** Volvían sobre su agujero. Ahora la mesa se achica lo justo para que entren afuera, el que igual no entra se achica él, y la cámara del celular solo se acerca en el último tiro.
- **El ganador de la fila de arriba.** Quedaba debajo del cartel en 5 de 12 semillas. Ahora la cámara lo deja a un 62% del alto, también con el cartel.
- **El foco de ¿Quién es?** Frenaba en la carta anterior a la del ganador, por un error de uno.
- **La miniatura del Sapo en el selector.** Seguía siendo el paño verde con una moneda.

Además:
- Con dos o tres cartas, ¿Quién es? arranca con una pregunta que no da vuelta a nadie, y un sorteo de dos personas deja de ser un subtítulo quieto.
- El amarillo quedó solo para la argolla y el ganador.
- Los textos dicen "ferias y patios" en vez de "chicherías".

Medido con la batería:

| Auditor | Sapo | ¿Quién es? |
|---|---|---|
| Exigente (con 2, 18 y 200 personas) | 20/20 | 20/20 |
| Emoción (arcos en 16 semillas) | Varían: duelo 6, tapada 4, remontada 3, susto 3 | Varían: remontada 4, duelo 2, tapada 5, susto 5 |
| Sonido (hueco máximo) | 3,4 s | 2,4 s |

Interfaz y páginas de lectura pasan enteras.

De paso, un arreglo que encontró el auditor de interfaz: la dirección de la cuenta en la cabecera se cortaba en el celular con algunas direcciones. `button.mini` le ganaba a `.mono` y la letra no era de ancho fijo, así que el ancho dependía de qué letras salían.

### Historia 10.15: Saber cuál es el tuyo: la tarjeta, la leyenda y el auditor de identificación: hecho

Resultado (2026-10-04): salió de la auditoría psicológica de los juegos y de un pedido de producto. La sala tiene que entender qué va a pasar antes de que pase, y cada persona tiene que poder saber en dos segundos si sigue en juego.

**La tarjeta de "cómo se juega"** ([`src/ui/gamecard.ts`](../src/ui/gamecard.ts)):
- Antes de cada juego de un sorteo de verdad o de una demo, a pantalla completa: el nombre, la regla en una frase, cuántos participan, cuántos premios y que el ganador ya salió del número público.
- Dura 3,5 segundos, se salta con un toque, Enter, espacio o Escape, y sus segundos salen del mismo total ("normal" sigue en treinta).
- El motor nuevo se arma mientras la tarjeta está arriba y espera en una compuerta: el reloj del juego corre recién cuando la tarjeta termina.
- Con varios premios, la regla dice cómo se cuentan; en el Sapo, ¿Quién es? y el Teleférico, que cuentan cada premio, la regla va en plural.

**La leyenda de la tómbola:** al lado del bombo, la lista con la bola de cada uno, del color y con el número de la bola, de a páginas si no entra.

**El auditor de identificación** ([`scripts/audit-identidad.mjs`](../scripts/audit-identidad.mjs)): con `?auditar=identidad` el estadio anota la primera vez que se lee cada nombre entero, legible y sin confundirse con otro, antes de que salga el ganador. Pide todos con 8 y nueve de cada diez con 18; con 50, informa. La primera corrida encontró seis juegos donde con 18 personas la mitad no llegaba a ver su nombre.

### Historia 10.16: La Chovena, y pasar lista en los juegos que no la tenían: hecho

Resultado (2026-10-05): el juego cruceño que se pidió (la chovena), en el lugar de luz roja, luz verde. Es el único juego donde la sala se mueve al ritmo: aplaude con la música y se congela con el corte. La ficha completa, con sus fuentes, está en [juegos/chovena.md](juegos/chovena.md).

**El juego** ([`src/games/pixi/chovena.ts`](../src/games/pixi/chovena.ts)):
- Empieza como la coreografía, en dos filas que se toman de la mano y forman la rueda.
- La rueda gira al ritmo y cambia de sentido después de cada corte.
- Cuando la música se corta, los que trastabillan se sueltan y se van a sentar al borde de la plaza.
- Hay un corte falso por sorteo, y una final de dos frente a frente.
- Los cuatro arcos del director tienen su giro, y en la mitad de los cortes trastabilla también alguien que no sale.

**La música chiquitana** (estilo `chovena` en [`src/music.ts`](../src/music.ts)):
- Flauta de caña no temperada, caja con bordón de cuero, bombo con mazo, el violín que dobla y la guitarra.
- 2/4 a negra = 90, en mayor, con la forma A–B–A–B–C–B.
- La receta salió de una investigación con fuentes. Lo que es inferencia (el patrón exacto de la caja y el bombo) está marcado, y tiene que escucharlo alguien chiquitano o cruceño.
- Dos controles nuevos para los juegos: `musicHold()` corta la música en seco, eco incluido, y la suelta en el uno del compás; `musicTempo()` la acelera.

**La ropa y la plaza, con fuentes:**
- Tipoy blanco con las cintas del color de cada persona, y hombres de blanco con sombrero de saó.
- Tierra colorada, casas de adobe con corredor de horcones, un cerro de granito y un conjunto de pífano, caja y bombo.
- Nada religioso ni ceremonial, ni plumas ni lanzas.

**Pasar lista en los demás juegos.** El estadio tiene dos piezas nuevas, `tags()` y `batch()`: los nombres de a tandas de ocho encima de cada uno, repartidos para que no se pisen, en una capa que los juegos no vacían. Las usan la Chovena (en las filas y en el primer baile), el Trompo (mientras bailan antes del primer choque), el Teleférico (en el embarque, encima de cada cabina), el Aguayo (mientras se teje) y la Constelación (mientras se arma el cielo).

La primera pasada de la revisión visual encontró cuatro cosas graves, y se arreglaron:
- **La ropa salía del puesto en la rueda, no del nombre.** "Carlos" bailaba de tipoy y "Elena" de sombrero; en ropa indígena tradicional eso se lee como burla. Ahora sale del nombre, con una lista de nombres comunes y la terminación.
- **Los hombres de espaldas parecían caras negras sin rasgos.** La nuca era toda de pelo; ahora es de piel, con el pelo corto arriba, y la línea de botones solo se ve de frente.
- **El "¡QUIETOS!" tapaba a los que trastabillan.** Ahora va donde no tapa a nadie, o no sale.
- **La imagen de la página de juegos no existía.**

Y otras: los brazos apuntan a los vecinos y la cadena va de mano a mano; el color de las cintas es el de la cara en el nombre; los nombres van con un hilo cuando se corren; se pasa lista en cada baile; la pareja final se encuadra por su tamaño real, así que con doscientos se ve grande; con dos personas arrancan lado a lado y hay un amague más; en el celular la plaza baja y la rueda entra.

La segunda pasada de la revisión visual encontró dos cosas graves y once menores. Cada una se verificó con sus capturas antes de arreglarla:
- **En el celular, el "¡QUIETOS!" quedaba tapado** por el contador, el aviso y la lista de los que salen. **En escritorio, con la cámara cerca, aparecía tarde y saltaba de lugar**: ninguno de sus tres lugares fijos quedaba libre de cuerpos. Ahora el lugar se decide una sola vez, en el cuadro del corte. Es el lugar libre más cercano al medio de la rueda, recorriendo la pantalla de arriba abajo. Cuentan los cuerpos donde están y donde los deja la cámara, el conjunto, el contador, el aviso, la lista y los nombres de ese corte. Si no entra, sale más chico.
- **En la final, la rival salía de cuadro en un instante,** con el ganador señalando a nadie. Ahora se sienta a unos pasos, a la vista, y la mano del que se suelta cae.
- **De las filas a la rueda, los hombres se amontonaban en un costado.** Su fila iba en el sentido contrario al de la rueda y se cruzaban entre ellos. Ahora cada fila va en el sentido de la rueda y gira para un mismo lado, y los de adelante pasan por afuera.
- La cadena sigue a las manos en el tambaleo, y mientras la rueda se cierra ya no cruza el hueco como un palo.
- La rueda de cuatro a seis es más abierta. Con dos, los dos miran a la sala, y el relator no dice que "quedan": están "de la mano".
- Con mucha gente, la pareja final y el ganador se ven más de cerca. El cartel del ganador ya no le tapa las manos, y los nombres del duelo van al doble, para el fondo de la sala.
- En la corona no hay contador ni aviso. En las filas, el nombre de los hombres de adelante va a sus pies. "Cielo", "Socorro" y "Charo" van de tipoy.
- Las capturas de la página se sacan con el reloj fijo ([`scripts/capturas-juegos.mjs`](../scripts/capturas-juegos.mjs)): la oscura y la clara, en el mismo instante. Con el tema forzado (`?theme=`), las doce imágenes de la página de juegos siguen al tema del sitio y no al del sistema.
- En la tarjeta de "cómo se juega", en vertical, la captura de fondo va más borrosa: detrás del Saltar se leía un subtítulo.

La tercera pasada confirmó nueve de esos arreglos y encontró algo grave que trajo el del cartel: en escritorio el "¡QUIETOS!" no salía en casi la mitad de los cortes, y con 18 nunca en el amague. Con nueve en la rueda, en la columna del medio los de atrás y los de adelante se pisan en alto. Ahora:
- **El cartel** busca en el medio y a los costados, y gana el lugar más cercano al medio de la rueda, con un costo por achicarse: más chico en el hueco le gana a grande sobre las casas. Sale en todos los cortes, con 18 a 1280 y a 1440 de ancho y con 60. Cuentan también los sentados al borde y el lugar de los nombres de los que se tambalean, que va más alto. El salto con que aparece nunca lo saca de la pantalla.
- **La cadena al cerrarse la rueda:** siguen de la mano los que ya lo estaban, y los vecinos nuevos se toman cuando sus manos se alcanzan. De tres a seis, la rueda se mide en largos de rueda y los brazos se estiran hasta el vecino, hasta el doble.
- **De las filas a la rueda** quedaba un montón a la derecha: la mujer de una punta iba de la mano del hombre de la otra punta, y las dos puntas daban media vuelta por el mismo costado. Ahora cada hombre va de la mano de las mujeres que le quedan cerca (la lista de los hombres se corre hasta el menor viaje), así las dos filas se abren parejas hacia los dos costados. La primera fila de cada grupo va más lejos del medio.
- **La final en el celular y con 200:** la pareja entra entera a lo ancho y nunca queda encimada, la rival se sienta a unos pasos y la cámara se abre para no perderla, también en la corona.
- El cartel cuenta también adónde va a mirar la cámara cuando empiezan a tambalearse: en el celular, un nombre que subía con el acercamiento quedaba arriba del cartel con su hilo cruzándolo. Si con el lugar de los nombres no entra en ningún lado, entra sin él.
- En el amague, el paso afuera arranca cuando ya soltaron las manos, y con dos es más corto. El nombre del que se tambalea va más arriba, y ningún nombre tapa al conjunto. El relator dice "Jorge e Isabel" y "Pedro u Óscar". La tarjeta de "cómo se juega" va más borrosa también en escritorio.

Medido con la batería, la Chovena:

| Auditor | Resultado |
|---|---|
| Exigente (con 2, 18 y 200 personas) | 20/20 |
| Emoción (16 semillas) | Varían: susto 6, tapada 4, duelo 4, remontada 2 |
| Sonido | 93 efectos y 917 notas de música en 24 s; hueco máximo 0,6 s |
| Identificación | 100% con 8, 18 y 50 |
| Juego, contra drand de verdad | 20/20 |

### Historia 10.17: El audio, medido y no a oído: hecho

Resultado (2026-10-05): se pidió mejorar mucho la música y el sonido, con auditores extremos. Primero una investigación con fuentes (librerías gratuitas, música adaptativa, cómo auditar sin oídos), después un auditor nuevo y recién ahí los cambios, medidos antes y después.

**El auditor de mezcla** ([`scripts/audit-mezcla.mjs`](../scripts/audit-mezcla.mjs)) escucha la señal que sale por el parlante y mide sonoridad integrada (ITU-R BS.1770), pico real, recortes, cuánto se pierde en el parlante de una laptop o un proyector (pasos altos de 150 y 300 Hz) y el golpe del ganador (el medio segundo después del cartel contra el de antes).

**La primera medición** encontró dos problemas en los doce juegos: en un parlante chico se perdían de 4,1 a 4,9 LU (el bajo y los bombos vivían entre 48 y 95 Hz), y el ganador sonaba entre 4 LU más bajo y 6 LU más alto que lo que venía sonando.

**Los cambios:**
- **El respiro**: cada juego corta la música 0,4 segundos reales antes de coronar, con su propio reloj, y el remate la vuelve a abrir.
- **Los graves**: el bajo lleva una sierra bajita que le da armónicos, cada bombo un golpe de cuerpo cerca de 200 Hz, y menos cola grave.

| Medida | Antes | Después |
|---|---|---|
| Pérdida en un parlante de 150 Hz | 3,5 a 4,9 LU | 2,6 a 3,5 LU |
| Pérdida en uno de 300 Hz | 3,9 a 6,8 LU | 3,1 a 4,7 LU |
| El ganador contra lo de antes | −4,1 a +29 LU | +6,5 a +50 LU |
| Comprobaciones | 57/84 | 84/84 |

La sonoridad quedó pareja entre juegos (de −27,8 a −29,1 LUFS) y nada recorta. El umbral de 150 Hz no tiene norma: se calibró con esta mezcla y hay que ajustarlo midiendo parlantes reales.

---

## Épica 12: El sitio cuenta el proyecto

### Historia 12.1: Páginas de lectura: hecho

Como alguien que llega por un enlace y no sabe qué es esto,
quiero entender qué hace Tinkazo, cómo se ve y hasta dónde llega,
sin tener que usarlo primero ni leer el repositorio.

**Criterios de aceptación:**

**Dado** el sitio construido
**Cuando** abro `/juegos.html`, `/historia.html` o `/seguridad.html`
**Entonces** cada una carga sin scroll horizontal en celular, en los dos temas y en los dos idiomas
**Y** la de juegos muestra la captura real del estadio de cada juego
**Y** todas llevan el mismo pie de navegación, con blancos de toque de 44 px.

Resultado (2026-09-22): tres páginas nuevas más la de precios, todas sobre `src/pagina.ts`. Las capturas salen de `?pose=<juego>`, que es la escena fija pensada para eso, convertidas a webp (264 KB las doce, entre tema claro y oscuro). `pnpm check:paginas` las revisa como las mira alguien ·doce vistas y los dos idiomas· y corre en la integración continua. De paso: Open Graph en cada una, `sitemap.xml` y `robots.txt` que deja fuera la página de verificación, porque cada comprobante es de alguien.

### Historia 12.2: Términos, privacidad y las bases del sorteo: hecho

Como organizadora que va a sortear en su país,
quiero unas bases para publicar antes de sortear y saber qué hace Tinkazo con los datos,
para que el sorteo se vea serio y nadie me pregunte lo que ya está escrito.

**Criterios de aceptación:**

**Dado** una lista sellada
**Cuando** toco "Copiar las bases"
**Entonces** se copia un texto en el idioma de la página con el premio, cuántos participan y cuántos ganan, la huella completa, la fecha del sello, la ronda y la hora en que se publica, el sorteo y la red si quedó anclado, y cómo se verifica
**Y** dice que participar es gratis y que quien organiza responde por el premio
**Y** si el navegador no deja copiar, el texto queda a la vista
**Y** hay una página `/terminos.html`, en los dos idiomas, que dice lo que el sitio hace con los datos y lo que no.

Resultado (2026-09-26): sale de la investigación de [legal.md](legal.md). Casi todas las normas piden reglas claras antes de sortear, y Tinkazo ya sabía casi todo. Las bases tienen una ventaja más: publicadas en Luma o en un grupo antes de sortear, dejan anotado cuál es el sorteo que vale, que es lo que [seguridad.html](../seguridad.html) dice que hace falta contra la selección del compromiso. El texto sale de `T[lang].rules` y lo cubren seis tests. La página de términos entra en `check:paginas`.


### Historia 12.3: Una portada, tus sorteos y el costo de hoy: hecho

Como alguien que llega por primera vez, o que vuelve con su cuenta,
quiero entender qué es Tinkazo, ver un sorteo sin crear nada y encontrar mis sorteos en cualquier equipo,
sin que el sitio se sienta de una sola página.

**Criterios de aceptación:**

**Dado** alguien sin cuenta
**Cuando** abre `/`
**Entonces** ve una portada con el producto, los doce juegos y una demo que corre sin cuenta y no graba nada
**Y** con la cuenta conectada la misma dirección es la herramienta, con "Nuevo sorteo" y "Mis sorteos"
**Y** un sorteo sellado y sin sortear se retoma desde "Mis sorteos" después de recargar, sin sellar otra lista
**Y** todas las páginas tienen el mismo menú y recuerdan el idioma elegido.

Resultado (2026-10-03): el autor sentía el sitio "muy básico". La herramienta vivía mezclada con la presentación y la cabecera no tenía menú.

- **La portada y la herramienta en la misma dirección.** Google vuelve a `/` después del login, así que con dos direcciones quien acababa de entrar caía en la portada. Sin cuenta, `/` es la portada:
  - una partida real en el hero;
  - "Entrar y sortear" y "Ver una demo";
  - los doce juegos con su miniatura animada, cada uno abre su demo;
  - por qué creerle, para quién, los números medidos y las preguntas frecuentes.

  Con la cuenta conectada, `/` es la herramienta. `#sortear`, `#mis-sorteos` y `#portada` eligen a mano.
- **Mis sorteos.** Cada sorteo es una tarjeta con su estado, el premio, cuántas personas y quién ganó. Los que están sellados y sin sortear traen "Sortear ahora", que repone la lista guardada en el equipo y deja el selector listo. Antes, si el equipo del proyector recargaba la página después de sellar, había que sellar otra lista, y dos sellos para el mismo evento es el patrón que la página de seguridad presenta como el ataque abierto.
- **Cómo funciona.** Cinco pasos sin jerga, qué queda guardado y dónde, y qué hacer si no confiás en Tinkazo.
- **El menú** en todas las páginas, con la cuenta a la vista ("Mi cuenta" o "Entrar"). El idioma se recuerda entre páginas y la primera vez sigue al navegador. Una demo nunca graba nada, aunque haya una cuenta abierta.

**El costo, medido de nuevo.** Se selló y sorteó, y lo cobrado en Horizon no coincidía con lo publicado. Con el mismo contrato:
- un sorteo cuesta hoy **0,76 XLM** (0,42 el sello, 0,34 el sorteo), unos 16 centavos;
- el 16 de septiembre costaba 0,18.

Casi todo es renta de almacenamiento y la tarifa la pone la red. Se corrigió en la portada, en precios, en los README, en la marca, en los despliegues y en el pitch. El requisito NFR-3 (menos de 0,25 XLM) hoy no se cumple en testnet, y queda dicho en el PRD: en mainnet se mide al desplegar.

**La información, verificada.** Una revisión, afirmación por afirmación, contrastó todo lo que dicen las páginas públicas con el código y los documentos. Lo que cambió:

- **Testnet se borra el 16 de diciembre de 2026, y ahora se dice.** Lo dicen precios, términos, seguridad y la verificación de un comprobante de testnet. Varias frases prometían que el registro dura para siempre: eso es en mainnet, mientras se pague la renta.
- **La verificación distingue** un sorteo que el contrato no tiene de una red que no contesta. Antes los dos decían "no es señal de que algo esté mal" y mostraban la tarjeta del ganador.
- **Promesas medidas:** "cada paso se puede comprobar" en vez de "no hace falta confiar en nadie". Seguridad nombra los dos ataques abiertos, el de sellar varias listas y el de inflar la lista antes de sellar, y aclara que la página ve los sellos repetidos de la misma cuenta, no de otras.
- **Antes, drand lo firmaba:** una red de organizaciones independientes, y ni quien organiza ni Tinkazo lo eligen. Son cuatro relays que se rotan; no se consultan todos.
- **Detalles exactos:**
  - qué guarda la cadena (también la cantidad, el premio y la dirección de quien organiza);
  - que con Google, Pollar recibe el nombre, el correo y la foto;
  - que avisar por WhatsApp hace pasar la lista por WhatsApp;
  - que el plan gratis no tiene tope de participantes.
- **Tarjetas de historia** ajustadas a su cita: la entrada de Oruro dura veinte horas, no se repite; la hora del Pacífico en la caída de 2019; un anchor no es un nodo por donde rebota un pago.
- **Los textos de respaldo del HTML** quedaron iguales al diccionario en español: son los que ven los buscadores y quien navega sin JavaScript. Una demo con la cuenta abierta ya no queda anotada en "Mis sorteos".


### Historia 12.4: Todo a la vista antes de que exista el número: hecho

Como participante de un sorteo,
quiero ver la lista antes de que se selle y encontrarme en ella,
para darme cuenta a tiempo si falto o si alguien está dos veces.

Resultado (2026-10-04): lo que queda abierto en Tinkazo no es cripto, es humano: armar mal la lista antes de sellar, o sellar varias veces y mostrar la que conviene. Otros sorteos verificables tienen el mismo límite. UVS lo dice textual: prueba que se siguieron las reglas publicadas, no que las entradas fueran honestas. La respuesta es poner todo a la vista antes de que exista el número.

- **La lista a la vista de la sala.** "Mostrar la lista en grande" la pone a pantalla completa en el proyector, numerada, con los repetidos marcados ("Ana Vargas" y "ana vargas"), el principio de la huella y un QR. El QR abre `lista.html` en el celular de cada uno, con un buscador. La lista viaja en el fragmento del enlace, como el comprobante. Cuando se sella, la huella tiene que empezar igual que la que se mostró.
- **Buscarse en el comprobante:** "estás en el puesto 37 de 120", y avisa si el nombre aparece dos veces.
- **El número del sorteo bien grande durante la espera,** para que quede en las fotos antes del número que decide.
- **La misma lista sellada por otra cuenta,** marcada en la verificación. La lista de ejemplo no alarma: la sella cualquiera que prueba el sitio.
- **"Verificalo sin nosotros"** en Cómo funciona: el contrato en stellar.expert, la ronda en la API pública de drand y la cuenta en el protocolo.

Quedan para un contrato v2, en otra dirección (en mainnet va este mismo, sin cambios):
- un solo sorteo abierto por cuenta;
- la cancelación pública;
- la ronda que pone el contrato;
- la lista ordenada en el protocolo v3.

### Historia 12.5: El primer sorteo sin trabas, y "¿Cómo se usa?" siempre a mano: hecho (rama c/onboarding)

Como organizador que entra por primera vez, quizá con el celular y en un evento ruidoso,
quiero entrar, pegar mi lista y sortear sin dudar qué tocar, y poder volver a ver cómo se usa,
para hacer mi primer sorteo rápido y sin miedo de grabar algo por error.

Resultado (2026-10-22): el diseño salió de tres propuestas y dos jueces; la regla y lo que mide cada auditor, en [ux.md](ux.md), "El primer sorteo y el tutorial".

Criterios de aceptación:
- **Dado** que llego a la portada sin cuenta, **cuando** toco "Entrar con Google y sortear", **entonces** voy directo a Google (sin la ventana de cuatro caminos) y al volver estoy en la herramienta. Sin Pollar o desde el navegador de una app, se abre la ventana, con el correo primero en el segundo caso. "Otras formas de entrar" abre la ventana de siempre.
- **Dado** que abro la ventana de ingreso, **entonces** Google está primero y grande, el correo después, y la billetera y la cuenta de prueba plegadas en "Más formas de entrar"; en una pantalla táctil ningún campo toma el foco.
- **Dado** que estoy en la herramienta sin cuenta, **entonces** la cuenta es una línea con su botón secundario; mientras se retoma una sesión guardada dice "Retomando tu cuenta…" sin ofrecer entrar.
- **Dado** que la lista está vacía, **entonces** lo único del color de la casa es "Pegar lista"; **cuando** la pego, el cuadro no se queda con el foco en el celular y lo único de color pasa a ser la tecla de sellar, que dice cuántos sella ("Sellar los 20 nombres"). Desde el 18 de diciembre de 2026 no lleva ninguna línea debajo: lo que se sella lo dice la tecla.
- **Dado** que toco la tecla de sellar sin cuenta y entro, **entonces** veo "Ya entraste. Sellá tu lista de N personas." con el foco en el botón, y nada se sella solo.
- **Dado** cualquier paso del sorteo nuevo, **cuando** toco "¿Cómo se usa?", **entonces** se abre en el lugar (empuja, no tapa) en la tarjeta de mi paso, sin botones de color adentro; Escape lo cierra y el foco vuelve al botón. Está también en el menú "Más" de todas las páginas. Nunca se abre solo, ni en la demo ni en el ensayo.
- **Dado** que pruebo con un ejemplo, con o sin cuenta, **cuando** sello y sorteo, **entonces** nada va a la cadena, nada queda en Mis sorteos ni en el servicio de enlaces cortos, el premio no se recuerda y mi borrador vuelve al salir; se ve que es un ensayo (banda, línea que guía, "ENSAYO: no se graba" en el estadio) y al final "Sortear con mi lista". "Cargar ejemplo" no se ve en una red con contrato.
- **Dado** que espero el número, **entonces** no leo "ronda", "faro" ni "transacción" en el camino del sorteo.

Pruebas: `src/ensayo-modo.test.ts` (el ensayo no graba: la decisión y la capa de la cadena), `src/ui/pasos.test.ts`, `src/ui/index-textos.test.ts`; `scripts/audit-primer-sorteo.mjs` (de punta a punta, con la red anotada), `scripts/audit-flujo.mjs` (paso 0, lista vacía) y `scripts/audit-ui.mjs` (el tutorial en cuatro pantallas y a 200 %).

Los eventos del embudo de esta interfaz los cuenta el contador anónimo (`src/contar.ts`, apagado hasta encenderlo): `tutorial_open` {step, from} al abrir "¿Cómo se usa?" (`src/ui/tutorial.ts`) y `practice_done` {kind} cuando el ensayo (`tinkazo:ensayo-fin`) o la demo llegan al ganador; de la práctica no sale nada más (`enPractica()` es `sinGrabar()`).

---

## Épica 11: Recordatorios y aviso a los ganadores

Salvo el historial desde la cadena (11.1), el comprobante rearmado (11.2) y la lista desde el export de Luma (11.3), no hay nada de esto todavía y no hace falta para el evento. Queda escrito para no volver a discutirlo desde cero.

El sitio no tiene servidor ni base de datos: todo vive en el navegador y en la cadena. Hasta la 11.1 el historial de sorteos vivía solo en `localStorage` y se perdía al borrar los datos del sitio. El aviso al ganador sigue siendo un enlace que el organizador manda a mano.

Lo que pediría un servidor de verdad: avisar por correo a quien ganó sin que el organizador tenga que copiar nada, recordar un sorteo programado, y que el historial sobreviva a cambiar de equipo. Las tres cosas tienen el mismo costo: dejar de ser un sitio estático.

Hay un camino intermedio que no lo requiere y conviene medir antes: **reconstruir el historial desde la cadena**. Los sellos están en el contrato, la cuenta que los firmó es la del organizador, y `getLedgerEntries` no tiene ventana temporal. Eso devuelve el historial en cualquier equipo con la misma cuenta, sin servidor y sin base de datos. Lo que no resuelve es el correo.

### Historia 11.3: Del export de Luma a la lista, solo los que fueron: hecho

Como organizadora que exporta los inscritos de Luma al final del evento,
quiero sortear entre los que hicieron check-in y no entre todos los inscritos,
para que no gane alguien que no vino.

**Criterios de aceptación:**

**Dado** un CSV con una columna de asistencia (el `checked_in_at` de Luma, o un estado como "Checked In")
**Cuando** lo subo
**Entonces** la lista queda con los que fueron, y la nota dice cuántas filas tenía el archivo y cuántas entran
**Y** si nadie hizo check-in, o lo hicieron todos, no se filtra nada
**Y** puedo cambiar el filtro: todas las filas, las que tienen algo en una columna, o las que tienen un valor de una columna de pocos valores, como el estado de la inscripción
**Y** el archivo no sale del navegador.

Resultado (2026-09-26): `suggestFilter`, `filterChoices` y `filterRows` en `src/ui/csv.ts`, con seis tests más, y el selector "¿Quiénes entran?" al lado del de la columna. Los correos del archivo siguen sin usarse: son el paso 2 de [premios.md](premios.md). Falta probarlo con un export real de Luma; el formato de los tests sigue las columnas conocidas (`name`, `approval_status`, `checked_in_at`).

Después (2026-09-29): **probado con un export real de Luma**, el de un taller con 67 inscritos. Trae 35 columnas (`guest_id`, `name`, `first_name`, `last_name`, `email`, `approval_status`, `checked_in_at`, `utm_*`, los identificadores de clic de cada red, `qr_code_url`, `amount`, `ticket_name` y más), viene con BOM y con fin de línea de Windows, y el filtro acertó solo: hicieron check-in 35, así que sin filtro la mitad de las chances iban a gente que no estaba. Lo que el archivo real enseñó y los tests no tenían: los cuatro estados de Luma (`approved`, `pending_approval`, `invited`, `declined`), gente inscrita dos veces con dos correos que vino una sola vez, nombres escritos todo en minúsculas o todo en mayúsculas, y un selector de filtros lleno de ruido ("con algo en first_name").

Con eso, los dos selectores de al lado del texto se volvieron **una ventana de importar** (`src/ui/importer.ts`): muestra el archivo entero con una casilla por fila, propone "los que vinieron", "los aprobados" o "todos" con cuántos deja cada uno, dice quién queda afuera y por qué, deja buscar y marcar a mano (alguien que vino y no le hicieron check-in), arregla las mayúsculas de lo que llegó todo igual, y ante dos filas con el mismo nombre pregunta si es la misma persona o son dos (numeradas, porque la lista canónica funde los duplicados exactos). Se abre con "Subir CSV", con "Desde Luma" o soltando el archivo sobre la sección, y "Editar selección" la vuelve a abrir como quedó. Los correos solo aparecen, enmascarados, en las filas repetidas. Ocho tests más en `csv.test.ts`, con un export de datos inventados que copia los casos del real. El archivo real no se versiona: el `.gitignore` ignora los CSV de la raíz.

### Historia 11.2: Rearmar el comprobante de un sorteo traído de la cadena: hecho

Como organizadora que abre su historial en otro equipo,
quiero volver a armar el comprobante de un sorteo que hice en otro lado,
para poder compartirlo aunque este navegador no lo tenga.

**Criterios de aceptación:**

**Dado** un sorteo del historial que vino de la cadena, sin comprobante
**Cuando** pego la lista de ese sorteo
**Entonces** el sitio calcula su huella, la compara con la que está en el contrato y, si coincide, devuelve el enlace del comprobante de siempre
**Y** si la lista no es la que se selló, lo dice y no arma nada
**Y** si la cantidad de nombres no coincide, lo dice con los dos números.

Resultado (2026-09-22): `src/ui/rebuild.ts`, con su diálogo y cinco tests. La huella hace de prueba: no se puede rearmar el comprobante de otro sorteo ni con una lista parecida, y el orden importa porque la lista canónica no se ordena.

### Historia 11.1: El historial desde la cadena: hecho

Como organizadora que entra con la misma cuenta desde otro equipo,
quiero ver los sorteos que ya hice,
para no depender de la memoria de un navegador.

**Criterios de aceptación:**

**Dado** una cuenta que ancló sorteos desde otro equipo
**Cuando** la conecto en un navegador sin nada guardado
**Entonces** "Tus sorteos" muestra esos sorteos, marcados como traídos de la cadena, con fecha, premio, cantidad de personas y el puesto de quien ganó
**Y** un sorteo que este equipo ya conoce no se duplica: gana la fila del equipo, que tiene los nombres
**Y** si la cadena no responde, el historial muestra lo del equipo y no afirma nada más.

Resultado (2026-09-21): `sealsOnChain` en `src/stellar/seals.ts` lee `NextId` de la instancia del contrato y recorre `Raffle(id)` de los más nuevos para atrás, doscientas claves por llamada, con techo en dos mil sorteos. Después pide `Draw(id)` solo de los de esa cuenta que ya se sortearon. `mergeWithChain` en `src/ui/history.ts` junta las dos fuentes por id y huella: el id solo no alcanza, porque si el contrato se redespliega los ids vuelven a arrancar desde 1. El CSV suma la columna `origen`.

Probado contra testnet: desde un navegador vacío, la cuenta `GBZQ…DSQY` trae sus seis sorteos en dos segundos, con los ganadores de los sorteos #39 y #40 tal como están en el contrato. Los tests de red se corren a mano con `TINKAZO_RED=1 pnpm test`.

Límites que quedan dichos en el código: los nombres no están en la cadena, así que de un sorteo traído se sabe el puesto de quien ganó y no su nombre, y no hay comprobante para abrir; y una entrada cuyo alquiler se venció se archiva y deja de aparecer hasta que alguien la restaure.

Corrección (2026-10-25): el historial solo leía el contrato vigente. Al pasar el sitio a un contrato nuevo, los sorteos de antes quedaron en el anterior y, en otro equipo o con los datos del navegador borrados, la cuenta de prueba `GBZQ…DSQY` veía 1 de sus 48 sorteos (los otros 47 están en `CD2S…RENH`). `sealsOfAccount` (`src/stellar/seals.ts`) recorre ahora todos los contratos oficiales de la red (`contratosOficiales`): el vigente y los anteriores, de estos últimos solo hasta su `ultimoId`, porque lo que se selle en ellos después no es un sorteo de Tinkazo. Cada sello conserva la dirección de su contrato (`contract`), y de ahí salen el comprobante que se rearma, la columna `contrato` del CSV y el emparejamiento con lo que recuerda el equipo: el número de sorteo arranca en 1 en cada contrato, y el #12 solo no dice de cuál es. El techo de dos mil sorteos es por contrato, y si algún contrato lo pasa, Mis sorteos lo dice ("Mostramos los sorteos más recientes. Hay sorteos más viejos que no entran en esta lista."); antes la lista se cortaba sin avisar, y no se avisa cuando no se corta (con la lista vacía pero cortada, la sección se queda para decirlo en vez de "todavía no hay sorteos"). Si no se puede preguntar a algún contrato no se afirma nada y se vuelve a intentar; un contrato cuya instancia se archivó se salta. Probado contra testnet, solo lectura: los 48 sorteos de la cuenta, 47 del anterior y 1 del vigente, los mismos que cuenta Horizon. Pruebas sin red en `src/stellar/seals-contratos.test.ts` y `src/ui/history.test.ts`, con un RPC de mentira (`src/stellar/rpc-falso.ts`). Queda pendiente que el historial del navegador guarda como mucho 200 filas y descarta las más viejas sin avisar.

Lo mismo, el mismo día, en la página de verificación: los otros sellos del organizador ya no salen de los eventos del RPC, que duran siete días, sino de `sealsOnChain`, así que aparecen todos. Y se marcan solos los que repiten la huella de la lista (la forma directa de la selección del compromiso) y los que tienen la misma cantidad de gente con otra huella, que es lo que queda si alguien reordena los nombres. Detalle en [amenazas.md](amenazas.md).

---

## Sobre pagar a los ganadores con USDC

Se evaluó y **no entra en v2**, por una razón que no es técnica.

La promesa del producto es que, salvo el registro de equipos de un evento con cupones, **los participantes no necesitan nada**: ni wallet, ni cuenta, ni saldo, ni saber qué es Stellar. Alguien pega una lista de nombres y sortea. Pagar el premio en USDC rompe eso: para cobrar, quien gana necesita una cuenta de Stellar, una trustline al USDC de Circle y entender qué acaba de recibir. En un evento con cincuenta personas eso convierte un momento de dos segundos en una fila.

Y hay un segundo costo, más serio: hoy el contrato **no custodia valor**. No tiene admin, no se puede actualizar y no tiene fondos. Eso es lo que hace que la auditoría quepa en una tarde y que la promesa sea creíble. Cualquier cosa que ponga dinero adentro cambia el modelo de amenazas por completo y obliga a un tipo de auditoría que hoy no tenemos.

Si algún día se hace, el camino es no custodiar: Pollar ya expone `setTrustline` y `sendPayment`, así que el organizador podría pagarle al ganador desde su propia cuenta, con el sorteo como comprobante. El contrato no se entera y sigue sin tocar dinero.

Actualización (2026-09-25): hay una propuesta que respeta las dos razones de arriba, en [premios.md](premios.md). El premio va de la cuenta del organizador a un saldo reclamable con vencimiento, el ganador lo cobra desde un enlace entrando con Google, y ni el contrato ni un servidor nuestro tocan el dinero. Está para discutir, no aprobada.

Actualización (2026-10-22): esa propuesta se pospuso. Hoy Tinkazo decide a quién le toca y no mueve dinero; [premios.md](premios.md) cuenta por qué, lo que quedó en pie (la importación de Luma y los avisos) y la opción que sigue abierta para más adelante: una constancia de entrega, por ejemplo con un pago en USDC de la cuenta de quien organiza a la de quien ganó, sin que Tinkazo lo custodie.

---

## Fuera de alcance (v2)

Importación desde Luma y Eventbrite · lista opcional en la cadena · sponsor mode · avatares generados · firmar con la passkey de Pollar (cuando soporte `signAuthEntry` con C-addresses). Sellar con una passkey propia ya está hecho, sin Pollar (D-32 en [architecture.md](architecture.md)).
