#!/usr/bin/env node
/**
 * La política de contenido en un navegador de verdad.
 *
 * Sirve el sitio armado con las cabeceras y las reescrituras de `vercel.json` (`scripts/lib/servidor-vercel.mjs`), lo
 * recorre con Chrome y junta cada bloqueo de la política: el evento `securitypolicyviolation` de cada marco, los avisos
 * del navegador y los pedidos que el navegador cortó por la política. Sale con 1 si hubo alguno que no se buscaba.
 *
 * Qué recorre:
 * - cada página de `dist/` (las de la raíz, las sueltas de `public/`, un enlace corto y una dirección que no existe), en
 *   compu, bajando hasta el final para que carguen las imágenes que esperan; la portada y la del celular, también en un
 *   celular;
 * - la demostración de cada juego del selector con el motor que elige el equipo (el 3D donde lo hay), otra vez con el 2D
 *   (`?motor=pixi`) y una con el motor anterior, hasta el ganador, con el QR del comprobante y Mostrar en grande;
 * - el QR de Mostrar la lista en grande y la lista que abre en el celular;
 * - la campaña de ejemplo en el celular y la página para armar campañas, con su vista previa en un marco;
 * - la verificación de un sorteo real (el enlace de la portada), hasta el veredicto;
 * - la escucha, tocando la primera candidata;
 * - el ingreso con Google hasta que se abre la ventana del proveedor (no se entra: no hay cuenta);
 * - el botón de Google como lo pone una campaña de personas (su guion, su marco y su hoja de estilos), en la página del
 *   celular;
 * - y lo que la política tiene que frenar: un guion en línea agregado a la página, uno de un origen cualquiera y el de
 *   Google en una página que no es de campañas. Esos bloqueos se esperan: si no aparecen, la política no frena.
 *
 * Anota también a qué orígenes de afuera habló cada recorrido, que es el inventario visto desde el navegador.
 *
 * Uso:
 *   pnpm build
 *   CDP_PORT=<puerto> node scripts/audit-politica.mjs [--dist dist] [--solo paginas,juegos,flujos,frenos] [--out carpeta]
 *
 * Con `--como-produccion` el sitio responde en https://tinkazo.app: un certificado propio (hace falta openssl) y el
 * nombre apuntado a esta compu solo en este Chrome. Así corren también las partes que se prenden solo en el dominio de
 * producción, como la música del servicio propio o el botón de Google con su cliente. Para que el ingreso con Google y
 * las campañas de personas se vean como en producción, el armado tiene que hacerse con sus mismas variables. Los conteos
 * del embudo no salen hacia el contador de verdad: este recorrido no es uso.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./lib/browser.mjs";
import { leerVercel } from "./lib/politica-de-guiones.mjs";
import { servirComoVercel } from "./lib/servidor-vercel.mjs";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const opcion = (nombre, porDefecto) => {
  const i = args.indexOf(nombre);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : porDefecto;
};
const dist = resolve(raiz, opcion("--dist", "dist"));
const solo = new Set(opcion("--solo", "paginas,juegos,flujos,frenos").split(","));
const salida = opcion("--out", "");
const comoProduccion = args.includes("--como-produccion");
const JUEGOS = ["race", "sapo", "trompo", "pinata", "wheel", "guajojo", "toborochi"];

if (!existsSync(join(dist, "index.html"))) {
  console.error(`No hay sitio armado en ${dist}: corré pnpm build antes.`);
  process.exit(2);
}
const vercel = leerVercel(join(raiz, "vercel.json"));

/** Lo que se inyecta en cada marco antes de sus guiones: avisa cada bloqueo de la política, con su directiva y su muestra. */
const ESCUCHA = `(() => {
  if (window.__politicaEscucha) return;
  window.__politicaEscucha = true;
  document.addEventListener("securitypolicyviolation", (e) => {
    const aviso = {
      directiva: e.effectiveDirective || e.violatedDirective,
      bloqueado: e.blockedURI,
      archivo: e.sourceFile,
      renglon: e.lineNumber,
      muestra: (e.sample || "").slice(0, 80),
      disposicion: e.disposition,
      marco: location.href.slice(0, 120),
    };
    try { window.__politicaAviso(JSON.stringify(aviso)); } catch (_) { (window.__politicaAvisos ||= []).push(aviso); }
  }, true);
})();`;

/** Un certificado propio para tinkazo.app, en una carpeta temporal. */
function certificadoPropio() {
  const dir = mkdtempSync(join(tmpdir(), "tinkazo-politica-"));
  const r = spawnSync(
    "openssl",
    ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", join(dir, "llave.pem"), "-out", join(dir, "cert.pem"), "-days", "2", "-subj", "/CN=tinkazo.app", "-addext", "subjectAltName=DNS:tinkazo.app,DNS:www.tinkazo.app"],
    { stdio: "pipe" },
  );
  if (r.status !== 0) throw new Error(`openssl no pudo armar el certificado: ${String(r.stderr).slice(0, 200)}`);
  return { dir, tls: { key: readFileSync(join(dir, "llave.pem")), cert: readFileSync(join(dir, "cert.pem")) } };
}

const resultados = [];

/** Abre una pestaña con la escucha puesta, la lleva a `url`, corre `pasos` y devuelve lo que juntó. */
async function recorrer(browser, nombre, url, { celular = false, pasos = null, espera = 2500, esperados = [] } = {}) {
  const page = await browser.open("about:blank");
  const avisos = [];
  const cortados = [];
  const origenes = new Set();
  const notas = [];
  page.ws.addEventListener("message", (ev) => {
    const m = JSON.parse(String(ev.data));
    if (m.method === "Runtime.bindingCalled" && m.params.name === "__politicaAviso") {
      try {
        avisos.push({ fuente: "página", ...JSON.parse(m.params.payload) });
      } catch {
        /* un aviso que no se lee */
      }
    } else if (m.method === "Audits.issueAdded" && m.params.issue?.code === "ContentSecurityPolicyIssue") {
      const d = m.params.issue.details?.contentSecurityPolicyIssueDetails ?? {};
      const tipo = { kInlineViolation: "inline", kEvalViolation: "eval", kWasmEvalViolation: "wasm-eval" }[d.contentSecurityPolicyViolationType];
      avisos.push({ fuente: "navegador", directiva: d.violatedDirective, bloqueado: d.blockedURL ?? tipo ?? d.contentSecurityPolicyViolationType, archivo: d.sourceCodeLocation?.url, renglon: d.sourceCodeLocation?.lineNumber, disposicion: d.isReportOnly ? "report" : "enforce" });
    } else if (m.method === "Log.entryAdded" && /Content Security Policy/i.test(m.params.entry?.text ?? "")) {
      const texto = m.params.entry.text;
      const bloqueado = /WebAssembly/i.test(texto)
        ? "wasm-eval"
        : /evaluate a string as JavaScript/i.test(texto)
          ? "eval"
          : (/Refused to [a-z ]*?'([^']+)'/i.exec(texto)?.[1] ?? (/inline/i.test(texto) ? "inline" : texto.slice(0, 80)));
      avisos.push({ fuente: "consola", directiva: /directive:? "([^\s"]+)/i.exec(texto)?.[1] ?? "?", bloqueado, archivo: m.params.entry.url, renglon: m.params.entry.lineNumber });
    } else if (m.method === "Network.requestWillBeSent") {
      try {
        const u = new URL(m.params.request.url);
        if (/^(https?|wss?):$/.test(u.protocol)) origenes.add(u.origin);
      } catch {
        /* data:, blob: */
      }
    } else if (m.method === "Network.webSocketCreated") {
      try {
        origenes.add(new URL(m.params.url).origin);
      } catch {
        /* sin dirección */
      }
    } else if (m.method === "Network.loadingFailed" && m.params.blockedReason === "csp") {
      cortados.push(m.params.requestId);
    }
  });
  await page.send("Runtime.addBinding", { name: "__politicaAviso" });
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: ESCUCHA });
  await page.send("Audits.enable");
  await page.send("Log.enable");
  await page.send("Network.enable");
  // En el dominio de producción, los conteos del embudo no salen: la política se mira igual (antes de pedir), pero el
  // contador de verdad no suma visitas de este recorrido.
  if (comoProduccion) await page.send("Network.setBlockedURLs", { urls: ["*c.tinkazo.app/v1/contar*"] });
  if (celular) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
  }
  const t0 = Date.now();
  await page.send("Page.navigate", { url });
  await page.waitFor("document.readyState === 'complete'", 30_000);
  if (pasos) {
    try {
      await pasos(page, notas);
    } catch (e) {
      notas.push(`un paso falló: ${String(e?.message ?? e).slice(0, 160)}`);
    }
  }
  await sleep(espera);
  try {
    const sueltos = await page.eval("JSON.stringify(window.__politicaAvisos || [])");
    for (const a of JSON.parse(sueltos)) avisos.push({ fuente: "página", ...a });
  } catch {
    /* la página ya no está */
  }
  try {
    await page.send("Page.close", {}, 5000);
  } catch {
    /* ya cerrada */
  }
  // El mismo bloqueo llega por la página, por el navegador y por la consola: se cuenta una vez, por lo que se frenó.
  const vistos = new Set();
  const unicos = avisos.filter((a) => {
    const k = String(a.bloqueado);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
  const esperado = (a) => esperados.some((re) => re.test(`${a.directiva} ${a.bloqueado}`));
  const r = {
    nombre,
    url,
    segundos: Math.round((Date.now() - t0) / 1000),
    bloqueos: unicos.filter((a) => !esperado(a)),
    esperadosVistos: unicos.filter(esperado),
    esperadosQueFaltan: esperados.filter((re) => !unicos.some((a) => re.test(`${a.directiva} ${a.bloqueado}`))).map(String),
    pedidosCortados: cortados.length,
    origenes: [...origenes].sort(),
    excepciones: page.exceptions.slice(0, 3),
    notas,
  };
  resultados.push(r);
  const marca = r.bloqueos.length || r.esperadosQueFaltan.length ? "x" : "ok";
  console.log(`[${marca}] ${nombre} (${r.segundos} s)${r.bloqueos.length ? `: ${r.bloqueos.length} bloqueos` : ""}${notas.length ? `: ${notas.join(", ")}` : ""}`);
  for (const b of r.bloqueos) console.log(`     ${b.directiva} ${String(b.bloqueado).slice(0, 100)} ${b.archivo ? `(${String(b.archivo).slice(-60)}:${b.renglon})` : ""}`);
  for (const f of r.esperadosQueFaltan) console.log(`     no se frenó lo que tenía que frenarse: ${f}`);
  return r;
}

/** Un clic de verdad (con el mouse, como una persona): así una ventana que abre el sitio no la frena el navegador. */
async function clicReal(page, selector) {
  const caja = await page.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    const r = el.getBoundingClientRect();
    return r.width && r.height ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
  })()`);
  if (!caja) return false;
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: caja.x, y: caja.y, button: "left", clickCount: 1 });
  return true;
}

/** Baja hasta el final de a pantallas, para que carguen las imágenes y los videos que esperan a verse. */
async function bajarHastaElFinal(page) {
  await page.eval(`(async () => {
    const paso = Math.max(400, innerHeight * 0.8);
    for (let y = 0; y < document.documentElement.scrollHeight; y += paso) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
    scrollTo(0, 0);
    return true;
  })()`);
}

/** Espera al ganador de una demostración y anota con qué motor se dibujó. */
async function hastaElGanador(page, notas) {
  const motores = new Set();
  const t0 = Date.now();
  while (Date.now() - t0 < 180_000) {
    const e = JSON.parse(
      await page.eval(`JSON.stringify({ g: document.querySelectorAll('.winner-name').length, p: !!document.querySelector('#pixi-canvas[data-calidad]'), t: !!document.getElementById('tres-canvas') })`).catch(() => "{}"),
    );
    if (e.p) motores.add("PixiJS");
    if (e.t) motores.add("3D");
    if (e.g > 0) {
      notas.push(`ganador en ${Math.round((Date.now() - t0) / 1000)} s con ${[...motores].join(" y ") || "el motor anterior"}`);
      return true;
    }
    await sleep(400);
  }
  notas.push("no llegó al ganador");
  return false;
}

async function principal() {
  const cert = comoProduccion ? certificadoPropio() : null;
  const servidor = await servirComoVercel({ dist, vercel, tls: cert?.tls ?? null });
  const base = comoProduccion ? "https://tinkazo.app" : servidor.base.replace("127.0.0.1", "localhost");
  // Los juegos dibujan con WebGL: sin la placa, Chrome sin pantalla no tiene WebGL y todo caería al motor anterior.
  process.env.TINKAZO_GPU = process.env.TINKAZO_GPU ?? "1";
  const extra = comoProduccion ? [`--host-resolver-rules=MAP tinkazo.app 127.0.0.1:${servidor.puerto}`, "--ignore-certificate-errors"] : [];
  const browser = await launch({ width: 1280, height: 800, extra });
  console.log(`Sitio: ${base} (servido desde ${dist}, Chrome ${browser.pid})\n`);
  try {
    if (solo.has("paginas")) {
      const paginas = readdirSync(dist).filter((f) => f.endsWith(".html"));
      for (const f of paginas) {
        const ruta = f === "index.html" ? "/" : `/${f}`;
        const consulta = f === "escucha.html" ? "?escucha=1" : "";
        await recorrer(browser, `página ${ruta}`, `${base}${ruta}${consulta}`, { pasos: bajarHastaElFinal });
      }
      await recorrer(browser, "enlace corto /c/abc123", `${base}/c/abc123`);
      await recorrer(browser, "una dirección que no existe", `${base}/no-existe`);
      await recorrer(browser, "portada en celular", `${base}/`, { celular: true, pasos: bajarHastaElFinal });
      await recorrer(browser, "página del celular en celular", `${base}/participar.html?demo=campana`, { celular: true, espera: 5000 });
    }

    if (solo.has("juegos")) {
      for (const juego of JUEGOS) await recorrer(browser, `demostración ${juego}`, `${base}/?demo=${juego}&lead=3`, { pasos: hastaElGanador });
      for (const juego of JUEGOS.filter((j) => j !== "wheel")) await recorrer(browser, `demostración ${juego} en 2D`, `${base}/?demo=${juego}&lead=3&motor=pixi`, { pasos: hastaElGanador });
      await recorrer(browser, "demostración race con el motor anterior", `${base}/?demo=race&lead=3&motor=clasico`, { pasos: hastaElGanador });
      await recorrer(browser, "el QR del resultado y Mostrar en grande", `${base}/?demo=wheel&lead=3`, {
        pasos: async (page, notas) => {
          if (!(await hastaElGanador(page, notas))) return;
          await sleep(1500);
          const qr = await page.waitFor("(document.getElementById('qr-img')?.getAttribute('src') || '').length > 0", 15_000);
          notas.push(qr.ok ? "QR del comprobante pintado" : "sin el QR del comprobante");
          notas.push((await clicReal(page, "#btn-grande")) ? "tocó Mostrar en grande" : "sin el botón Mostrar en grande");
          await sleep(3000);
        },
      });
    }

    if (solo.has("juegos") || solo.has("flujos")) {
      // El QR de la lista antes de sellar: lleva la lista al celular de cada uno, en el fragmento del enlace.
      let enlaceDeLaLista = "";
      await recorrer(browser, "el QR de Mostrar la lista en grande", `${base}/`, {
        pasos: async (page, notas) => {
          await page.waitFor("document.getElementById('btn-sample')", 20_000);
          await page.eval("document.getElementById('btn-sample').click(), true");
          await sleep(1500);
          await page.eval("document.getElementById('btn-sala')?.click(), true");
          const r = await page.waitFor("document.querySelector('.sala-qr img')?.getAttribute('src') && document.querySelector('[data-url]')", 20_000);
          enlaceDeLaLista = r.ok ? await page.eval("document.querySelector('[data-url]').dataset.url") : "";
          notas.push(r.ok ? "QR de la lista pintado" : "sin el QR de la lista");
        },
      });
      if (enlaceDeLaLista) await recorrer(browser, "la lista en el celular (lo que abre el QR)", enlaceDeLaLista, { celular: true, espera: 4000 });
    }

    if (solo.has("flujos")) {
      const portada = readFileSync(join(dist, "index.html"), "utf8");
      const comprobante = /href="(\/verificar\.html#[^"]+)"/.exec(portada)?.[1];
      if (comprobante) {
        await recorrer(browser, "verificación de un sorteo real", `${base}${comprobante.replace(/&amp;/g, "&")}`, {
          espera: 1000,
          pasos: async (page, notas) => {
            const r = await page.waitFor("document.querySelector('.verdict, .veredicto, [data-veredicto], #verdict, .v-verdict') && !/cargando|loading|comprobando|checking/i.test(document.body.innerText.slice(0, 400))", 90_000);
            notas.push(r.ok ? `veredicto en ${Math.round(r.elapsed / 1000)} s` : "sin veredicto a la vista en 90 s");
            await sleep(4000);
          },
        });
      }
      await recorrer(browser, "campaña de ejemplo en el celular", `${base}/participar.html?demo=campana`, {
        celular: true,
        pasos: async (page, notas) => {
          await sleep(3000);
          const botones = await page.eval(`[...document.querySelectorAll('main button, #cmp button, button')].filter((b) => b.offsetParent).length`);
          notas.push(`${botones} botones a la vista`);
          if (await clicReal(page, "main button:not([disabled]), button:not([disabled])")) await sleep(3000);
        },
      });
      await recorrer(browser, "armar una campaña, con la vista previa en un marco", `${base}/crear-campana.html?demo=1`, {
        espera: 6000,
        pasos: async (page, notas) => {
          const r = await page.waitFor("document.querySelector('iframe')", 20_000);
          notas.push(r.ok ? "vista previa en un marco" : "sin la vista previa");
        },
      });
      await recorrer(browser, "escucha, tocando la primera candidata", `${base}/escucha.html?escucha=1`, {
        pasos: async (page, notas) => {
          await sleep(1500);
          notas.push((await clicReal(page, "main button, button")) ? "tocó la primera" : "sin botones");
          await sleep(4000);
        },
      });
      await recorrer(browser, "ingreso con Google hasta la ventana del proveedor", `${base}/`, {
        espera: 4000,
        pasos: async (page, notas) => {
          const lista = async () => (await (await fetch(`http://127.0.0.1:${process.env.CDP_PORT || 9222}/json/list`)).json()).filter((t) => t.type === "page");
          const antes = new Set((await lista()).map((t) => t.id));
          await page.waitFor("document.querySelector('#wallet-box .cuenta-chip')", 20_000);
          if (!(await clicReal(page, "#wallet-box .cuenta-chip"))) {
            notas.push("sin el botón Entrar");
            return;
          }
          const hayGoogle = await page.waitFor("document.querySelector('.login-google')", 15_000);
          if (!hayGoogle.ok) {
            notas.push("la ventana de ingreso no ofrece Google (¿el armado sin la llave del proveedor?)");
            return;
          }
          await clicReal(page, ".login-google");
          await sleep(8000);
          const nuevas = (await lista()).filter((t) => !antes.has(t.id));
          notas.push(nuevas.length ? `se abrió ${nuevas.map((t) => new URL(t.url).host || t.url).join(", ")}` : "no se abrió ninguna ventana");
          for (const t of nuevas) await fetch(`http://127.0.0.1:${process.env.CDP_PORT || 9222}/json/close/${t.id}`).catch(() => null);
        },
      });
      const cliente = (() => {
        for (const f of readdirSync(join(dist, "assets")).filter((n) => n.endsWith(".js"))) {
          const m = /[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com/.exec(readFileSync(join(dist, "assets", f), "utf8"));
          if (m) return m[0];
        }
        return null;
      })();
      await recorrer(browser, "el botón de Google de una campaña de personas", `${base}/participar.html?demo=campana`, {
        celular: true,
        espera: 6000,
        pasos: async (page, notas) => {
          const r = await page.eval(`new Promise((listo) => {
            const s = document.createElement("script");
            s.src = "https://accounts.google.com/gsi/client";
            s.async = true;
            s.onload = () => {
              try {
                const caja = document.createElement("div");
                document.body.prepend(caja);
                google.accounts.id.initialize({ client_id: ${JSON.stringify(cliente ?? "000000000000-ejemplo.apps.googleusercontent.com")}, callback: () => {} });
                google.accounts.id.renderButton(caja, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", width: 300 });
                setTimeout(() => listo("botón: " + (caja.querySelector("iframe") ? "con su marco" : "sin marco")), 4000);
              } catch (e) { listo("falló: " + e.message); }
            };
            s.onerror = () => listo("el guion de Google no bajó");
            document.head.append(s);
          })`);
          notas.push(String(r));
        },
      });
    }

    if (solo.has("frenos")) {
      const inyectar = async (page, notas) => {
        await page.eval(`(() => {
          const s = document.createElement("script");
          s.textContent = "window.__corrio = true";
          document.head.append(s);
          const t = document.createElement("script");
          t.src = "https://ejemplo-de-afuera.example.org/a.js";
          document.head.append(t);
          return true;
        })()`);
        await sleep(1500);
        notas.push((await page.eval("window.__corrio === true")) ? "el guion en línea CORRIÓ" : "el guion en línea no corrió");
      };
      await recorrer(browser, "frena un guion en línea y uno de afuera (portada)", `${base}/`, {
        pasos: inyectar,
        esperados: [/script-src(-elem)? inline/, /script-src(-elem)? https:\/\/ejemplo-de-afuera\.example\.org/],
      });
      await recorrer(browser, "frena un guion en línea y uno de afuera (página del celular)", `${base}/participar.html?demo=campana`, {
        pasos: inyectar,
        esperados: [/script-src(-elem)? inline/, /script-src(-elem)? https:\/\/ejemplo-de-afuera\.example\.org/],
      });
      await recorrer(browser, "frena el guion de Google fuera de las campañas", `${base}/juegos.html`, {
        pasos: async (page) => {
          await page.eval(`(() => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; document.head.append(s); return true; })()`);
          await sleep(2000);
        },
        esperados: [/script-src(-elem)? https:\/\/accounts\.google\.com\/gsi\/client/],
      });
    }
  } finally {
    await browser.close();
    // Por las dudas, el árbol entero de este Chrome por su número: nunca por su nombre.
    if (process.platform === "win32" && browser.pid) {
      try {
        execFileSync("taskkill", ["/PID", String(browser.pid), "/T", "/F"], { stdio: "ignore" });
      } catch {
        /* ya cerrado */
      }
    }
    await servidor.cerrar();
    if (cert) rmSync(cert.dir, { recursive: true, force: true });
  }

  const conBloqueos = resultados.filter((r) => r.bloqueos.length);
  const sinFreno = resultados.filter((r) => r.esperadosQueFaltan.length);
  const afuera = new Map();
  for (const r of resultados) for (const o of r.origenes) if (!o.startsWith(base) && !o.includes("127.0.0.1") && !o.includes("localhost")) afuera.set(o, (afuera.get(o) ?? 0) + 1);
  console.log(`\nRecorridos: ${resultados.length}. Con bloqueos de la política: ${conBloqueos.length}. Frenos que no frenaron: ${sinFreno.length}.`);
  console.log("Orígenes de afuera a los que habló el sitio (recorridos que los usaron):");
  for (const [o, n] of [...afuera].sort()) console.log(`  ${o} (${n})`);
  if (salida) {
    mkdirSync(resolve(salida), { recursive: true });
    writeFileSync(join(resolve(salida), "audit-politica.json"), `${JSON.stringify({ base, dist, resultados }, null, 2)}\n`);
  }
  process.exitCode = conBloqueos.length || sinFreno.length ? 1 : 0;
}

principal().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
