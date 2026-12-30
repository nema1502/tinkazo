# Cómo se trabaja en Tinkazo

Gracias por querer ayudar. Esta guía dice cómo se propone un cambio, cómo se revisa y qué no se sube nunca. El reparto del trabajo entre quienes tienen permiso de escritura está en [Las zonas](#las-zonas), más abajo.

Si lo que encontraste es una falla de seguridad, no abras un issue. Seguí [SECURITY.md](SECURITY.md).

Quienes participamos seguimos el [código de conducta](CODE_OF_CONDUCT.md).

## Antes de empezar

1. Buscá si ya hay un issue o un pedido sobre lo mismo. Si lo hay, comentá ahí en vez de abrir otro.
2. Si no lo hay, abrí un issue con el formulario que corresponda. Conviene esperar una respuesta antes de escribir mucho código, para no trabajar en algo que no va a entrar: un cambio que nadie pidió puede quedar sin unir, y es una pena que pase después de horas de trabajo.
   - El título del issue dice qué pasa, en unos 80 caracteres como mucho y sin números de issue ni de pedido. Por ejemplo, *La sala no cierra cuando se va la última persona*.
   - Cada formulario le pone su tipo al issue: Bug para algo que falla, Feature para una mejora y Task para un trabajo del equipo. El tipo reemplaza a las etiquetas en inglés que se usaban antes.
3. Un issue tiene un solo dueño, la persona asignada. Si el issue tiene responsable, preguntale en el mismo issue antes de empezar. Si pasan unos días sin respuesta, avisá ahí mismo y la dirección decide quién sigue.
4. Un pedido por issue, y chico. Si el issue es grande, se parte en issues antes de empezar.

Antes de probar en el sitio, cada persona del equipo abre [tinkazo.app/?nocontar=1](https://tinkazo.app/?nocontar=1) una vez en cada navegador y comprueba el aviso. Así sus pruebas no suman a las visitas ni a los conteos del sitio. La marca queda en ese navegador: si borrás los datos del sitio, repetí el paso. Safari borra lo guardado después de siete días sin entrar, y ahí también hay que repetirlo. Los avisos de error salen igual con la marca puesta. Para quitarla, abrí [tinkazo.app/?nocontar=0](https://tinkazo.app/?nocontar=0).

## Las zonas

Somos tres con permiso de escritura: [@nema1502](https://github.com/nema1502) lleva la dirección, [@GuidoSV7](https://github.com/GuidoSV7) el frente y [@muimui69](https://github.com/muimui69) los servicios. La dirección pone en cada issue la etiqueta de su zona (`zona:frente`, `zona:servicios` o `zona:dirección`) al clasificarlo, así que un issue nuevo puede esperarla un tiempo.

| Zona | Quién la lleva | Carpetas y archivos | Se pregunta antes de tocar |
|---|---|---|---|
| Frente | [@GuidoSV7](https://github.com/GuidoSV7) | Las páginas de lectura (`juegos.html`, `precios.html`, `como-funciona.html`, `historia.html`, `seguridad.html`, `terminos.html` y `marca.html`) y las páginas de sorteo para cada uso (`sorteo-en-clase.html`, `sorteo-para-eventos.html`, `sorteo-para-meetup.html`, `sorteo-verificable.html` y `ruleta-de-nombres.html`), la portada y la cabecera (`index.html`, `src/styles.css`), los juegos (`src/games/`), la interfaz de `src/ui/` salvo lo de la dirección, el armado de campañas (`crear-campana.html`, `src/campana/crear/`), las imágenes de `public/juegos/` y lo que suena (`src/sound.ts`, `src/music.ts` y los instrumentos de `src/sonidos/`) | Ningún audio nuevo se prende sin que alguien lo escuche. `public/marca/coleccion` no se toca |
| Servicios | [@muimui69](https://github.com/muimui69) | Los servicios de `workers/` (con cómo baja el sitio los archivos del servicio de música), la integración continua (`.github/workflows/` y `.github/dependabot.yml`), las dependencias, los datos de la cadena (`scripts/metricas-cadena.mjs`, `docs/metricas/`) y los guiones de datos de `scripts/` | El despliegue de cualquier servicio, los flujos con secretos y `.github/workflows/release.yml` |
| Dirección | [@nema1502](https://github.com/nema1502) | El protocolo y el contrato (`contracts/`, `src/protocol/`, `docs/protocolo.md`, `docs/vectors.json`, `docs/protocolo-v3.md`, `docs/vectors-v3.json`), lo que se sella, la espera y el sello (`src/ui/freeze.ts`, `src/ui/espera.ts`, `src/ui/sello-seguro.ts`, `src/ui/anchor.ts`), el ingreso con cuenta (`src/stellar/wallet-pollar.ts`, `src/ui/wallet-ui.ts`), el dinero (pagos, premios, retiros y lo que paga el servicio de comisiones), los secretos, `vercel.json`, la operación de producción, el auditor de flujo (`scripts/audit-flujo.mjs`) y la integración de pedidos | Todo lo de esta fila se pregunta antes en el issue |

En los pedidos, la etiqueta de zona se pone sola según las carpetas que tocan, con el reparto de esta tabla (está en [.github/labeler.yml](.github/labeler.yml)). Lo que no figura en la tabla se pregunta en el issue antes de tocarlo. Un issue con la etiqueta `espera otra rama` depende de un trabajo que todavía no entró a `main`: no se empieza hasta que el issue avise que esa rama entró.

## Ramas

- La rama nace de `main` al día y el pedido apunta a `main`. No se apilan pedidos sobre otra rama.
- El nombre lleva el tipo de cambio, el número del issue y de qué trata, por ejemplo `fix/issue-123-cierre-de-sala`. Los tipos y cuándo se usa cada uno están en [docs/git/workflow.md](docs/git/workflow.md).
- Si `main` avanzó mientras trabajabas, traé los cambios a tu rama con rebase antes de pedir la revisión. La rama principal exige estar al día y no acepta commits de unión. Para subir la rama después de un rebase se usa `git push --force-with-lease --force-if-includes`, nunca `--force` a secas.

## Commits

- En español, con tildes, y con una primera línea de 72 caracteres o menos que dice qué cambia desde quien usa lo que se arregla o se agrega. Por ejemplo: `La sala deja de gastar el tope de conexión con quienes esperan`.
- Un commit por idea. Si un arreglo toca algo que el issue no pide, va en su propio commit.
- Cada commit lleva tu autoría. Si la dirección necesita arreglar algo de tu pedido antes de unirlo, lo hace en commits aparte y no reescribe los tuyos. Si un pedido se une con squash, el commit que queda lleva la autoría de quien abrió el pedido.
- Los mensajes no llevan líneas de coautoría ni de atribución.

## El pedido

- Abrilo en borrador mientras trabajás y pasalo a listo cuando lo que corriste está en verde.
- Apunta a `main` y trae la plantilla completa: qué cambia, por qué, a qué issue se refiere, cómo se comprobó y qué despliega o configura al unirse.
- Cada pedido trae sus pruebas.
- Si el pedido no cumple todo el issue, escribí `Refs #N`. Escribí `Closes #N` solo cuando el issue queda hecho entero.
- Si cambia algo que se ve, traé capturas en escritorio y en celular, en los dos temas, y la salida de `node scripts/audit-ui.mjs --exigir-mundo --sin-juegos` y de `pnpm check:paginas` cuando corresponda. Si toca un juego, la batería de ese juego.
- Unir un pedido a `main` publica el sitio en tinkazo.app de inmediato, así que se revisa como si ya estuviera en vivo. Los servicios de `workers/` y el contrato no se despliegan solos. Lo que despliega un servicio, cambia un secreto o toca producción se coordina antes con la dirección, en el issue.

## Qué se corre antes de pedir la revisión

Hace falta Node 24 y pnpm 11. El contrato usa la versión de Rust que fija `rust-toolchain.toml`.

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build
```

Para revisar lo que se ve, armá con [las variables del sitio publicado](docs/en-tu-compu.md#la-cara-del-sitio-publicado) en lugar de usar `pnpm build` solo.

Según lo que tocaste:

- Texto que lee la gente: `pnpm check:escritura`, `pnpm check:glosario` y `pnpm audit:palabras`.
- Las páginas de lectura: `pnpm check:paginas` contra el sitio construido.
- Lo que se ve: `node scripts/audit-ui.mjs --exigir-mundo --sin-juegos` contra el sitio construido. La revisión automática de tu pedido no lo corre: corrélo vos y pegá la salida. Con `--exigir-mundo` falla si el armado trae la cara anterior.
- Un juego: la batería de ese juego, explicada en [docs/juegos.md](docs/juegos.md).
- El contrato: `cargo test --workspace`.
- El protocolo: el sitio y el contrato tienen que pasar los mismos vectores de [docs/vectors.json](docs/vectors.json), y los códigos de error del contrato no se renumeran nunca. La v3 ([docs/protocolo-v3.md](docs/protocolo-v3.md)) tiene los suyos, [docs/vectors-v3.json](docs/vectors-v3.json), que pasan la referencia y el contrato v3 (`contracts/raffle-v3`).

## La revisión automática

Cada pedido corre la integración continua. Para unir a `main` se exigen, además de la revisión de la dirección que se cuenta más abajo:

- La comprobación `Sitio (Vite + TypeScript)`, que resume las pruebas, los tipos, la construcción y las comprobaciones de las páginas.
- La comprobación `Contratos Soroban`.
- Que tu rama esté al día con `main`.

Si una comprobación falla, el pedido no se une. Mirá el registro, arreglá y volvé a subir. Si la falla parece ajena a tu cambio, decilo en el pedido.

Además, cada pedido pasa por `Forma del pedido`, `Etiquetas de zona` y `Revisión de dependencias`, que solo avisan y terminan siempre en verde: no frenan la unión.

La forma del pedido mira que la rama siga [la guía de ramas](docs/git/workflow.md), que el título tenga 72 caracteres o menos, que el cuerpo enlace su issue con Closes o Refs y que no traiga líneas de coautoría ni de atribución. La revisión de dependencias avisa si una dependencia nueva, o una que sube de versión, trae un aviso de seguridad conocido. Lo que encuentran aparece como aviso en el pedido y en el resumen de la corrida, con cómo arreglarlo. Conviene arreglarlo antes de pedir la revisión.

Los pedidos desde una copia propia del repositorio esperan que la dirección apruebe cada corrida de la revisión automática antes de empezar. Es normal.

## Cómo se revisa y se une

La dirección revisa cada pedido y lo une con su permiso de administración, con rebase o con squash y nunca con un commit de unión, para que la historia de `main` quede lineal. Para que un pedido entre hacen falta las tres cosas juntas: las comprobaciones en verde, la rama al día con `main` y la revisión de la dirección, que es la única que une los pedidos.

Si hace falta arreglar algo de tu pedido, la dirección lo hace en commits aparte sobre tu rama. A veces junta varios pedidos en un paquete para integrarlos juntos, y conserva la autoría de cada uno. En ese caso el issue lleva la etiqueta `en integración` y nadie más lo toma, tu pedido figura como cerrado y no como unido, y la dirección confirma en el issue cuando tu cambio ya está en `main`.

## Qué no se sube nunca

El repositorio es público. Nunca van:

- Archivos `.env` ni sus variantes (se permite `.env.example`), la carpeta `.vercel/` ni la carpeta `.stellar/`, que guarda las identidades de la línea de comandos con sus semillas.
- Llaves privadas, semillas, tokens ni contraseñas.
- Exportaciones de invitados (los CSV de un evento u otros), listas reales de personas, enlaces de comprobantes de sorteos con personas reales (llevan la lista) ni capturas que muestren nombres o correos reales.
- Nombres de personas en documentos o en código. Para un ejemplo, usá nombres inventados.

Si subiste un secreto por error, avisá enseguida a la dirección. Borrarlo en otro commit no alcanza: el valor hay que cambiarlo.

## Cómo se escribe

- Documentación, commits e issues, en español. Los identificadores de código, en inglés.
- La interfaz es bilingüe: todo texto visible nuevo va en español y en inglés en el mismo cambio.
- En lo que lee la gente no van comillas angulares ni punto y coma.
- Se dice sorteo, en inglés draw. Participar en un sorteo es gratis, siempre: ningún cambio puede hacer que participar cueste o pida comprar algo.
- La lógica del sorteo vive solo en `contracts/raffle/src/` y en `src/protocol/`. El show es presentación y no decide nada.

El estilo con más detalle está en [docs/marca.md](docs/marca.md) y [docs/ux.md](docs/ux.md).

## Licencia

Al enviar un cambio aceptás que se publique bajo la [licencia MIT](LICENSE) del proyecto.

## Dónde preguntar

En el issue o en el pedido, para lo que toca al código. Para cualquier otra cosa, a hola@tinkazo.app.
