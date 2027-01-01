#!/usr/bin/env node
/**
 * El auditor de los ocho ritmos (`src/ritmos/`): arma la muestra de cada uno sin parlante y la mide.
 *
 * Para cada ritmo, a 44.100 y a 48.000 muestras por segundo, saca la sonoridad, el pico real, el pulso que se oye contra el de
 * la tabla, los golpes por compás, la huella de la partitura y la del audio. Escribe un informe y un WAV por ritmo.
 *
 * Sale con 1 si un ritmo está fuera de -18 LUFS con 2 de margen, si dentro de un juego no suena a la altura de la música de hoy, si el pico pasa de -1 dBTP, si el pulso no es el de la tabla,
 * si cuando cae el bombo el bajo y las voces largas no bajan entre 2 y 3 dB o tardan en volver, si calcular la percusión tarda más de tres segundos en un equipo lento,
 * si dos corridas no suenan igual, si la partitura cambia con la frecuencia o si aparece un archivo de audio en el motor.
 *
 * La huella de la partitura es la misma en cualquier aparato. La del audio vale para una misma frecuencia y un mismo navegador, y
 * mira cuánto suena cada pulso y no cada muestra (`huellaDelAudio`, en `scripts/lib/ritmos-medidas.mjs`, dice por qué).
 *
 * No hace falta el sitio armado ni red. Uso:
 *   CDP_PORT=9780 node scripts/audit-ritmos.mjs [ritmo ...] [--salida <carpeta>] [--mezcla] [--estilo tambores|8bits|mezcla] [--json]
 * `--mezcla` suma cuánto suena cada instrumento por separado. `--estilo` los mide en otro de los estilos
 * de `src/ritmos/estilos.ts`. Lo que baja cuando cae el bombo y lo que tarda en calcularse la percusión son siempre los de los tambores.
 */
import { createServer } from "node:http";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { enLaPagina, launch, sleep } from "./lib/browser.mjs";
import { archivosDeAudio, huecoDelBombo, huella, huellaDelAudio, loQueCambia, METAS, problemasDelRitmo, pulsoQueSeOye } from "./lib/ritmos-medidas.mjs";
import { escribirWav, medirSenal } from "./lib/senal.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const donde = args.indexOf("--salida");
const salida = resolve(donde >= 0 && args[donde + 1] ? args[donde + 1] : join(tmpdir(), "tinkazo-ritmos"));
const pedidos = args.filter((a, i) => !a.startsWith("--") && !["--salida", "--estilo"].includes(args[i - 1]));
const FRECUENCIAS = [44100, 48000];
const ESTILO = args.includes("--estilo") ? args[args.indexOf("--estilo") + 1] : "tambores";

/** El motor de los ritmos, armado en la memoria: el nombre de cada pedazo y su código. */
async function empaquetar() {
  const { build } = await import("vite");
  const r = await build({
    configFile: false,
    root: RAIZ,
    logLevel: "silent",
    worker: { format: "es" },
    build: { write: false, minify: false, target: "es2022", lib: { entry: resolve(RAIZ, "src/ritmos/render.ts"), formats: ["es"], fileName: "ritmos" } },
  });
  return new Map((Array.isArray(r) ? r[0] : r).output.map((o) => [`/${o.fileName}`, String(o.type === "chunk" ? o.code : o.source)]));
}

/** La página vacía donde se arma: carga el motor y lo deja a mano. */
const PAGINA = '<!doctype html><meta charset="utf-8"><title>ritmos</title><script type="module">import * as Ritmos from "/ENTRADA"; window.Ritmos = Ritmos;</script>';

const arma = (page, id, sr, solo = "", enElJuego = false) => enLaPagina(page, (i, s, x, j, o) => window.Ritmos.renderizar(i, s, x || undefined, j, o), id, sr, solo, enElJuego, ESTILO);
async function canal(page, cual, n) {
  const POR_TROZO = 250_000, partes = [];
  for (let d = 0; d < n; d += POR_TROZO) partes.push(Buffer.from(await enLaPagina(page, (c, a, b) => window.Ritmos.trozo(c, a, b), cual, d, POR_TROZO), "base64"));
  const todo = Buffer.concat(partes);
  return new Float32Array(todo.buffer.slice(todo.byteOffset, todo.byteOffset + n * 4));
}

/** Cuántos golpes da cada instrumento por compás, contando la muestra entera. */
const porCompas = (cuenta, compases) => Object.fromEntries(Object.entries(cuenta).sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, Math.round((n / compases) * 10) / 10]));

function informe(r) {
  const f = (v) => v.toFixed(1), m = r.medidas;
  return [
    `# ${r.id}`, "",
    `Compás ${r.compas}, pulso ${r.pulso}. ${r.problemas.length ? "NO PASA" : "Pasa"}.`, "",
    "| | 44.100 | 48.000 |", "|---|---|---|",
    `| Sonoridad (meta ${METAS.lufs} con ${METAS.margen} de margen) | ${m.map((x) => `${f(x.lufs)} LUFS`).join(" | ")} |`,
    `| Dentro de un juego (la música de hoy, ${METAS.enElJuego}) | ${m.map((x) => `${f(x.enElJuego)} LUFS`).join(" | ")} |`,
    `| Pico real (tope ${METAS.picoDb}) | ${m.map((x) => `${f(x.picoDb)} dBTP`).join(" | ")} |`,
    `| Pulso que se oye | ${m.map((x) => f(x.pulsoOido)).join(" | ")} |`,
    `| Lo que pierde en un parlante que corta en 150 Hz | ${m.map((x) => `${f(x.pierde150)} LU`).join(" | ")} |`,
    `| Huella de la partitura | ${m.map((x) => x.partitura).join(" | ")} |`,
    `| Huella del audio, corrida 1 | ${m.map((x) => x.audio[0]).join(" | ")} |`,
    `| Huella del audio, corrida 2 | ${m.map((x) => x.audio[1]).join(" | ")} |`,
    `| Lo que cambia entre las dos, bajo la música | ${m.map((x) => `${f(x.cambia)} dB`).join(" | ")} |`, "",
    `Cuando cae el bombo, el bajo y las voces largas bajan ${f(m[0].hueco.baja)} dB, y a los 150 ms les faltan ${f(m[0].hueco.vuelve)} (${m[0].hueco.golpes} golpes).`, "",
    `Golpes por compás: ${f(r.golpesPorCompas)}. ${Object.entries(r.instrumentos).map(([k, v]) => `${k} ${v}`).join(", ")}.`, "",
    ...(r.mezcla ? [`Cuánto suena cada instrumento solo, en el momento más fuerte (LUFS): ${Object.entries(r.mezcla).map(([k, v]) => `${k} ${f(v)}`).join(", ")}.`, ""] : []),
    `Archivos de audio en el motor: ${r.archivos}. Fuentes: ${r.fuentes}. Suposiciones por confirmar: ${r.suposiciones}.`, "",
    `Navegador: ${r.navegador}. La huella de la partitura es la misma en cualquier aparato. La del audio vale para una misma frecuencia y un mismo navegador.`,
    ...(r.problemas.length ? ["", ...r.problemas.map((p) => `- ${p}`)] : []), "",
  ].join("\n");
}

async function main() {
  mkdirSync(salida, { recursive: true });
  const pedazos = await empaquetar(), entrada = [...pedazos.keys()].find((k) => /^\/ritmos\.m?js$/.test(k)) ?? "";
  if (!entrada) throw new Error(`no salió el motor de los ritmos: ${[...pedazos.keys()].join(", ")}`);
  // Ningún archivo de audio: ni en el código del motor ni pegado adentro de lo que se arma, ni pedido por la página.
  const enElMotor = archivosDeAudio(readdirSync(join(RAIZ, "src"), { recursive: true }).map(String));
  enElMotor.push(...archivosDeAudio([...pedazos.keys()]));
  if ([...pedazos.values()].some((codigo) => /data:(?:audio|application\/ogg)/i.test(codigo))) enElMotor.push("pegado en el código armado");
  const pedidosDeLaPagina = [];
  const srv = createServer((q, r) => {
    pedidosDeLaPagina.push(q.url ?? "");
    const codigo = pedazos.get(q.url ?? "");
    if (codigo !== undefined) r.writeHead(200, { "content-type": "text/javascript; charset=utf-8" }).end(codigo);
    else r.writeHead(q.url === "/" ? 200 : 404, { "content-type": "text/html; charset=utf-8" }).end(PAGINA.replace("/ENTRADA", entrada));
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  const browser = await launch({ port: Number(process.env.CDP_PORT || 9780), width: 800, height: 600, exige3D: false });
  const hechos = [];
  try {
    const page = await browser.open(`http://127.0.0.1:${srv.address().port}/`);
    for (let i = 0; !(await enLaPagina(page, () => typeof window.Ritmos?.ficha === "function").catch(() => false)); i++) {
      if (i > 240) throw new Error("en 60 segundos no cargó el motor de los ritmos");
      await sleep(250);
    }
    const estilos = await enLaPagina(page, () => [...window.Ritmos.LOS_ESTILOS]);
    if (!estilos.includes(ESTILO)) throw new Error(`no hay ningún estilo que se llame ${ESTILO}: son ${estilos.join(", ")}`);
    const navegador = await enLaPagina(page, () => /Chrome\/[\d.]+/.exec(navigator.userAgent)?.[0] ?? "desconocido");
    const deDonde = JSON.parse(readFileSync(join(RAIZ, "docs/ritmos-fuentes.json"), "utf8"));
    const fichas = (await enLaPagina(page, () => window.Ritmos.ficha())).map((x) => ({ ...x, fuentes: deDonde[x.id]?.fuentes.length ?? 0, suposiciones: deDonde[x.id]?.suposiciones.length ?? 0 }));
    const lista = fichas.filter((x) => !pedidos.length || pedidos.includes(x.id));
    if (!lista.length) throw new Error(`no hay ningún ritmo que se llame así: ${pedidos.join(", ")}`);
    // Un equipo seis veces más lento que este: cada golpe se calcula la primera vez que suena, así que lo que se mide se reparte en el juego.
    await page.send("Emulation.setCPUThrottlingRate", { rate: 6 });
    const calculo = await enLaPagina(page, () => window.Ritmos.loQueTardaEnCalcular(48000));
    await page.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    console.log(`en un equipo lento, los ${calculo.cuantos} golpes se calculan en ${calculo.todo.toFixed(0)} ms, y el más caro en ${calculo.elMasCaro.toFixed(0)}`);
    for (const x of lista) {
      const medidas = [];
      let partitura = [], instrumentos = {};
      for (const sr of FRECUENCIAS) {
        const audio = [];
        let L, R, r, cambia = 0;
        for (let vez = 0; vez < 2; vez++) {
          r = await arma(page, x.id, sr);
          const l = await canal(page, 0, r.n), d = await canal(page, 1, r.n);
          if (L) cambia = loQueCambia([l, d], [L, R]);
          [L, R] = [l, d];
          audio.push(huellaDelAudio(L, R, sr, 60 / x.pulso));
        }
        // La sonoridad y el pulso son los del ritmo, sin el golpe del final. El pico, el de todo.
        const hasta = Math.round((x.golpe - 0.4) * sr), solo = medirSenal(L.subarray(0, hasta), R.subarray(0, hasta), sr), todo = medirSenal(L, R, sr);
        ({ partitura, instrumentos } = r);
        const j = await arma(page, x.id, sr, "", true), enElJuego = medirSenal((await canal(page, 0, j.n)).subarray(0, hasta), (await canal(page, 1, j.n)).subarray(0, hasta), sr).I;
        medidas.push({ sr, lufs: solo.I, enElJuego, picoDb: todo.picoRealDb, recortes: todo.recortes, corto: solo.corto, pierde150: solo.pierde150, pulso: x.pulso, pulsoOido: pulsoQueSeOye(L.subarray(0, hasta), R.subarray(0, hasta), sr, x), partitura: huella(partitura.join("\n")), audio, cambia, fuentes: x.fuentes });
        if (sr === FRECUENCIAS[0]) {
          const blando = async (conBombo) => {
            const b = await enLaPagina(page, (i, s, c) => window.Ritmos.renderizarLoBlando(i, s, c), x.id, sr, conBombo);
            return { x: await canal(page, 0, b.n), horas: b.horas };
          };
          const con = await blando(true), sin = await blando(false);
          medidas[0].hueco = huecoDelBombo(con.x, sin.x, sr, con.horas);
        }
        if (sr === FRECUENCIAS[0]) writeFileSync(join(salida, `${x.id}.wav`), escribirWav(L, R, sr));
      }
      const compases = (x.golpe - 0.45) / x.duraCompas, problemas = [...new Set(medidas.flatMap((m) => problemasDelRitmo(m)))];
      if (medidas[0].partitura !== medidas[1].partitura) problemas.push("la partitura cambia con la frecuencia");
      if (!(calculo.todo <= METAS.calculo)) problemas.push(`calcular la percusión tarda ${calculo.todo.toFixed(0)} ms en un equipo lento y el tope es ${METAS.calculo}`);
      if (enElMotor.length) problemas.push(`hay archivos de audio en el motor: ${enElMotor.join(", ")}`);
      const pidio = pedidosDeLaPagina.filter((u) => u !== "/" && u !== "/favicon.ico" && !pedazos.has(u));
      if (pidio.length) problemas.push(`la página pidió archivos: ${pidio.join(", ")}`);
      let mezcla;
      if (args.includes("--mezcla")) {
        mezcla = {};
        for (const k of Object.keys(instrumentos)) {
          const { n } = await arma(page, x.id, 44100, k);
          mezcla[k] = medirSenal(await canal(page, 0, n), await canal(page, 1, n), 44100).momentanea;
        }
      }
      const r = { ...x, medidas, ...(mezcla ? { mezcla } : {}), instrumentos: porCompas(instrumentos, compases), golpesPorCompas: partitura.length / compases, archivos: enElMotor.length, navegador, problemas };
      hechos.push(r);
      writeFileSync(join(salida, `${x.id}.md`), informe(r));
      writeFileSync(join(salida, `${x.id}.partitura.txt`), `${partitura.join("\n")}\n`);
      const [a, b] = medidas;
      console.log(`${problemas.length ? "✗" : "✓"} ${x.id.padEnd(10)} ${a.lufs.toFixed(1)} y ${b.lufs.toFixed(1)} LUFS, en un juego ${a.enElJuego.toFixed(1)}, pico ${a.picoDb.toFixed(1)} y ${b.picoDb.toFixed(1)} dBTP, pulso ${a.pulsoOido.toFixed(1)} de ${x.pulso}, corto ${a.corto.toFixed(1)}, pierde ${a.pierde150.toFixed(1)} LU en 150 Hz, baja ${a.hueco.baja.toFixed(1)} dB con el bombo y le faltan ${a.hueco.vuelve.toFixed(1)} a los 150 ms, partitura ${a.partitura}, audio ${a.audio[0]} y ${b.audio[0]}`);
      for (const p of problemas) console.log(`    - ${p}`);
    }
    writeFileSync(join(salida, "ritmos.json"), JSON.stringify(hechos, null, 2));
    if (args.includes("--json")) console.log(JSON.stringify({ auditor: "ritmos", objetivo: "ritmos", aprobadas: hechos.filter((h) => !h.problemas.length).length, total: hechos.length }));
  } finally {
    await browser.close();
    srv.close();
  }
  const mal = hechos.filter((h) => h.problemas.length);
  console.log(mal.length ? `\n${mal.length} de ${hechos.length} ritmos no pasan` : `\nlos ${hechos.length} ritmos pasan`);
  return mal.length ? 1 : 0;
}

main().then(
  (c) => process.exit(c),
  (e) => {
    console.error(e);
    process.exit(2);
  },
);
