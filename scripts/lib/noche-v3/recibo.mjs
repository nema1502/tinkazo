/**
 * El recibo de la noche, armado y revisado como lo haría quien no estuvo (src/recibo-v3): pasa por un enlace, y lo que hay que mirar
 * afuera (el código del contrato, el historial, los avisos y el estado) se le pide a la red. Después se le cambia una cosa por vez, y
 * cada cambio tiene que dar rojo.
 */
import { deA } from "../ensayo-v3/util.mjs";
import { codigoDe } from "./red.mjs";

/** El enlace de un evento terminado: el que se compartiría, con las sales y sin el secreto. */
export async function enlaceDelEvento({ S, cadena, evento, wasm }) {
  const hashes = [...new Set([evento.apertura.hash, ...evento.tandas.map((t) => t.sello.hash), evento.cierre.hash])];
  const resultados = new Map();
  await deA(3, hashes, async (hash) => {
    const { resultXdr, resultMetaXdr } = await cadena.rpc("getTransaction", { hash });
    const r = S.resultadoDeLaRed(resultXdr, resultMetaXdr);
    if (r === null) throw new Error(`el resultado de la transacción ${hash} no da el hash que guardó la red`);
    resultados.set(hash, r.resultado);
  });
  const armado = S.armarRecibo(evento, { salDe: (tanda) => S.evento.salDeLaTanda(evento.secreto, tanda), wasm, resultados });
  if (!armado.ok) throw new Error(`el recibo no se arma: ${armado.porque}`);
  return { enlace: await S.encodeFragment(S.escribirRecibo(armado.recibo)), hashes };
}

/** Lo que dice la red de un evento, leído ahora. */
export async function testigosDe({ S, cadena, red, wasm, id, hashes, desde }) {
  const historial = new Map(
    await deA(3, hashes, async (hash) => {
      const t = await cadena.delHistorial(hash);
      return [hash, { salioBien: t.successful === true, bloque: Number(t.ledger), hora: BigInt(Date.parse(t.created_at) / 1000), sobre: t.envelope_xdr, hashDelResultado: S.hashDelResultado(t.result_xdr) }];
    }),
  );
  return {
    oficiales: [{ red: red.red, contrato: red.contractId, wasm, frase: red.passphrase }],
    ahora: BigInt((await cadena.ultimo()).hora),
    anunciado: { numero: id },
    codigo: (await codigoDe(cadena.rpc, red.contractId)) ?? "otro",
    historial,
    estado: await S.leerEvento(red, id),
    avisos: (await S.leerAvisos(red, S.deUnEvento(id), { desde })).avisos,
  };
}

const distinto = (hex) => `${hex[0] === "0" ? "1" : "0"}${hex.slice(1)}`;

/** Una cosa cambiada por vez en el recibo escrito, y qué tiene que decir el rojo. */
export const CAMBIOS = {
  "un nombre de la lista": { cambiar: (r) => void (r.list[0] = "Persona inventada"), dice: "lista-huella" },
  "dos personas cambiadas de lugar": { cambiar: (r) => void ([r.list[0], r.list[1]] = [r.list[1], r.list[0]]), dice: "lista-huella" },
  "una persona de más al final": { cambiar: (r) => void r.list.push("Persona que no estaba"), dice: "lista-cantidad" },
  "la sal de quienes llegaron": { cambiar: (r) => void (r.batches[1].salt = distinto(r.batches[1].salt)), dice: "lista-huella" },
  "el premio de una tanda": { cambiar: (r) => void (r.batches[2].labels[0] = "1. Otro premio"), dice: "programa" },
  "la firma del número por la de otra tanda": { cambiar: (r) => void (r.batches[2].signature = r.batches[0].signature), dice: "firma" },
  "el sobre de un sello por el de otro": { cambiar: (r) => void (r.batches[1].seal.envelope = r.batches[2].seal.envelope), dice: "sobre-distinto" },
  "el número de sala": { cambiar: (r) => void (r.room += 1), dice: "sala-distinta" },
  "la clave del evento": { cambiar: (r) => void (r.key = distinto(r.key)), dice: "otro-numero" },
};

/** Lo que el recibo se calla, y que solo se sabe porque la red todavía tiene el evento. */
export const CALLADOS = {
  "una tanda menos": { cambiar: (r) => void r.batches.pop(), dice: "mas-tandas" },
  "el cierre borrado": { cambiar: (r) => void delete r.close, dice: "ya-cerro" },
};

/** Revisa el recibo tal cual y con cada cambio. Devuelve `{ bueno, cambiados }`. */
export async function revisar({ S, enlace, testigos, cambios = { ...CAMBIOS, ...CALLADOS } }) {
  const leer = (r) => {
    if (!r.ok) throw new Error(`el recibo no se lee: ${r.porque}`);
    return r.recibo;
  };
  const una = (recibo) => S.revisarConFirmas(recibo, testigos, async (ronda, firma) => S.verifyRound(ronda, firma));
  const recibo = leer(await S.leerEnlace(enlace));
  const escrito = () => JSON.parse(JSON.stringify(S.escribirRecibo(recibo)));
  const bueno = await una(recibo);
  const cambiados = [];
  for (const [que, { cambiar, dice }] of Object.entries(cambios)) {
    const otro = escrito();
    cambiar(otro);
    const r = await una(leer(S.leerRecibo(otro)));
    const problemas = [...new Set(r.problemas.map((p) => p.tipo))];
    cambiados.push({ que, color: r.color, problemas, bien: r.color === "rojo" && problemas.includes(dice), dice });
  }
  return { bueno, cambiados };
}
