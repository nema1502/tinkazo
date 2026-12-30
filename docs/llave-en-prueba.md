# Una llave de acceso para Oficial y Prueba

**Decisión de Dirección para #753.** Por ahora se mantienen dos armados separados: uno para Oficial y otro para Prueba. Cuando exista, la cuenta de Prueba la paga el servicio de Tinkazo, con fondos de prueba. La separación se revisará con el [contrato v3](https://github.com/nema1502/tinkazo/issues/763).

Un recorrido compartido no está construido ni tiene fecha. Lo que sigue dice cómo sería: para practicar en el mismo sitio, la persona podría usar la misma llave de acceso, pero tendría una cuenta distinta en cada red. Cambiar de red no debería crear una cuenta ni autorizar un gasto.

## Qué funciona hoy

[La configuración de la llave](../src/llave/bandera.ts) elige una sola red al armar el sitio:

| `VITE_LLAVE` | Dónde se usa la llave |
| --- | --- |
| Sin definir, vacía, `0` o `false` | En ninguna red |
| `1` | Oficial en `tinkazo.app` |
| `prueba` | Prueba en `localhost` con un portero local |

Cualquier otro valor frena el armado. En el sitio publicado la llave sella solo en Oficial, y en Prueba se entra como siempre.

Elegir Prueba en la página no convierte el armado de Oficial en el local. La llave de acceso del sitio tampoco se comparte automáticamente con `localhost`: el navegador distingue los sitios al ofrecer las llaves. El armado local sirve para ensayar el recorrido, no para demostrar que una misma llave funciona en ambas redes.

## Cómo sería el recorrido en el mismo sitio

1. Al elegir Prueba, mostrar la red y ofrecer usar la llave. Si todavía no hay una cuenta de Prueba, explicar qué se va a crear y pedir confirmación. Si la persona cancela, conservar el ingreso de Prueba que ya tiene.
2. Al sortear, usar únicamente la cuenta, el portero y el contrato de la red elegida. Un permiso para sellar en Oficial no vale en Prueba ni al revés. Si la red cambia durante la confirmación, cancelar el pedido y mostrar la red nueva.
3. Al volver a Oficial, recuperar su cuenta y su saldo sin traer los permisos ni los sorteos de Prueba. Cada comprobante conserva la red de origen, incluso si ambas redes tienen un sorteo con el mismo número.

## Antes de habilitarlo

Para el recorrido compartido queda por definir qué pasa con ambas cuentas al quitar la llave en [Tu cuenta](https://github.com/nema1502/tinkazo/issues/754).

Primero habría que comprobar con datos ficticios que, si falta el portero de Prueba o se reinicia esa red, no se hace ningún pedido a Oficial ni se descuenta un sorteo real. Después, verificar en un celular que la misma llave permite volver a cada cuenta y que cancelar no cambia la otra. Las [pruebas de redes](../src/llave/redes.test.ts) y [del recorrido actual](../src/llave/camino.test.ts) no acreditan ese piloto.
