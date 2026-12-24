/**
 * Arma el video de un sorteo de mentira (#31) con Chrome y lo comprueba leyendo el archivo.
 *
 *   node scripts/ver-video.mjs --juego race --gente 12 [--ganan 1] [--lang es] [--formas vertical,horizontal] [--salida .video]
 *     [--medio siempre|puede|nunca] [--nombre "..."] [--nombres "a,b"] [--premios "a,b"] [--evento "..."] [--semilla 7] [--prueba 1] [--enlace ...] [--repetir 1]
 *
 * Deja en la carpeta de salida, por cada forma, el MP4 y una hoja con doce cuadros (`--hoja 24` pone más). Construye la página de muestra
 * (`muestras/video.html`) como se construye el sitio y la sirve con la misma política de contenido de producción, así que también
 * comprueba que el juego se pueda volver a jugar con ella. `--medio siempre`, lo normal acá, dibuja el juego en 3D aunque la máquina no
 * tenga placa de video: tarda más y sale igual. Para medir de verdad cuánto tarda, `--medio puede` en una máquina con placa y
 * `TINKAZO_GPU=1`. Con `--repetir 1` lo arma dos veces y compara los cuadros uno por uno.
 *
 * `--frenar 4` pone el procesador cuatro veces más lento, como un teléfono de gama media, y `--sin AudioEncoder` le saca algo al
 * navegador para mirar el camino de respaldo. Con `--armado queda` deja lo construido y con `--armado no` usa lo que quedó, para armar varios seguidos.
 *
 * Sale con 1 si algo no se cumple: la duración, las medidas, el peso, que imagen y sonido terminen juntos, que el golpe caiga en su
 * cuadro, la sonoridad o que el QR del final se lea, también achicado y comprimido como lo manda un chat.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { launch } from "./lib/browser.mjs";
import { leerMp4 } from "./lib/mp4-leer.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), ".."), args = process.argv.slice(2);
const arg = (clave, si) => { const i = args.indexOf(`--${clave}`); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : si; };
const salida = resolve(raiz, arg("salida", ".video")), armado = join(salida, "sitio"), nombre = arg("como", `${arg("juego", "race")}-${arg("gente", "12")}`);
const PASAN = ["juego", "gente", "ganan", "lang", "nombre", "nombres", "premios", "evento", "semilla", "prueba", "enlace", "sin"];

/** Lo que mide cada forma, y lo que puede pesar. */
const FORMAS = { vertical: { ancho: 720, alto: 1280 }, horizontal: { ancho: 1280, alto: 720 } };
const PESO = 8e6;
let mal = 0;
const comprobar = (que, bien, dato) => { if (!bien) mal++; console.log(`  ${bien ? "bien" : "MAL "}  ${que}: ${dato}`); };
/** Cada espera tiene su tope: una página trabada dice en qué paso quedó. */
const conTope = (p, ms, paso) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(`${paso} no terminó en ${ms / 1000} s`)), ms); })]).finally(() => clearTimeout(t)); };

mkdirSync(salida, { recursive: true });
if (arg("armado", "si") !== "no") {
  // Con la cara nueva, como el sitio: sin ella, los juegos dibujan emblemas donde la gente ve personas.
  process.env.VITE_MUNDO ??= "1";
  await build({ root: raiz, configFile: false, logLevel: "warn", worker: { format: "es" }, build: { outDir: armado, emptyOutDir: true, target: "es2022", reportCompressedSize: false, rollupOptions: { input: join(raiz, "muestras/video.html") } } });
}
const vercel = JSON.parse(readFileSync(join(raiz, "vercel.json"), "utf8"));
// La política deja ver un video de la misma dirección y no uno recién armado: solo la muestra lo reproduce en la página.
for (const h of vercel.headers ?? []) for (const x of h.headers) if (x.key === "Content-Security-Policy") x.value = x.value.replace("media-src 'self'", "media-src 'self' blob:");
const servidor = await servirComoVercel({ dist: armado, vercel });
const chrome = await launch({ port: Number(process.env.CDP_PORT || 9347), width: 1360, height: 900 });
try {
  for (const forma of arg("formas", "vertical,horizontal").split(",")) {
    const q = new URLSearchParams({ video: "medir", forma, medio: arg("medio", "siempre") });
    for (const clave of PASAN) if (arg(clave) !== undefined) q.set(clave, arg(clave));
    const p = await chrome.open(`${servidor.base}/muestras/video.html?${q}`);
    if (!(await p.waitFor("window.muestraVideo", 30_000)).ok) throw new Error(`la muestra no cargó: ${p.exceptions.join(" ")} ${p.consoleErrors.join(" ")}`);
    // Un teléfono de gama media: el procesador, tantas veces más lento.
    if (arg("frenar")) await p.send("Emulation.setCPUThrottlingRate", { rate: Number(arg("frenar")) });
    const repetir = arg("repetir") === "1", minutos = Number(arg("tope", 9));
    console.log(`\n${forma}`);
    const m = await conTope(p.eval(`muestraVideo.armar({ huellas: ${repetir} })`), minutos * 60_000, "armar el video"), archivo = Buffer.from(await p.eval("muestraVideo.enTexto()"), "base64");
    const ruta = join(salida, `${nombre}-${forma}`);
    writeFileSync(`${ruta}.mp4`, archivo);
    writeFileSync(`${ruta}-hoja.png`, Buffer.from((await conTope(p.eval(`muestraVideo.hoja(${Number(arg("hoja", 12))}, ${forma === "vertical" ? 6 : 4}, ${forma === "vertical" ? 300 : 480})`), 60_000, "la hoja")).split(",")[1], "base64"));
    for (const s of arg("cuadros", "").split(",").filter(Boolean)) writeFileSync(`${ruta}-${s}.png`, Buffer.from((await conTope(p.eval(`muestraVideo.cuadro(${Number(s)})`), 60_000, "un cuadro")).split(",")[1], "base64"));

    if (arg("frenar")) await p.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    if (m.camino === "grabador") {
      // Lo grabado en vivo lo escribe el navegador, por tramos y a su manera: se mira lo que se ve y lo que se oye.
      comprobar("dura lo que tiene que durar", Math.abs(m.dura - m.segundos) < 0.4, `${m.dura.toFixed(2)} de ${m.segundos.toFixed(2)} s`);
      const oido = await conTope(p.eval(`muestraVideo.sonido(${m.golpe})`), 60_000, "escuchar"), qr = await conTope(p.eval(`muestraVideo.leerQr(${m.dura - 0.8})`), 60_000, "leer el QR");
      comprobar("tiene sonido", !!oido && oido.pico > 0.2, oido ? `pico ${oido.pico.toFixed(2)}, el golpe a ${((oido.golpe - m.golpe) * 1000).toFixed(0)} ms del suyo` : "no");
      comprobar("el QR del final se lee", typeof qr === "string", qr);
      comprobar("pesa menos de 8 MB", archivo.length < PESO, `${(archivo.length / 1e6).toFixed(2)} MB`);
      continue;
    }
    const conSonido = m.camino !== "mudo", leido = leerMp4(archivo), imagen = leido.pistas.find((x) => x.tipo === "vide"), sonido = leido.pistas.find((x) => x.tipo === "soun"), { ancho, alto } = FORMAS[forma];
    console.log(`  ${m.camino}, con el ${m.medio}, ${(m.tardo / 1000).toFixed(1)} s en armarse (${(m.abrir / 1000).toFixed(1)} en abrir), la página sin responder ${Math.round(m.trabada)} ms como mucho, al ${Math.round(m.donde * 100)} %`);
    comprobar("dura entre 14 y 16 segundos", leido.segundos >= 14 && leido.segundos <= 16, `${leido.segundos.toFixed(2)} s, y el navegador dice ${m.dura.toFixed(2)}`);
    comprobar("mide lo que tiene que medir", imagen?.ancho === ancho && imagen.alto === alto && m.ancho === ancho && m.alto === alto, `${m.ancho} por ${m.alto}`);
    comprobar("imagen H.264 y sonido AAC", imagen?.codec === "avc1" && (conSonido ? sonido?.codec === "mp4a" : !sonido), `${imagen?.codec} y ${sonido?.codec}`);
    if (conSonido) comprobar("imagen y sonido terminan juntos", !!sonido && Math.abs(imagen.segundos - sonido.segundos) < 0.002 && Math.abs(imagen.alcanza - sonido.alcanza) < 0.03, `${imagen?.alcanza.toFixed(3)} y ${sonido?.alcanza.toFixed(3)} s`);
    comprobar("el índice va adelante", leido.orden.join() === "ftyp,moov,mdat", leido.orden.join(", "));
    comprobar("pesa menos de 8 MB", archivo.length < PESO, `${(archivo.length / 1e6).toFixed(2)} MB`);
    const oido = conSonido && await conTope(p.eval(`muestraVideo.sonido(${m.golpe})`), 60_000, "escuchar");
    if (conSonido) comprobar("el golpe cae en su cuadro", !!oido && Math.abs(oido.golpe - m.golpe) < 1 / 30, oido ? `${((oido.golpe - m.golpe) * 1000).toFixed(0)} ms del cuadro ${Math.round(m.golpe * 30)}, con pico ${oido.pico.toFixed(2)} y ${(oido.antes * 100).toFixed(0)} % de volumen antes` : "sin sonido");
    if (conSonido) comprobar("suena como lo de las redes, sin saturar", !!oido && Math.abs(oido.lufs + 14) < 1.5 && oido.pico < 0.99, oido ? `${oido.lufs.toFixed(1)} LUFS` : "sin sonido");
    const qr = await conTope(p.eval(`muestraVideo.leerQr(${m.dura - 0.8})`), 60_000, "leer el QR");
    comprobar("el QR del final se lee", typeof qr === "string" && new URL(qr).pathname === new URL(m.enlace).pathname, qr);
    comprobar("no queda nada abierto", (await p.eval("muestraVideo.cuartos()")) === 0, "sin cuartos en la página");
    if (repetir) {
      const otra = await conTope(p.eval("muestraVideo.armar({ huellas: true })"), minutos * 60_000, "armarlo otra vez"), distintos = m.huellas.flatMap((h, i) => (h === otra.huellas[i] ? [] : [i]));
      // Una placa de video redondea algún punto distinto entre una vez y la otra: con ella se toleran unos pocos cuadros. Sin ella, ninguno.
      const tolera = process.env.TINKAZO_GPU === "1" ? m.huellas.length * 0.1 : 0;
      comprobar("el mismo sorteo da el mismo video", m.huellas.length === otra.huellas.length && distintos.length <= tolera, distintos.length ? `${distintos.length} de ${m.huellas.length} cuadros con algún punto distinto: ${distintos.slice(0, 12).join(", ")}` : `${m.huellas.length} cuadros iguales`);
    }
    if (p.exceptions.length || p.consoleErrors.length) comprobar("sin errores en la página", false, [...p.exceptions, ...p.consoleErrors].join(" | ").slice(0, 900));
  }
} finally {
  await chrome.close();
  await servidor.cerrar();
  if (arg("armado", "si") === "si") rmSync(armado, { recursive: true, force: true });
}
console.log(mal ? `\n${mal} cosas mal` : "\ntodo bien");
process.exit(mal ? 1 : 0);
