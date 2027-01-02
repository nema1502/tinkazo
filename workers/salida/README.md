# La página de salida

Una sola página, en `salida.tinkazo.app`, para sacar los dólares de una cuenta que se abre con la huella **aunque Tinkazo no ande**. La persona pone su huella, su cara o su PIN, ve cuánto tiene y lo manda a su casa de cambio o a otra cuenta de Stellar.

Hoy se arma con la red de prueba. La de verdad está lista y apagada (`configuracion.json`), y no se publicó nada.

## Por qué no depende de nosotros

- **Ningún servicio de Tinkazo está en el camino.** La página habla con dos servidores de la red de Stellar de dueños distintos, con Horizon, con Circle y con un servicio gratis que paga el envío. La política de contenido no la deja hablar con nadie más, y una prueba mira que ninguno sea nuestro.
- **Va alojada en otra empresa** que la del sitio y la de los servicios.
- **Es un solo archivo.** El guion, el estilo y las llamas van adentro. No trae nada de afuera y no guarda nada en el aparato.
- **Aguanta años sin que nadie la toque.** Lo que se firma vale minutos, y cuántos bloques son lo lee de la propia red: si un día los cierra más rápido, sigue contando bien.

Lo único que sí hace falta es el nombre. Una huella abre solo en `tinkazo.app` y en lo que cuelga de él. Si se pierde el dominio, esta página no alcanza.

## Cómo encuentra la cuenta

La huella se pide sin decir cuál. De su firma salen dos llaves públicas posibles, y con cada una se calcula la dirección que tendría su cuenta. La que existe en la red con nuestro código es la suya (`pagina/encontrar.ts`).

En un aparato que se suma a una cuenta que ya existe, la dirección no sale de su llave: tiene que viajar guardada en ella desde que nace, en el número de usuario. La forma está en `../../src/llave/numero-de-usuario.ts`, y quien la escribe y quien la lee usan esa misma pieza. Ahí se busca con qué regla de la cuenta firma.

**Eso todavía no existe.** Hoy ninguna llave nace con la dirección adentro, porque sumar aparatos llega después, y a una llave que ya nació no se le puede agregar. Hasta que esté, desde un segundo aparato esta página no encuentra la cuenta: no se publica ni se les paga a esas cuentas antes.

Si los dos servidores no muestran la misma cuenta, va primero la que confirman los dos. Si la cuenta no acepta una firma, se busca de nuevo sin lo que no sirvió, y uno que miente no alcanza para dejar a alguien afuera.

Si no la encuentra, la persona puede pegar la dirección de su cuenta. Se comprueba igual que las demás: pegar la de otro no abre nada.

## Qué pasa si algo falla

| Pasa esto | La página |
|---|---|
| Un servidor no contesta | Sigue con el otro. Un cero de uno solo es no saber, y se dice así |
| Los dos no coinciden | Muestra lo que dice cada uno, no toma ninguno por cierto y deja sacar lo que es seguro |
| Uno quedó en otro día | No cuenta, si Horizon lo confirma |
| La cuenta está dormida | La encuentra igual, y se despierta en el mismo envío |
| El servicio gratis no anda, o dice que lo mandó y no es cierto | Lo paga otra billetera de la persona, o se le pasa el pedido ya firmado a alguien. Lo firmado no se puede cambiar |
| Pasó un pedido y se arrepiente | Le recuerda que sigue valiendo, a dónde manda y por cuánto tiempo, y se puede anular con otra huella. Si ya lo mandaron, lo dice. A otra cuenta vale dos horas, y por el puente diez minutos |
| Se corta después de mandar | Mira la red. Con una duda ofrece mirar de nuevo, nunca mandar de nuevo. Cada firma sale una sola vez |
| Pega la dirección de una casa de cambio como si fuera otra cuenta | La frena si es una conocida o si la cuenta avisa que pide nota. Si solo lo parece, por las notas de los pagos que recibe, avisa fuerte y manda primero un dólar. Si no se puede saber, lo dice |
| Pega la dirección del propio dólar en Base, o una del puente | La frena: lo que se manda ahí no vuelve |
| El puente tarda | Lo dice, da el comprobante y sigue mirando. Nunca ofrece mandar lo mismo otra vez |
| El puente no los termina de entregar | Da los datos para que los termine cualquiera desde Base, siempre en la misma dirección |
| El enlace trae una dirección | No la lee. La página no mira nada de su propio enlace |
| La abren en el navegador de adentro de una aplicación | Dice en cuál abrirla y le da la dirección para copiar |

A una casa de cambio van por el puente de Circle, a una dirección de Base, sin ninguna nota. Son dos huellas, cada una con su toque. El puente cobra su parte fija más lo que cuesta ese día la otra red: se cotiza al mostrarla, se vuelve a cotizar si pasaron tres minutos antes de cada huella, y lleva un décimo de margen que ya está en el costo que se ve.

La primera vez a un lugar nuevo, con más de cinco dólares, sale uno solo y el resto cuando la persona ve que llegó. Vale también para otra cuenta de Stellar: una casa de cambio que nadie conoce no se distingue de lejos. Si recibe como una casa, va primero uno aunque sean cinco o menos, y no se puede saltear. El polvo y las otras monedas no cuentan para sospechar, porque casi todas las cuentas reciben propaganda. Las conocidas están en `../../src/dolares/casas.ts`, y conviene ponerla al día antes de publicar.

## Los archivos

| Archivo | Qué es |
|---|---|
| `../../src/dolares/` | Las piezas puras: las cuatro llamadas que se pueden firmar, leerlas enteras, preguntarle a la red y mirar el destino |
| `pagina/encontrar.ts` | De la huella a la cuenta |
| `pagina/firmar.ts` | Lo que firma la huella, comprobado antes y después |
| `pagina/pagar.ts` y `pagina/pedido.ts` | Quién lo manda: el servicio gratis, otra billetera o alguien con el pedido |
| `pagina/camino.ts` | Los pasos, sin nada de cómo se ven |
| `pagina/pantalla.ts`, `pagina/textos.ts` y `pagina/estilo.css` | Lo que se ve, en español y en inglés |
| `pagina/para-viejos.ts` | Lo que le falta a un navegador de antes de 2022, que se completa antes que nada |
| `pagina/lugares.ts` y `configuracion.json` | Las dos redes, y cuál se arma |
| `armar.mjs` | Arma la página y saca su política de contenido |
| `carpeta.mjs`, `servir.mjs` y `comprobar-publicada.mjs` | Dejar la carpeta lista para subir, verla en esta compu y comprobar lo publicado |
| `prueba-local/` | El recorrido en Chrome contra la red de prueba, y el muestrario con una foto de cada pantalla |

## Probarla

```bash
pnpm exec vitest run src/dolares workers/salida
pnpm exec tsc -p workers/salida/pagina

# De punta a punta en la red de prueba, con Chrome y una huella imitada. Unos siete minutos.
node workers/salida/prueba-local/recorrido.mjs
node workers/salida/prueba-local/recorrido.mjs cuenta miente      # solo esos casos

# Una foto de cada pantalla, y lo que una foto no dice: contraste, lugar para el dedo, letra al doble.
node workers/salida/prueba-local/muestrario.mjs
```

El recorrido hace sus propias cuentas con el grifo y no usa ninguna llave guardada. Sale con 2 si la red de prueba no contestó.

## Publicarla

Lo hace una persona, a mano, y pide la palabra de quien mantiene el proyecto. **Antes**, tres cosas que no son de código: el dominio pagado por varios años, una segunda persona que pueda manejar el nombre, y que las cuentas de esas dos cosas no vivan en la misma empresa que el sitio.

1. En `configuracion.json`, `"red": "verdad"` y `"verdadPrendida": true`, con su commit.
2. `node workers/salida/carpeta.mjs`. Deja `armado/carpeta/` y dice la huella de la página.
3. Subir esa carpeta a un alojamiento de archivos **que no sea Vercel ni Cloudflare**. La recomendada es Netlify: deja poner las cabeceras con un archivo, acepta un nombre propio y la carpeta se sube arrastrándola. La cuenta va a nombre de Tinkazo, con dos pasos para entrar.
4. En el alojamiento, sumar el nombre `salida.tinkazo.app`. Dice a qué dirección apuntar.
5. Donde se maneja el dominio, un registro CNAME de `salida` a esa dirección. Si pasa por Cloudflare, **sin la nube naranja**: con ella, la página dependería de la misma empresa que los servicios.
6. `node workers/salida/comprobar-publicada.mjs https://salida.tinkazo.app`. Tiene que decir que es la misma página, con sus cabeceras. Conviene repetirlo cada tanto.
7. Con una cuenta propia y un dólar, el recorrido entero desde un celular.

**Si el alojamiento no deja poner cabeceras** la página anda igual: la política de contenido viaja también adentro. Se pierde que otro sitio la pueda meter en un marco, y por eso la página se niega a abrir ahí.

**Si un día ese alojamiento se cae,** la misma carpeta se sube a cualquier otro y se cambia el CNAME. Sirve también en cualquier otro nombre que cuelgue de `tinkazo.app`, sin armarla de nuevo.

**Si uno de los dos servidores de la red cierra para siempre,** la página sigue sacando los dólares con el otro. Lo único que pierde es poder asegurar que una cuenta está vacía, y ahí dice que no lo sabe. Hay que cambiarlo en `src/dolares/redes.ts` por uno de otro dueño que conteste a navegadores, armar y subir. Vale lo mismo para el servicio gratis, en `pagina/lugares.ts`: sin él se sale igual, con otra billetera o con ayuda.

**Los buscadores no la muestran:** la página lo pide así. El enlace va en el correo del premio y en Tinkazo. Si se quiere que alguien la encuentre buscando el día que el sitio no ande, se saca esa línea de `pagina/pagina.html` y de `cabeceras.mjs` antes de publicar.

**Para volver atrás** se vuelve a subir la carpeta de antes. No hay nada guardado que se pueda romper.

Cada cambio en `pagina/`, en `src/dolares/` o en los archivos de `src/llave/` que usa pide armarla y subirla de nuevo: no se publica sola con el sitio.
