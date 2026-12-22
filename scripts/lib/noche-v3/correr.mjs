/** La noche en la red de prueba, de punta a punta (scripts/noche-v3.mjs): los frenos, las cuentas, la noche, las comprobaciones y el recibo. */
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { crearCadena } from "../ensayo-v3/cadena.mjs";
import { cargarReferencia } from "../ensayo-v3/cargar.mjs";
import { comprobarEvento } from "../ensayo-v3/comprobar.mjs";
import { comprobarHoras, textoDeLasHoras } from "../ensayo-v3/horas.mjs";
import { crearNumeros, enTablaDeTexto, entero, segundos, xlm } from "../ensayo-v3/numeros.mjs";
import { deA } from "../ensayo-v3/util.mjs";
import { Noche, claveDurable, jugar, muestrasDeLaHora } from "./noche.mjs";
import { enlaceDelEvento, revisar, testigosDe } from "./recibo.mjs";
import { Freno, carpetaAfuera, codigoDe, porQueNo } from "./red.mjs";

export const FALLA_DE_USO = "uso: node scripts/noche-v3.mjs [--guardar carpeta] [--salida carpeta]";
const explorador = (hash) => `https://stellar.expert/explorer/testnet/tx/${hash}`;
const enlaceA = (hash) => `[\`${hash.slice(0, 8)}…\`](${explorador(hash)})`;

/** La red de prueba con su contrato, o un freno. Hasta acá no se mandó nada. */
async function conectar(S) {
  const red = S.redParaSellarV3("testnet");
  if (!red) throw new Freno(porQueNo({ red }));
  const cadena = crearCadena({ S, raiz: null, rpcUrl: red.rpc.actual(), historial: S.HORIZON_URLS.testnet, grifo: null, passphrase: red.passphrase, contrato: red.contractId });
  const dice = await cadena.rpc("getNetwork");
  const historial = (await (await fetch(S.HORIZON_URLS.testnet, { signal: AbortSignal.timeout(20_000) })).json()).network_passphrase;
  const codigo = await codigoDe(cadena.rpc, red.contractId);
  const no = porQueNo({ red, dice, historial, codigo });
  if (no) throw new Freno(no);
  return { red, codigo, grifo: dice.friendbotUrl };
}

const NOMBRES = { open: "Abrir", "open con tanda": "Abrir con la tanda 1", seal: "Sellar", draw: "Grabar", close: "Cerrar" };
const tablaDeCostos = (filas) =>
  enTablaDeTexto(
    ["De quién", "Paso", "Personas", "Lugares", "XLM", "De eso, alquiler", "Instrucciones", "Bytes escritos", "Entradas", "Bloque", "Transacción"],
    filas.map((f) => [f.evento, NOMBRES[f.paso] ?? f.paso, String(f.personas), String(f.lugares), xlm(f.cobrado), xlm(f.alquiler), entero(f.instrucciones), entero(f.escritos), entero(f.entradas), entero(f.bloque), enlaceA(f.hash)]),
  );

export async function correrLaNoche({ decir, guardar }) {
  const carpeta = guardar === undefined ? null : carpetaAfuera(guardar);
  const S = await cargarReferencia(fileURLToPath(new URL("aplicacion.ts", import.meta.url)));
  const { red, codigo, grifo } = await conectar(S);
  decir(`La red de prueba contesta. El contrato es ${red.contractId}, con el código ${codigo}`);
  const cadena = crearCadena({ S, raiz: null, rpcUrl: red.rpc.actual(), historial: S.HORIZON_URLS.testnet, grifo: grifo.replace(/\/$/, ""), passphrase: red.passphrase, contrato: red.contractId });
  cadena.sha256 = codigo;

  if (carpeta) mkdirSync(carpeta, { recursive: true });
  const secreto = (nombre, contenido) => carpeta && writeFileSync(join(carpeta, nombre), contenido, { mode: 0o600 });
  const caja = await cadena.delGrifo();
  const cuentas = await cadena.crearCuentas(caja, 7, 1_000);
  const [organizadora, aparato, ajena, graba, deLaClave, queGraba, deLasHoras] = cuentas;
  const papeles = { caja, organizadora, aparato, ajena, graba, deLaClave, queGraba, deLasHoras };
  secreto("llaves.json", `${JSON.stringify(Object.fromEntries(Object.entries(papeles).map(([papel, c]) => [papel, { cuenta: c.id, llave: c.par.secret() }])), null, 1)}\n`);
  decir(`Ocho cuentas nuevas. Organiza ${organizadora.id}`);

  const numeros = crearNumeros(S);
  const comun = { S, cadena, red, numeros, decir };
  const noche = new Noche({ ...comun, cuentas: [organizadora, aparato, ajena, graba], alGuardar: (_, texto) => secreto("evento.json", texto) });
  if (carpeta) appendFileSync(join(carpeta, "numeros.txt"), `${new Date().toISOString()} ${noche.espejo.id}\n`);
  const [, durable] = await Promise.all([jugar(noche), claveDurable({ ...comun, cuentas: [deLaClave, queGraba] })]);
  const muestras = await muestrasDeLaHora({ ...comun, cuenta: deLasHoras, filasDe: (filas) => comprobarHoras({ S, cadena, filas }) });

  decir("Rehaciendo los dos eventos desde la red, con la referencia y con la tercera cuenta");
  const { evento } = noche;
  const sales = new Map([2, 3].map((t) => [t, S.evento.salDeLaTanda(evento.secreto, t)]));
  const lista = evento.lista.map((l) => l.nombre);
  const [deLaNoche, deLaDurable] = await deA(2, [
    { id: noche.espejo.id, lista, sales, desde: noche.espejo.primerBloque, tandas: 3 },
    { id: durable.id, lista: durable.lista, desde: durable.e.primerBloque, tandas: 1 },
  ], (x) => comprobarEvento({ cadena, ...x }));
  const horas = await comprobarHoras({ S, cadena, filas: numeros.filas });
  const problemas = [...deLaNoche.problemas, ...deLaDurable.problemas, ...horas.problemas];

  decir("Armando el recibo y revisándolo");
  const { enlace, hashes } = await enlaceDelEvento({ S, cadena, evento, wasm: codigo });
  const testigos = await testigosDe({ S, cadena, red, wasm: codigo, id: noche.espejo.id, hashes, desde: noche.espejo.primerBloque });
  const { bueno, cambiados } = await revisar({ S, enlace, testigos });
  if (bueno.color !== "verde") problemas.push(`el recibo da ${bueno.color}: ${[...bueno.problemas, ...bueno.faltas].map((p) => `${p.tipo} ${p.detalle ?? ""}`).join(", ")}`);
  for (const c of cambiados) if (!c.bien) problemas.push(`el recibo con ${c.que} cambiado da ${c.color} (${c.problemas.join(", ")}) y tenía que dar rojo por ${c.dice}`);
  const duenos = evento.tandas.map((t) => S.evento.resultadoDe(evento, t.tanda).duenos);
  if (JSON.stringify(bueno.tandas.map((t) => t.premios.map((p) => p.linea))) !== JSON.stringify(duenos)) problemas.push("el recibo da otros dueños que la aplicación");

  const premios = evento.tandas.flatMap((t) => t.etiquetas.map((e, i) => [String(t.tanda), e, lista[duenos[t.tanda - 1][i]]]));
  const texto = [
    `El evento es \`${noche.espejo.id}\`, la sala ${entero(Number(noche.espejo.sala))}, en el contrato \`${red.contractId}\`.`,
    ...problemas.map((p) => `**Mal:** ${p}`),
    "### La noche, jugada por la aplicación",
    enTablaDeTexto(["Paso", "Del toque a saberlo (s)", "Bloque", "Transacción"], noche.pasos.map((p) => [p.que, segundos(p.tardo), entero(p.bloque), enlaceA(p.hash)])),
    enTablaDeTexto(["Tanda", "Premio", "Se lo llevó"], premios),
    "### Lo que tenía que fallar",
    "Cada una se simuló y se mandó igual. La red la tomó, falló con ese error, y lo que guarda del evento quedó igual, byte por byte.",
    enTablaDeTexto(["Qué", "Error", "Bloque", "Transacción"], noche.rechazos.map((r) => [r.que, r.error, entero(r.bloque), enlaceA(r.hash)])),
    enTablaDeTexto(["Lo mismo, pedido a la aplicación", "Contestó, sin mandar nada"], noche.avisados.map((a) => [a.que, a.dijo])),
    "### Las tres comprobaciones",
    `**La hora.** ${textoDeLasHoras(horas)}`,
    `**La sala.** ${deLaNoche.problemas.length ? "Quedó en rojo: arriba dice por qué." : `El resultado de la apertura que guarda el historial prueba la sala ${entero(Number(noche.espejo.sala))}, y con otro número no da.`}`,
    `**La clave durable.** Se abrió con ella (${enlaceA(durable.abrio)}), se cerró (${enlaceA(durable.cerro)}) y abrir otra vez da ${durable.error} (${enlaceA(durable.otra)}). Su marca vive hasta el bloque ${entero(durable.vence)} sin que nadie la estire.`,
    "### El recibo",
    `Pesa ${entero(enlace.length)} letras. Tal cual da **${bueno.color}**.`,
    enTablaDeTexto(["Con una cosa cambiada", "Da", "Por qué"], cambiados.map((c) => [c.que, c.color, c.problemas.join(", ")])),
    "### Lo que costó",
    tablaDeCostos(numeros.filas),
  ].join("\n\n");
  const datos = { red: red.red, contrato: red.contractId, codigo, evento: noche.espejo.id, sala: noche.espejo.sala, pasos: noche.pasos, premios, rechazos: noche.rechazos, avisados: noche.avisados, durable: { ...durable, e: undefined, lista: undefined }, horas, muestras, recibo: { letras: enlace.length, color: bueno.color, cambiados }, problemas, filas: numeros.filas };
  // El recibo con lo que dice el historial, para poder revisarlo otra vez sin la red. Los sobres ya van en el enlace.
  const historial = Object.fromEntries([...testigos.historial].map(([hash, { sobre: _s, ...t }]) => [hash, { ...t, hora: Number(t.hora) }]));
  const recibo = { red: red.red, contrato: red.contractId, frase: red.passphrase, wasm: codigo, evento: noche.espejo.id, enlace, historial };
  return { bien: problemas.length === 0, texto, datos, recibo };
}
