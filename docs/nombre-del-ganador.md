# Volver a mostrar el nombre de quien ganó y poder retirarlo

**Decisión para #752: se eligió la versión completa.** El nombre que se muestra se separa del comprobante que se verifica. La función todavía no está implementada. Esta decisión no habilita almacenamiento ni cambia la [política de privacidad](privacidad.md).

## Qué se puede retirar

En Stellar quedan la huella y los puestos, no los nombres de la lista. El [enlace largo](privacidad.md#en-el-enlace-que-comprueba-un-sorteo) contiene la lista entera. Un [enlace corto](../workers/enlaces/README.md) guarda una copia cifrada que no vence. Borrar esa copia afecta a todos los que usan el enlace y no borra el enlace largo, una foto ni una descarga. Tampoco se puede editar una fila de la lista original y seguir comprobando la misma huella.

El nombre publicado no vence. Hasta que se retire, se puede volver a mostrar desde otro equipo. Al retirarlo, Tinkazo deja de mostrarlo en **la tarjeta del chat, el enlace para redes y la página del evento**. Se conservan la huella y el puesto. No cambia el resultado del sorteo.

## Quién puede sacar el nombre

- Si quien ganó se anotó con su cuenta, confirma el retiro entrando con esa misma cuenta.
- Si se anotó sin cuenta, puede pedirle a quien organiza que lo saque o escribir a hola@tinkazo.app.

Antes de confirmar, se avisa: «Vamos a sacar tu nombre de la tarjeta del chat, del enlace para redes y de la página del evento. Quedan la huella y tu puesto. **Las copias que ya se mandaron no se borran**».

## Dos alternativas

| | Simple: ocultar en este aparato | Completa: retirar de las vistas compartidas |
|---|---|---|
| Qué se conserva | El comprobante local actual y una preferencia del navegador. | El comprobante separado y una publicación opcional del nombre por sorteo y puesto, fuera de Stellar. |
| Al volver desde otro equipo | La preferencia no viaja. Si se borran los datos locales, se pierde. | La vista consulta la publicación. Si se retiró o no se puede consultar, muestra solo el puesto. |
| Quién puede actuar | Quien usa ese aparato, no necesariamente quien ganó. | Quien se anotó con su cuenta confirma con ella. Sin cuenta, interviene quien organiza o el equipo de Tinkazo por correo. |
| Costo | Sin servicio nuevo, pero no cumple el retiro compartido. | Requiere mantener la publicación y atender pedidos de retiro. |

## Cómo comprobar la decisión cuando se implemente

La opción simple se descartó porque solo oculta el nombre en un aparato. El retiro debe valer en los tres lugares y solo para el puesto solicitado. Conocer el nombre o abrir el enlace no autoriza a retirarlo.

1. Mostrar dos puestos con el mismo nombre ficticio. Reabrirlos desde otro navegador.
2. Probar la confirmación con la cuenta de inscripción y, para quien no usó cuenta, las vías de organización y correo. Comprobar que se avise qué copias quedan.
3. Retirar un solo nombre. Reintentar tras un corte de conexión sin restaurarlo. No confirmar el retiro hasta que se haya guardado.
4. Generar otra tarjeta de chat y volver a abrir el enlace para redes y el evento. El puesto retirado sigue sin nombre; el otro no cambia. La huella y el resultado del comprobante original siguen iguales.
