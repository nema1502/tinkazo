/**
 * El lugar del día y la activación de un evento de empresa, contra el Worker de la sala levantado de verdad (ver `correr.mjs`): las tablas
 * y los métodos nuevos del objeto de cupos corren en el motor real y no en el SQLite de Node.
 *
 * Son dos arranques sobre el mismo almacén, que es como sale:
 *
 *  1. `probarApagado`: con todo apagado, igual que se publica. La ruta no aparta, no se guarda nada y un evento se paga, se activa
 *     y abre su sala como siempre.
 *  2. `probarPrendido`: con `PRECIO_EMPRESA` en "1" sobre lo que dejó el primero. Se aparta, se suelta y se paga; lo pagado queda aunque el
 *     servicio de los sorteos no conteste o diga que hoy no cabe otro, y se sigue desde Tus campañas.
 *
 * Horizon y el portero son de mentira (`entrada.mjs`). No se manda ningún pago ni se despliega nada.
 */
const SITIO = { Origin: "https://tinkazo.app", "Content-Type": "application/json" };
const DIA = 86_400_000;
const QUINCE_MINUTOS = 15 * 60_000;
/** Cuántos eventos entran por día en el segundo arranque: el que abrió en el primero y el que se paga en el segundo. */
export const POR_DIA = "2";

const b64 = (texto) => Buffer.from(texto).toString("base64url");
/** Una sesión con la forma de la del proveedor: un JWT de tres partes. */
const sesionDe = (nombre) => `${b64('{"alg":"ES256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: nombre }))}.${b64(`firma-de-${nombre}`)}`;

/** Quiénes son y qué eventos arman: lo mismo en los dos arranques. `cuentas`: dos direcciones bien formadas. */
export function losDeLaPrueba(cuentas) {
  const sufijo = crypto.getRandomValues(new Uint32Array(1))[0];
  const [ana, beto] = cuentas.map((cuenta, i) => ({ cuenta, sesion: sesionDe(`organiza-${i}`), usuario: `organiza-${i}` }));
  return { ana, beto, evento: (nombre) => `lugar-${nombre}-${sufijo}`, abreMs: Date.now() - 60_000 };
}

/** Lo que las dos partes usan para hablar con el Worker. `check` cuenta las fallas. */
function herramientas(base, x, check) {
  const pedir = async (ruta, cuerpo) => {
    const r = await fetch(`${base}${ruta}`, { method: "POST", headers: SITIO, body: JSON.stringify(cuerpo) });
    return { estado: r.status, cuerpo: await r.json().catch(() => null), permiso: r.headers.get("access-control-allow-origin") };
  };
  const texto = (quien, nombre, dias = 0) => {
    const abre = x.abreMs + dias * DIA;
    return JSON.stringify({
      v: 1, evento: x.evento(nombre), red: "mainnet", identidad: "persona", estado: "abierta",
      empresa: { nombre: `Casa ${nombre}`, logo: null, color: "verde" }, lugar: { es: "Feria del libro", en: "Book fair" }, zona: "America/La_Paz",
      aforo: 250, premios: ["500000000", "500000000"], abre_ms: abre, cierra_ms: abre + 3_600_000, sorteo_ms: abre + 7_200_000, recibir_hasta_ms: abre + 30 * DIA,
      entrada: "google", pasos: [], bases: { es: "Participar es gratis.", en: "Taking part is free." }, anotadas: 0, contrato: null, promo: null, comprobante: null,
      organizadora: quien.cuenta,
    });
  };
  const lista = async (quien) => (await pedir("/v1/mis-campanas", { sesion: quien.sesion })).cuerpo?.campanas ?? null;
  return {
    pedir,
    texto,
    lista,
    imitar: (que, cuerpo) => fetch(`${base}/__prueba/${que}`, { method: "POST", headers: SITIO, body: JSON.stringify(cuerpo) }).then((r) => r.json()),
    fila: async (quien, nombre) => (await lista(quien))?.find((c) => c.evento === x.evento(nombre)) ?? null,
    apartar: (quien, nombre, dias) => pedir("/v1/lugar", { texto: texto(quien, nombre, dias), sesion: quien.sesion }),
    activar: (quien, nombre, dias) => pedir("/v1/activar", { texto: texto(quien, nombre, dias), sesion: quien.sesion }),
    seguir: (quien, nombre) => pedir("/v1/campana/recuperar", { sesion: quien.sesion, evento: x.evento(nombre) }),
    usado: (quien, nombre) => pedir("/v1/lugar", { usado: x.evento(nombre), sesion: quien.sesion }),
    /** Comprueba el estado y, si se dice, el motivo del rechazo. */
    es: (nombre, r, estado, error) => check(nombre, r.estado === estado && (error === undefined || r.cuerpo?.error === error), `${r.estado} ${JSON.stringify(r.cuerpo)?.slice(0, 160)}`),
  };
}

async function presentar(h, x) {
  await h.imitar("sesiones", { sesiones: Object.fromEntries([x.ana, x.beto].map((q) => [q.sesion, { userId: q.usuario, cuenta: q.cuenta, via: "google" }])) });
}

async function nadaSalio(base, check) {
  const { hosts } = await (await fetch(`${base}/__prueba/salidas`)).json();
  const imitados = ["server.api.pollar.xyz", "rpc.prueba.invalid", "horizon.stellar.org", "pm.tinkazo.app"];
  check("lugar: el Worker no llamó a nada que no fuera una imitación", hosts.every((host) => imitados.includes(host)), JSON.stringify(hosts));
}

export async function probarApagado(base, x, check) {
  const h = herramientas(base, x, check);
  const { ana } = x;
  await presentar(h, x);

  const previo = await fetch(`${base}/v1/lugar`, { method: "OPTIONS", headers: SITIO });
  check("apagado: el permiso previo de /v1/lugar da 204", previo.status === 204, String(previo.status));
  const lugar = await h.apartar(ana, "uno");
  h.es("apagado: /v1/lugar contesta 503 apagada", lugar, 503, "apagada");
  check("apagado: y lo dice con los permisos de origen, así el panel lo lee", lugar.permiso === SITIO.Origin, String(lugar.permiso));
  const sinUsar = await h.usado(ana, "uno");
  check("apagado: preguntar por un evento que no se guardó dice que no se usó", sinUsar.estado === 200 && sinUsar.cuerpo?.usado === false, JSON.stringify(sinUsar.cuerpo));

  h.es("apagado: la sala y el portero están listos (400 forma)", await h.pedir("/v1/activar", { premios: 2 }), 400, "forma");
  h.es("apagado: sin pagar no se activa", await h.activar(ana, "uno"), 402, "no-pagada");
  await h.imitar("pago", { cuenta: ana.cuenta, evento: x.evento("uno") });
  await h.imitar("portero", { modo: "corte" });
  h.es("apagado: pagado y sin el portero, falla", await h.activar(ana, "uno"), 502, "acceso");
  check("apagado: y no queda nada nuevo guardado en la lista", (await h.lista(ana))?.length === 0, JSON.stringify(await h.lista(ana)));
  await h.imitar("portero", { modo: "ok" });

  const activada = await h.activar(ana, "uno");
  h.es("apagado: con el portero de vuelta se activa con ese pago", activada, 200);
  check("apagado: Tus campañas la trae activada", (await h.fila(ana, "uno"))?.estado === "activada", JSON.stringify(await h.fila(ana, "uno")));
  h.es("apagado: el archivo firmado abre su sala", await h.pedir("/v1/campana", activada.cuerpo), 201);
  check("apagado: y pasa a viva", (await h.fila(ana, "uno"))?.estado === "viva", JSON.stringify(await h.fila(ana, "uno")));
  await nadaSalio(base, check);
}

export async function probarPrendido(base, x, check) {
  const h = herramientas(base, x, check);
  const { ana, beto } = x;
  await presentar(h, x);

  check("prendido: lo que se hizo apagado sigue en su lugar", (await h.fila(ana, "uno"))?.estado === "viva", JSON.stringify(await h.fila(ana, "uno")));
  const deUno = await h.usado(ana, "uno");
  check("prendido: el que ya tiene su sala figura usado", deUno.estado === 200 && deUno.cuerpo?.usado === true, JSON.stringify(deUno.cuerpo));

  const pedidoEn = Date.now();
  const lugar = await h.apartar(ana, "dos");
  const queda = (lugar.cuerpo?.hasta ?? 0) - pedidoEn;
  check("lugar: se aparta por unos minutos, sin decir que está pagado", lugar.estado === 200 && lugar.cuerpo?.pagado === undefined && queda > 0 && queda <= QUINCE_MINUTOS + 60_000, JSON.stringify(lugar.cuerpo));
  const mirada = await h.fila(ana, "dos");
  check("lugar: queda por abrir en Tus campañas, sin pagar", mirada?.estado === "por-abrir" && mirada?.pagado === false, JSON.stringify(mirada));
  check("lugar: otra cuenta no lo ve", (await h.lista(beto))?.length === 0);
  const otroAparato = await h.seguir(ana, "dos");
  check("lugar: desde otro aparato se sigue con su texto, sin firma", otroAparato.cuerpo?.estado === "por-abrir" && otroAparato.cuerpo?.firma === undefined && JSON.parse(otroAparato.cuerpo?.texto ?? "{}").evento === x.evento("dos"), JSON.stringify(otroAparato.cuerpo)?.slice(0, 120));

  const lleno = await h.apartar(beto, "tres");
  h.es("lugar: con el día lleno se dice antes de cobrar", lleno, 409, "sin-lugar");
  check("lugar: y con los días que sí tienen", Array.isArray(lleno.cuerpo?.dias) && lleno.cuerpo.dias.length > 0, JSON.stringify(lleno.cuerpo));
  h.es("lugar: dejarlo sin pagar lo borra", await h.pedir("/v1/lugar", { soltar: x.evento("dos"), sesion: ana.sesion }), 200);
  check("lugar: y ya no está en Tus campañas", (await h.fila(ana, "dos")) === null);
  h.es("lugar: el que se soltó es de quien lo pide después", await h.apartar(beto, "tres"), 200);
  h.es("lugar: y vuelve a quedar libre", await h.pedir("/v1/lugar", { soltar: x.evento("tres"), sesion: beto.sesion }), 200);

  h.es("lugar: se vuelve a apartar", await h.apartar(ana, "dos"), 200);
  await h.imitar("pago", { cuenta: ana.cuenta, evento: x.evento("dos") });
  await h.imitar("portero", { modo: "corte" });
  h.es("pagado: el pago entró y el portero no contesta", await h.activar(ana, "dos"), 502, "acceso");
  const pagada = await h.fila(ana, "dos");
  check("pagado: queda por abrir y dice que está pagado", pagada?.estado === "por-abrir" && pagada?.pagado === true, JSON.stringify(pagada));
  h.es("pagado: soltarlo no borra nada", await h.pedir("/v1/lugar", { soltar: x.evento("dos"), sesion: ana.sesion }), 200);
  check("pagado: sigue en Tus campañas", (await h.fila(ana, "dos"))?.pagado === true);
  h.es("pagado: y ocupa su lugar para los demás", await h.apartar(beto, "tres"), 409, "sin-lugar");

  // Los dos noes de lugar a la vez: el del portero para un evento más, y el del día. El que ya se pagó no lo frena ninguno.
  await h.imitar("portero", { modo: "sin-lugar" });
  h.es("sin lugar en el portero: se le dice a quien todavía no pagó", await h.pedir("/v1/activar", { premios: 2 }), 503, "sin-lugar");
  const suyo = await h.apartar(ana, "dos");
  check("sin lugar en el portero: del que ya se pagó, la sala dice que está pagado", suyo.estado === 200 && suyo.cuerpo?.pagado === true, JSON.stringify(suyo.cuerpo));
  const activada = await h.activar(ana, "dos");
  h.es("sin lugar en el portero: el que ya se pagó se activa igual", activada, 200);
  const sinAbrir = await h.usado(ana, "dos");
  check("activado: dice a qué hora abre, y que no se usó", sinAbrir.cuerpo?.usado === false && sinAbrir.cuerpo?.activado === x.abreMs, JSON.stringify(sinAbrir.cuerpo));
  h.es("activado: con otro día no se paga ni se activa de nuevo", await h.apartar(ana, "dos", 2), 409, "evento-otra-hora");
  h.es("activado: abre su sala con el día lleno", await h.pedir("/v1/campana", activada.cuerpo), 201);
  check("activado: y sale una sola vez, viva", (await h.lista(ana))?.filter((c) => c.evento === x.evento("dos")).map((c) => c.estado).join() === "viva", JSON.stringify(await h.lista(ana)));
  await nadaSalio(base, check);
}
