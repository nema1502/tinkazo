# Conectar el asistente por URL / Connect by URL

**Es una propuesta: todavía no se puede conectar.** Esto describe la conexión prevista. La [opción local](README.es.md) es la que funciona hoy.

1. Antes de compartir datos, leé `/docs`. El servicio remoto recibe tu autorización, la cuenta asociada, la operación y el identificador. El asistente recibe la respuesta. El servicio no guarda la lista ni el comprobante. No pegues nombres, listas ni contraseñas en el chat.
2. Agregá un servidor MCP de tipo Streamable HTTP y pegá la URL oficial terminada en `/mcp`. El asistente busca el proveedor de acceso. En el navegador revisá la cuenta, el asistente y los permisos. Podés aceptar o cancelar.
3. Hay tres herramientas, cada una con su permiso: `status` para consultar cómo va un sorteo, `create` para crearlo desde un borrador y `complete` para completarlo. Revisá el borrador antes de confirmar.
4. Si no aparece la ventana, abrí el enlace de autorización del asistente. Si no detecta el proveedor, elegí OAuth manual, con el emisor y el identificador de cliente registrados para ese asistente, código de autorización y PKCE S256. Si no lo admite, usá la opción local.
5. Para desconectar, revocá el acceso del asistente en las conexiones de tu cuenta desde el navegador. Para cambiar de cuenta, revocá primero, volvé a conectar y elegí la otra cuenta. Al vencer el acceso, el asistente puede renovarlo o pedirte que vuelvas a entrar.

**This is a proposal: you cannot connect yet.** These steps describe the planned connection. The [local option](README.md) is the one that works today.

1. Read `/docs` before sharing data. The remote service receives your authorization, linked account, requested action and ID. The assistant receives the response. The service keeps neither the list nor the receipt. Never paste names, lists or passwords into chat.
2. Add a Streamable HTTP MCP server and paste the official URL ending in `/mcp`. The assistant discovers the provider. Check the account, assistant and permissions in your browser. Accept or cancel.
3. There are three tools, each with its own permission: `status` to see how a draw is going, `create` to create one from a draft and `complete` to complete it. Review the draft before confirming.
4. If the window doesn't open, follow the assistant's authorization link. If discovery fails, choose manual OAuth with the issuer and client ID registered for that assistant, authorization code and PKCE S256. If unsupported, use the local option.
5. To disconnect, revoke the assistant's access in your account connections in the browser. To switch accounts, revoke first, reconnect and choose the other account. When access expires, the assistant may renew it or ask you to sign in again.

## Integración pendiente

`remoteHandler(options)` en `src/remote.ts` recibe un `Request` y devuelve una promesa de `Response`. No hay ruta montada. Sin `enabled: true` devuelve 404 incluso para los metadatos. No usa la sesión local, archivos ni programas del asistente.

- Configurar `origin` e `issuer` como orígenes HTTPS sin barra final y `clients` como lista cerrada. El cliente se conecta a `origin + /mcp` desde su servidor. Si envía `Origin`, debe coincidir con `origin`. El 401 anuncia `/.well-known/oauth-protected-resource/mcp` y pide lectura por defecto. Los permisos independientes son `draw:read`, `draw:create` y `draw:complete`.
- `verify` es el adaptador de confianza del proveedor, no un decodificador local. Debe validar el token de acceso y consultar por su vínculo original la conexión vigente, no copiar los datos del token en `connection`. Devolver solo permisos todavía consentidos para esa cuenta, cliente y recurso exacto. `expiresAt` y `now()` usan segundos Unix. Rechazar tokens revocados, sustituidos o sin consentimiento. No registrar credenciales.
- El proveedor publica su configuración OAuth, valida la redirección registrada y PKCE S256, muestra cuenta, cliente, permisos y uso de datos, y exige aprobación explícita. Cancelar no concede acceso. La renovación rota credenciales. Revocar o cambiar de cuenta invalida el vínculo anterior, incluida la renovación. No hay emisor ni pantalla de acceso en este paquete.
- `run(account, action, id)` atiende `status` y `complete`. Busca por cuenta **e** identificador, nunca por identificador solo, y devuelve `null` si no corresponde. No devuelve nombres ni secretos: lo que se guarda de un sorteo es su huella, la cantidad y el estado, por 30 días ([follow.md](follow.md)). El adaptador real no está incluido.
- `create` sella, y por eso no va por `run`. Recibe el borrador que la persona ya revisó y pasa por el mismo freno de sorteos repetidos que `draw`, en la misma instancia por cuenta ([prepare.md](prepare.md)). Otro sorteo entre la misma gente necesita su motivo y el sí de la persona, aparte del permiso de la conexión. Sin el freno conectado, `create` no se ofrece. El borrador no se guarda con nombres: llega del aparato de quien organiza o con códigos, y falta construir cómo.
- `src/remote.test.ts` usa el cliente MCP y transporte HTTP en memoria con dobles del proveedor y del servicio. No prueba el navegador ni un intercambio OAuth real.

**Para #966:** reutilizar el recorrido de consentimiento, la gestión de conexiones, la rotación y el contrato de verificación de `Grant`. Vincular además el proyecto, registrar sus redirecciones y definir audiencia y permisos propios de la API. No aceptar tokens de `/mcp` ni poner secretos en la página.

**Falta acordar con dirección:** qué proveedor y orígenes se autorizan, qué clientes, redirecciones y plazos de renovación se admiten, y qué servicio resuelve los borradores. Mantener apagado hasta acordarlo y validar la conexión completa con `/docs` disponible.
