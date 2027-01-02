/**
 * Una campaña de personas contra el Worker de la sala levantado de verdad (ver `correr.mjs`): quien cambia de celular, quien salió y vuelve,
 * quien entra en otro con la lista cerrada, No soy yo y la alarma de las 24 horas. Las tablas y las consultas de los celulares corren en el
 * motor real y no en el SQLite de Node.
 *
 * Google, el proveedor de cuentas y la red son de mentira (`entrada.mjs`). La sala vive lo que diga `VIDA_MS`.
 */
import { createSign, generateKeyPairSync, randomBytes } from "node:crypto";
import { ed25519 } from "@noble/curves/ed25519.js";

export const CLIENTE = "cliente-de-prueba.apps.example.org";
export const VIDA_MS = 45_000;
const SITIO = { Origin: "https://tinkazo.app", "Content-Type": "application/json" };
const b64 = (x) => Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString("base64url");
const azar = (n) => randomBytes(n).toString("base64url");

/** `organiza`: una dirección bien formada. `secreta`: la llave que firma las campañas de la prueba. */
export async function probarPersonas(base, { organiza, secreta }, check) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const imitar = (que, cuerpo) => fetch(`${base}/__prueba/${que}`, { method: "POST", headers: SITIO, body: JSON.stringify(cuerpo) });
  await imitar("google", { keys: [{ ...publicKey.export({ format: "jwk" }), kid: "de-prueba", alg: "RS256", use: "sig" }] });
  const deGoogle = (quien) => {
    const s = Math.floor(Date.now() / 1000);
    const datos = { iss: "https://accounts.google.com", aud: CLIENTE, sub: quien, email: `${quien}@example.org`, email_verified: true, name: quien, iat: s - 5, exp: s + 3_000 };
    const texto = `${b64({ alg: "RS256", kid: "de-prueba", typ: "JWT" })}.${b64(datos)}`;
    return `${texto}.${createSign("RSA-SHA256").update(texto).sign(privateKey).toString("base64url")}`;
  };

  const desde = Date.now();
  const token = azar(16);
  const texto = JSON.stringify({
    v: 1, evento: `personas-${randomBytes(4).toString("hex")}`, red: "mainnet", identidad: "persona", estado: "abierta",
    empresa: { nombre: "Casa Andina", logo: null, color: "verde" }, lugar: { es: "Feria del libro", en: "Book fair" }, zona: "America/La_Paz",
    premios: ["50000000"], abre_ms: desde - 60_000, cierra_ms: desde + 3_600_000, sorteo_ms: desde + 7_200_000, recibir_hasta_ms: desde + 30 * 86_400_000,
    entrada: "google", pasos: [], bases: { es: "Participar es gratis.", en: "Taking part is free." }, anotadas: 0, contrato: null, promo: null, comprobante: null,
    organizadora: organiza,
  });
  const firma = Buffer.from(ed25519.sign(new TextEncoder().encode(texto), secreta)).toString("base64url");
  const pedir = async (ruta, cuerpo, { metodo = "POST", conToken = false } = {}) => {
    const r = await fetch(`${base}${ruta}`, { method: metodo, headers: { ...SITIO, ...(conToken ? { Authorization: `Bearer ${token}` } : {}) }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }) });
    return { estado: r.status, cuerpo: await r.json().catch(() => null) };
  };
  const creada = await pedir("/v1/campana", { texto, firma, intento: token, codigo: true });
  check("personas: la campaña se crea", creada.estado === 201, JSON.stringify(creada.cuerpo));
  if (creada.estado !== 201) return;
  const sala = `/v1/sala/${creada.cuerpo.id}`;
  const organizar = (ruta, cuerpo, metodo) => pedir(`${sala}/campana${ruta}`, cuerpo, { metodo, conToken: true });
  const fase = async (que, mas = {}) => (await organizar("/fase", { fase: que, ...mas }, "PUT")).estado;
  await fase("abierta");
  const pase = (await organizar("/pase", undefined, "GET")).cuerpo?.p;
  const entrar = async (quien, llave) => pedir(`${sala}/campana/alta`, { google: deGoogle(quien), d: "A".repeat(60), llave, p: pase });
  const yo = async (llave, mas = {}) => (await pedir(`${sala}/campana/yo?con=mira`, { llave, ...mas })).cuerpo ?? {};
  const lista = async () => (await pedir(`${sala}/equipos?desde=0`, undefined, { metodo: "GET", conToken: true })).cuerpo ?? [];
  const es = (nombre, dice, debe, sin = []) =>
    check(`personas: ${nombre}`, Object.entries(debe).every(([k, v]) => dice[k] === v) && sin.every((k) => !(k in dice)), JSON.stringify(dice));
  const SIN_CODIGO = ["codigo", "puesto", "visto"];

  const [uno, dos, tres, deBeto, deCora] = Array.from({ length: 5 }, () => azar(16));
  check("personas: Beto y Ana se anotan", (await entrar("beto", deBeto)).estado === 201 && (await entrar("ana", uno)).estado === 201);
  check("personas: Ana pasa a otro celular", (await entrar("ana", dos)).estado === 200);
  es("el que dejó dice que está, y que pudo ser prestado", await yo(uno), { anotada: true, mira: true });
  es("el suyo dice que está", await yo(dos), { anotada: true }, ["mira"]);

  const { n, cuenta: ana } = (await lista()).reduce((a, b) => (b.n > a.n ? b : a));
  check("personas: quien organiza la saca por error", (await organizar("/quitar", { n, motivo: "evento" })).estado === 204);
  es("el suyo lee el motivo", await yo(dos), { anotada: false, quitada: "evento" }, ["mira"]);
  es("el que dejó, no", await yo(uno), { anotada: false, quitada: "otro", mira: true });
  check("personas: la deja volver", (await organizar("/volver", { cuenta: ana })).estado === 204);
  es("el suyo se entera, y la página de antes lee primero que salió", await yo(dos), { anotada: false, volvio: true, quitada: "otro" }, ["mira"]);
  es("y en la consulta siguiente, que no está", await yo(dos), { anotada: false, volvio: true }, ["quitada"]);
  es("el que dejó también se entera", await yo(uno), { anotada: false, volvio: true, mira: true });
  check("personas: se anota de nuevo", (await entrar("ana", dos)).estado === 201 && (await lista()).length === 2);
  es("el que dejó vuelve a decir que está", await yo(uno), { anotada: true, mira: true }, ["volvio"]);

  check("personas: Cora se anota", (await entrar("cora", deCora)).estado === 201);
  const cora = (await lista()).reduce((a, b) => (b.n > a.n ? b : a));
  await organizar("/quitar", { n: cora.n, motivo: "evento" });
  await organizar("/volver", { cuenta: cora.cuenta });
  check("personas: Eli se anota en el celular de Beto", (await entrar("eli", deBeto)).estado === 201);
  const eli = (await lista()).reduce((a, b) => (b.n > a.n ? b : a));
  await organizar("/quitar", { n: eli.n, motivo: "repetida" });
  es("al sacar a Eli, ese celular sigue diciendo que Beto está", await yo(deBeto), { anotada: true }, ["quitada", "mira"]);
  await organizar("/volver", { cuenta: eli.cuenta });
  check("personas: la lista cierra", (await fase("cerrada")) === 204);
  es("quien volvió y no llegó a anotarse lee que salió, sin el motivo de antes", await yo(deCora), { anotada: false, quitada: "otro", tarde: true }, ["volvio"]);
  es("en el de dos personas, salió quien se anotó ahí, y queda la otra", await yo(deBeto), { anotada: false, tarde: true, mira: true, queda: true });
  es("No soy yo ahí: vuelve a ser el de Beto", await yo(deBeto, { suelta: true }), { anotada: true }, ["mira", "quitada"]);
  check("personas: con la lista cerrada Ana entra en otro celular", (await entrar("ana", tres)).estado === 200);

  const cuentas = (await lista()).map((x) => x.cuenta).sort();
  const sorteo = String(Date.now());
  const sello = { sorteo, organizer: organiza, ronda: 100_000_000, numWinners: 1, cuentas };
  await imitar("sello", sello);
  const sellada = await organizar("/fase", { fase: "sellada", sorteo }, "PUT");
  check("personas: la lista se sella", sellada.estado === 204, JSON.stringify(sellada.cuerpo));
  await imitar("sello", { ...sello, sorteado: true, ganadores: [cuentas.indexOf(ana)] });
  const contrato = (await (await fetch(`${base}/__prueba/contrato`)).json()).contrato;
  const comprobante = `/verificar.html#r${b64({ v: 2, names: ["Ana", "Beto"], round: sello.ronda, net: "mainnet", contract: contrato, id: sorteo })}`;
  const resultado = await organizar("/resultado", { sorteo, comprobante }, "PUT");
  check("personas: el resultado se guarda", resultado.estado === 204, JSON.stringify(resultado.cuerpo));

  const ganadora = await yo(dos);
  es("quien ganó tiene su código en el celular donde se anotó", ganadora, { anotada: true, gano: true, puesto: 0 }, ["mira"]);
  check("personas: son cuatro cifras", /^\d{4}$/.test(ganadora.codigo ?? ""));
  es("y entrar en otro no se lo sacó: en ese está el mismo", await yo(tres), { gano: true, codigo: ganadora.codigo });
  es("el que dejó dice que ganó, sin el código", await yo(uno), { gano: true, mira: true }, SIN_CODIGO);
  es("No soy yo en el otro: la sala olvida de quién era", await yo(tres, { suelta: true }), { anotada: false }, ["gano", ...SIN_CODIGO]);
  es("y el suyo sigue igual", await yo(dos), { gano: true, codigo: ganadora.codigo });
  check("personas: vuelve a entrar ahí", (await entrar("ana", tres)).estado === 200);

  // La alarma de las 24 horas, acá de segundos: queda solo lo del premio que falta.
  await new Promise((r) => setTimeout(r, Math.max(0, desde + VIDA_MS + 4_000 - Date.now())));
  check("personas: la alarma borró la lista", (await lista()).length === 1, JSON.stringify(await lista()));
  es("después, quien ganó sigue con su código", await yo(dos), { gano: true, codigo: ganadora.codigo }, ["mira"]);
  es("también en el otro donde entró", await yo(tres), { gano: true, codigo: ganadora.codigo });
  es("y el que dejó sigue sin él", await yo(uno), { gano: true, mira: true }, SIN_CODIGO);
  for (const llave of [deBeto, deCora]) es("de los demás no queda nada", await yo(llave), { anotada: false }, ["gano", "volvio", "quitada"]);
  const { hosts } = await (await fetch(`${base}/__prueba/salidas`)).json();
  const imitados = ["server.api.pollar.xyz", "rpc.prueba.invalid", "horizon.stellar.org", "pm.tinkazo.app", "www.googleapis.com"];
  check("personas: el Worker no llamó a nada que no fuera una imitación", hosts.every((host) => imitados.includes(host)), JSON.stringify(hosts));
}
