# Conectar el asistente por URL · Connect by URL

**Todavía no está disponible.** Esta guía describe la conexión prevista. La [opción local](README.es.md) sigue igual.

1. Antes de compartir datos, leé `/docs`. El servicio remoto recibe tu autorización, la cuenta asociada, la operación y el identificador. El asistente recibe la respuesta, que puede incluir un comprobante privado. No pegues nombres, listas ni contraseñas en el chat.
2. Agregá un servidor MCP de tipo Streamable HTTP y pegá la URL oficial terminada en `/mcp`. El asistente busca el proveedor de acceso. En el navegador revisá la cuenta, el asistente y los permisos. Podés aceptar o cancelar.
3. Para consultar comprobantes alcanza con lectura. Crear un sorteo a partir de un borrador y completarlo requieren permisos separados. Revisá el borrador antes de confirmar.
4. Si no aparece la ventana, abrí el enlace de autorización del asistente. Si no detecta el proveedor, elegí OAuth manual, con el emisor y el identificador de cliente registrados para ese asistente, código de autorización y PKCE S256. Si no lo admite, usá la opción local.
5. Para desconectar, revocá el acceso del asistente en las conexiones de tu cuenta desde el navegador. Para cambiar de cuenta, revocá primero, volvé a conectar y elegí la otra cuenta. Al vencer el acceso, el asistente puede renovarlo o pedirte que vuelvas a entrar.

**Not available yet.** These steps describe the planned connection. The [local option](README.md) is unchanged.

1. Read `/docs` before sharing data. The remote service receives your authorization, linked account, requested action and ID. The assistant receives the response, which may contain a private receipt. Never paste names, lists or passwords into chat.
2. Add a Streamable HTTP MCP server and paste the official URL ending in `/mcp`. The assistant discovers the provider. Check the account, assistant and permissions in your browser. Accept or cancel.
3. Read access is enough to view receipts. Creating a draw from a draft and completing it require separate permissions. Review the draft before confirming.
4. If the window doesn't open, follow the assistant's authorization link. If discovery fails, choose manual OAuth with the issuer and client ID registered for that assistant, authorization code and PKCE S256. If unsupported, use the local option.
5. To disconnect, revoke the assistant's access in your account connections in the browser. To switch accounts, revoke first, reconnect and choose the other account. When access expires, the assistant may renew it or ask you to sign in again.

## Integración pendiente

`remoteHandler(options)` en `src/remote.ts` recibe un `Request` y devuelve una promesa de `Response`. No hay ruta montada. Sin `enabled: true` devuelve 404 incluso para los metadatos. No usa la sesión local, archivos ni programas del asistente.

- Configurar `origin` e `issuer` como orígenes HTTPS sin barra final y `clients` como lista cerrada. El cliente se conecta a `origin + /mcp` desde su servidor. Si envía `Origin`, debe coincidir con `origin`. El 401 anuncia `/.well-known/oauth-protected-resource/mcp` y pide lectura por defecto. Los permisos independientes son `draw:read`, `draw:create` y `draw:complete`.
- `verify` es el adaptador de confianza del proveedor, no un decodificador local. Debe validar el token de acceso y consultar por su vínculo original la conexión vigente, no copiar los datos del token en `connection`. Devolver solo permisos todavía consentidos para esa cuenta, cliente y recurso exacto. `expiresAt` y `now()` usan segundos Unix. Rechazar tokens revocados, sustituidos o sin consentimiento. No registrar credenciales.
- El proveedor publica su configuración OAuth, valida la redirección registrada y PKCE S256, muestra cuenta, cliente, permisos y uso de datos, y exige aprobación explícita. Cancelar no concede acceso. La renovación rota credenciales. Revocar o cambiar de cuenta invalida el vínculo anterior, incluida la renovación. No hay emisor ni pantalla de acceso en este paquete.
- `run(account, action, id)` debe buscar listas, borradores y comprobantes por cuenta **e** identificador, nunca por identificador solo. Devolver `null` si no corresponde. Exigir confirmación del sorteo aparte del consentimiento OAuth. No devolver nombres ni secretos. El adaptador real no está incluido.
- `src/remote.test.ts` usa el cliente MCP y transporte HTTP en memoria con dobles del proveedor y del servicio. No prueba el navegador ni un intercambio OAuth real.

**Para #966 (VPS 1):** reutilizar el recorrido de consentimiento, la gestión de conexiones, la rotación y el contrato de verificación de `Grant`. Vincular además el proyecto, registrar sus redirecciones y definir audiencia y permisos propios de la API. No aceptar tokens de `/mcp` ni poner secretos en la página.

**Para Nico:** ¿Qué proveedor y orígenes se autorizan? ¿Qué clientes, redirecciones y plazos de renovación se admiten? ¿Qué servicio resuelve los recursos privados y qué política de conservación se muestra antes del consentimiento? Mantener apagado hasta acordarlo y validar la conexión completa con `/docs` disponible.
