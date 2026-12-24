# La página que prueba la huella

Un Worker de Cloudflare (`tinkazo-dinero`) que sirve una sola página estática en `dinero.tinkazo.app`. Contesta una pregunta: si en este celular la huella da siempre la misma llave, y si también la da en otro celular adonde llegó copiada. No mueve dinero, no guarda nada y no habla con ningún otro servicio.

El sitio no la trae ni la enlaza: mientras no se despliegue, no existe para nadie.

## Por qué una dirección propia

Una huella queda atada a la dirección donde nació. Una de `tinkazo.app` la puede pedir cualquier página de `tinkazo.app` y de sus subdominios. La de acá queda atada a `dinero.tinkazo.app`, el nombre completo, y la puede pedir solo esta página. La dirección (`pagina/lugar.ts`) no se cambia: una huella hecha con otro nombre es otra huella. Y en esa dirección no va nunca otra cosa, ni un subdominio suyo.

Lo que lo cuida:

- **La política de contenido** no deja nada, salvo el guion y el estilo de la página, cada uno por su huella (SHA-256). No hay `unsafe-inline`, no se puede pedir nada (`connect-src 'none'`) y nadie la mete en un marco.
- **Una ventana abierta desde otro sitio** queda en su propio grupo (`Cross-Origin-Opener-Policy`), y la página no escucha mensajes de nadie.
- **Todo lo que no es `/` es un 404**, también `/.well-known/webauthn`, `/.well-known/assetlinks.json` y `/.well-known/apple-app-site-association`: son los lugares donde una dirección le presta sus huellas a otra o a una aplicación.

## Qué hace

1. **Empezar** crea una huella que se llama "Prueba de Tinkazo, se puede borrar", con la extensión `prf` de WebAuthn. Probar de nuevo reemplaza la anterior.
2. **Seguir** la usa con el mismo pedido y compara los dos secretos. Hay celulares que recién dan el secreto al usarla y no al crearla: ahí hace falta un toque más, porque con un solo secreto no hay con qué comparar.
3. Dice una de tres: anda, no da la llave, o dio dos distintas. Cerrar la ventana no es ninguna de las tres: se prueba otra vez.
4. **Ya la hice en otro celular** usa la huella que llegó copiada y muestra seis letras. Si son las mismas que en el primero, anda. La página no lo afirma sola, porque no sabe qué letras salieron allá. La dirección que se manda desde el primero termina en `#otro`: ahí lo principal es este botón, porque Empezar haría una huella nueva encima de la que llegó. Una huella que no está copiada no llegó de otro celular, y no muestra letras.
5. **Mandar el resultado** abre el compartir del teléfono con el aparato, el navegador, si anduvo, dónde quedó y las seis letras. Si no se pudo terminar, dice el motivo, si fue al crearla o al usarla, y dónde quedó si ya estaba creada.

**Dónde quedó** sale de las marcas de copia que da el propio aparato (BE, puede copiarse, y BS, ya se copió). El modelo del guardador (AAGUID) dice solo con qué cuenta: Google, Apple o Samsung. Si no se sabe, dice que no se sabe.

**El secreto** vive solo en la memoria de la página y se pisa con ceros al terminar o al irse. Las seis letras salen de su SHA-256 y no alcanzan para volver a él.

**En este celular no se puede** se dice solo si se probó con lo que mejor anda ahí: Chrome con Google en Android, Safari en iPhone. Con otro navegador u otro guardador dice que así no se puede, y con qué probar. Muchos navegadores se presentan como Chrome: el que agrega algo suyo, o cuenta otra marca, no se toma por Chrome. En el otro celular no se sabe quién guarda la huella, así que se dice solo que esa huella no da la llave ahí.

## Los archivos

| Archivo | Qué es |
|---|---|
| `src/servir.ts` | Lo que contesta el servicio y sus cabeceras |
| `pagina/prueba.ts` | La prueba: crear, usar, comparar y borrar |
| `pagina/marcas.ts` | Dónde quedó guardada |
| `pagina/pantalla.ts`, `pagina/textos.ts` y `pagina/resultado.ts` | Lo que se ve, en español y en inglés, y el texto que se manda |
| `armar.mjs` | Arma la página en un solo HTML y saca la política con sus huellas. Lo corre wrangler solo |

## Probarla y desplegarla

```bash
pnpm exec vitest run workers/dinero
pnpm exec tsc -p workers/dinero && pnpm exec tsc -p workers/dinero/pagina
```

En `localhost` la página se ve pero la huella no anda, a propósito: está atada a su dirección.

El despliegue es a mano, desde esta carpeta, y pide la palabra de quien mantiene el proyecto: `npx wrangler@4.168.0 deploy`. Crea el registro y el certificado de `dinero.tinkazo.app`. Después, `curl -sI https://dinero.tinkazo.app/` tiene que mostrar la política de contenido y ninguna galleta, y `curl -sI https://dinero.tinkazo.app/.well-known/webauthn` un 404.
