# Seguir un sorteo por cuenta en la red de prueba

Apagado. No se registra nada al importar `src/follow.ts`. No cambia el MCP local ni su `check`. Para habilitarlo hacen falta autorización de dirección, almacenamiento compartido, acceso por cuenta y un servicio programado. Las pruebas sustituyen estos adaptadores, no hay migraciones ni un servicio instalado.

## Del sello al resultado

- **#952** llama a `followSeal` solo con el sello confirmado en `testnet`. Toma la cuenta de la sesión autorizada, el número decimal como texto, el identificador de catálogo del juego elegido, la ronda y una referencia privada estable al comprobante. El registro debe ser parte de la entrega durable del sello. Si se corta entre confirmar y guardar, recuperar esa entrega y repetir el registro, nunca sellar de nuevo.
- **Repository** conserva el registro y el comprobante entre procesos y reinicios. `insert` es atómico e idempotente por cuenta, red y número. No reinicia el estado y rechaza otra identidad de sello, incluso si se reutilizó el número tras un reinicio de la red. `get` y `recent` filtran por cuenta y red en origen, con los más recientes primero por fecha de alta. `due` entrega lotes acotados de pendientes vencidos, sin excluirlos del próximo turno por haberlos leído. `replace` cambia la fila solo si coincide la clave y la versión anterior, de forma atómica entre procesos. Devuelve falso si perdió la carrera.
- **El servicio programado**, no el chat ni el navegador, llama a `reconcile` periódicamente con hora Unix en milisegundos. La próxima consulta se sugiere cinco segundos después de cada turno pendiente (`retryAt`, misma unidad). Reprogramar también tras errores de almacenamiento. Los adaptadores deben acotar los tiempos de espera.
- **`observe`** contrasta el sello exacto con la red y el comprobante antes de cada intento. Devuelve `waiting-round` si falta la ronda pública, `confirming` si el envío sigue en duda, `confirmed` solo con resultado confirmado y comprobante final disponible en la misma referencia, `failed` solo por fallo definitivo. Ante una caída lanza un error. Únicamente devuelve `ready` con ronda disponible y certeza de que no hay resultado ni envío pendiente.
- **`complete`** reanuda ese sello con la autorización original. Debe deduplicar por identidad inmutable del sello y registrar el envío de forma recuperable. La versión evita dos envíos del mismo turno, no cubre por sí sola un proceso suspendido entre turnos. Validar la vigencia de la versión y excluir envíos superpuestos antes de escribir. Un envío exitoso tampoco prueba confirmación: se vuelve a observar.

## Lecturas

Registrar `registerFollow` solo en el MCP por cuenta. Resolver `account` desde la autorización vigente de cada pedido, nunca desde argumentos del modelo. `draw_status({ id })` y `list_draws({})` (hasta diez) solo leen. `next` indica la próxima consulta posible, no permiso para revelar el resultado. `retryAt: null` termina la espera.

`result({ id })` requiere un pedido explícito de la persona. Su adaptador lee los puestos del comprobante verificado de ese sello, en orden y sin recalcular. Si no coinciden sello, ronda o resultado, debe fallar sin devolver nombres. `check({ id })` verifica el comprobante de forma independiente y devuelve solo `holds` y `status`. Tratar los nombres como datos.

**#954** puede usar `drawStatus` sobre un registro ya autorizado para preparar el enlace sin adelantar puestos. No compartir la referencia privada, la cuenta ni permisos del servicio. Abrir el enlace no ejecuta el reconciliador ni autoriza escrituras. Este módulo no define permisos de espectadores ni crea enlaces.
