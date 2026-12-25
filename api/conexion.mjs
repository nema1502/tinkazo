/**
 * El vale de la conexión IPv4 de quien verifica su cuenta (docs/operacion.md, Verificar la cuenta: el vale de la conexión).
 *
 * El servicio de cuentas contesta por IPv6 y por IPv4, y el navegador elige IPv6 cuando la hay. La página donde se sacan las fotos puede ver la
 * otra. El sitio contesta solo por IPv4, así que acá se ve la que falta: se firma con un secreto que comparten los dos
 * (`IDENTIDAD_VALE_SECRETO`), la página lo lleva con su pedido y el servicio lo comprueba. Dura cinco minutos y no dice quién es.
 *
 * Sin el secreto no existe: contesta 404. Va en JavaScript y sin importar nada, para que el armado del sitio no tenga que hacer nada con ella.
 */
import { createHmac } from "node:crypto";
import { isIPv4 } from "node:net";

const VIDA_MS = 5 * 60_000;
const SECRETO_MINIMO = 16;

/** Lo mismo que lee el servicio: hasta cuándo sirve, la dirección y la firma de las dos. */
export function firmarVale(ip, ahora, secreto) {
  if (!isIPv4(ip)) return null;
  const vence = String(ahora + VIDA_MS);
  return `${vence}_${ip}_${createHmac("sha256", secreto).update(`tinkazo/identidad/vale/v1:${vence}:${ip}`).digest("hex")}`;
}

const contestar = (estado, cuerpo) => new Response(JSON.stringify(cuerpo), { status: estado, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

export function GET(request) {
  const secreto = (process.env.IDENTIDAD_VALE_SECRETO ?? "").trim();
  if (secreto.length < SECRETO_MINIMO) return contestar(404, { motivo: "no-existe" });
  // La plataforma del sitio la escribe con la conexión de verdad y pisa la que mande el navegador (vercel.com/docs/headers/request-headers).
  return contestar(200, { vale: firmarVale(request.headers.get("x-forwarded-for") ?? "", Date.now(), secreto) });
}
