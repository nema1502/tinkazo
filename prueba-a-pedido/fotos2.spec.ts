import { createServer, type Server } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import { expect, it, vi } from "vitest";
import { launch, sleep } from "../scripts/lib/browser.mjs";
import { listHash } from "../src/protocol/canonical";
import { roundAt } from "../src/protocol/quicknet";
import { listaDeLaSala } from "../workers/sala/src/campana";
import { comprobanteDePrueba } from "../src/sala/comprobante-de-prueba";
import { firmarParaLaPrueba, montarMundo } from "../src/sala/mundo-sala";

vi.mock("cloudflare:workers", async () => await import("../src/sala/cloudflare-falso"));
const red = vi.hoisted(() => ({ valor: null as unknown }));
vi.mock("../workers/sala/src/cadena", () => ({ leerSorteoEnLaRed: async () => red.valor }));
vi.mock("../workers/sala/src/identidad-google", () => ({
  verificarIdentidadDeGoogle: async (token: string) => {
    const u = (JSON.parse(Buffer.from(token.split(".")[1] as string, "base64url").toString()) as { sub: string }).sub;
    return { ok: true, usuario: `google:${u}`, correo: `${u}@example.org`, nombre: "", foto: "", azp: "igual" };
  },
}));

const DOLARES = true;
const MODO = process.env.MODO ?? "ahora", DIST = process.env.DIST ?? "dist";
const TIPOS: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".glb": "model/gltf-binary", ".webmanifest": "application/manifest+json" };
const dicho: string[] = [];
const dice = (que: string, x: unknown): void => { const l = `RES ${MODO} | ${que} | ${typeof x === "string" ? x : JSON.stringify(x)}`; dicho.push(l); console.log(l); };
const escuchar = (s: Server): Promise<number> => new Promise((r) => void s.listen(0, "127.0.0.1", () => r((s.address() as { port: number }).port)));
const estatico = (): Server => createServer((q, r) => {
  let p = decodeURIComponent(new URL(q.url ?? "/", "http://x").pathname);
  if (p === "/") p = "/index.html";
  const f = join(DIST, p);
  if (!f.startsWith(join(DIST)) || !existsSync(f) || !statSync(f).isFile()) { r.writeHead(404); return void r.end(); }
  r.writeHead(200, { "content-type": TIPOS[extname(f)] ?? "application/octet-stream" });
  r.end(readFileSync(f));
});
const token = (sub: string, name: string): string => { const b = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString("base64url"); return `${b({ alg: "RS256", typ: "JWT" })}.${b({ sub, name })}.${b("firma")}`; };

it("el recorrido", async () => {
  const mundo = await montarMundo({ DIFERIDA: "1", GOOGLE_CLIENT_ID: "cliente.apps.example.org", VIDA_PRUEBA_MS: "86400000", ...(DOLARES ? { CUENTA_DEL_PREMIO: "1", CODIGO_ABRE: "1", PERFILES: "1", PREMIO_DE_LA_PERSONA: "1" } : {}) });
  vi.unstubAllGlobals();
  const ahora = Date.now(), HORA = 3_600_000;
  const campana = {
    v: 1, evento: "feria-del-libro", red: "testnet", estado: "abierta", empresa: { nombre: "Alcancía Andina", logo: null, color: "verde" },
    lugar: { es: "Feria del Libro", en: "Book Fair" }, zona: "America/La_Paz", ...(DOLARES ? { premios: ["50000000"] } : { premios: ["0"], premio_en_mano: { es: "Auriculares", en: "Headphones" } }), identidad: "persona",
    abre_ms: ahora - HORA, cierra_ms: ahora + 3 * HORA, sorteo_ms: ahora + 3 * HORA + 600_000, recibir_hasta_ms: ahora + 24 * HORA, entrada: "google", pasos: [],
    bases: { es: "Un premio. Se sortea con Tinkazo.", en: "One prize. Drawn with Tinkazo." }, anotadas: 0, contrato: null, promo: null, comprobante: null,
  };
  const creada = await mundo.pedir("/v1/campana", { cuerpo: { ...firmarParaLaPrueba(mundo.llavePrivada, campana), ...(DOLARES ? { codigo: true } : {}) } });
  if (creada.status !== 201) throw new Error(`crear: ${creada.status} ${await creada.text()}`);
  const sala = (await creada.json()) as { id: string; token: string };
  const auth = { Authorization: `Bearer ${sala.token}` };
  const api = (resto: string, cuerpo?: unknown, metodo?: string): Promise<Response> => mundo.pedir(`/v1/sala/${sala.id}/campana${resto}`, { ...(metodo ? { metodo } : {}), ...(cuerpo === undefined ? {} : { cuerpo }), cabeceras: auth });
  expect((await api("/fase", { fase: "abierta" }, "PUT")).status).toBe(204);
  const { p } = (await (await api("/pase")).json()) as { p: string };

  const puente = createServer(async (q, r) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
    if (q.method === "OPTIONS") { r.writeHead(204, cors); return void r.end(); }
    let s = ""; for await (const c of q) s += c;
    const cab: Record<string, string> = {};
    if (q.headers.authorization) cab.Authorization = q.headers.authorization;
    cab["CF-Connecting-IP"] = "190.129.10.20";
    const x = await mundo.pedir(q.url ?? "/", { metodo: q.method ?? "GET", ...(s ? { cuerpo: JSON.parse(s) as unknown } : {}), cabeceras: cab }).catch((e: unknown) => new Response(String(e), { status: 500 }));
    r.writeHead(x.status, { "content-type": x.headers.get("content-type") ?? "application/json", ...cors });
    r.end(x.status === 204 ? undefined : Buffer.from(await x.arrayBuffer()));
  });
  const S = await escuchar(puente);
  const sitios = [estatico(), estatico(), estatico(), estatico()];
  const [P1, P2, P3, P4] = (await Promise.all(sitios.map(escuchar))) as [number, number, number, number];
  const clave = "abcdefghijklmnopqrstuv", salaUrl = `http://127.0.0.1:${S}`;
  const enlace = (puerto: number, lang = "es"): string => `http://127.0.0.1:${puerto}/participar.html?c=feria-del-libro&s=${sala.id}&p=${p}&red=prueba&lang=${lang}&theme=dark&sala=${encodeURIComponent(salaUrl)}#${clave}`;
  const navegador = await launch({ port: 9771, width: 1280, height: 900, extra: ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost"] });
  const GOOGLE = `(() => { window.google = { accounts: { id: { initialize(c) { window.__entra = c.callback; }, renderButton(el) { const b = document.createElement('div'); b.className = 'google-de-prueba'; b.style.cssText = 'background:#fff;color:#222;border-radius:24px;padding:12px 20px;font:600 16px sans-serif;text-align:center'; b.textContent = 'Continuar con Google'; el.append(b); } } } }; })()`;
  type Pagina = Awaited<ReturnType<typeof navegador.open>>;
  const celular = async (puerto: number): Promise<Pagina> => {
    const c = await navegador.open("about:blank");
    await c.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await c.send("Page.addScriptToEvaluateOnNewDocument", { source: GOOGLE });
    await c.send("Page.navigate", { url: enlace(puerto) });
    return c;
  };
  const LEE = `[...document.querySelectorAll('.cmp section')].filter((s) => s.offsetParent !== null).map((s) => s.innerText).join(' ').replace(/\\s+/g, ' ').trim()`;
  const TITULO = `[...document.querySelectorAll('.cmp section h1')].filter((s) => s.offsetParent !== null).map((s) => s.innerText).join(' | ')`;
  const OFRECE = `[...document.querySelectorAll('.google-de-prueba')].some((b) => b.offsetParent !== null)`;
  const hasta = async (c: Pagina, expr: string, ms = 30_000): Promise<boolean> => { const t = Date.now(); while (Date.now() - t < ms) { if (await c.eval(expr).catch(() => false)) return true; await sleep(200); } return false; };
  /** La pantalla que se ve al abrir el enlace en los dos tamaños y los dos idiomas, y si el botón principal entra sin deslizar. */
  const fotos = async (c: Pagina, puerto: number, nombre: string, antesDeLaFoto = ""): Promise<void> => {
    for (const lang of ["es", "en"]) for (const [w, h] of [[320, 568], [390, 844]] as const) {
      await c.send("Page.bringToFront");
      await c.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await c.send("Page.navigate", { url: "about:blank" });
      await c.send("Page.navigate", { url: enlace(puerto, lang) });
      await hasta(c, `(${LEE}).length > 20 && !/Un momento|One moment/.test(${LEE})`);
      await sleep(1800);
      if (antesDeLaFoto) { await c.eval(antesDeLaFoto); await sleep(700); }
      const mide = await c.eval(`({ botones: [...document.querySelectorAll('.cmp .primary, .google-de-prueba, #cmp-volver button')].filter((b) => b.offsetParent !== null).map((b) => b.innerText.trim() + ' ' + Math.round(b.getBoundingClientRect().top) + '-' + Math.round(b.getBoundingClientRect().bottom)), alto: innerHeight, ancho: document.documentElement.scrollWidth, pagina: document.documentElement.scrollHeight })`);
      if (lang === "es" || w === 390) dice(`${nombre} ${w} ${lang}`, { lee: (await c.eval(LEE)).slice(0, 330), mide });
      const { data } = (await c.send("Page.captureScreenshot", { format: "png" })) as { data: string };
      writeFileSync(`.tmp-agente/f2/${MODO}-${nombre}-${w}-${lang}.png`, Buffer.from(data, "base64"));
    }
    await c.send("Page.navigate", { url: "about:blank" });
    await c.send("Page.navigate", { url: enlace(puerto) });
    await hasta(c, `(${LEE}).length > 20`);
    await sleep(1500);
  };
  /** Vuelve a mirar la pestaña, como quien desbloquea el celular: la página pregunta en ese momento. */
  const mirar = async (c: Pagina): Promise<void> => { await c.send("Page.bringToFront"); await c.eval(`document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus'))`); await sleep(1500); };
  const anotar = async (c: Pagina, sub: string, nombre: string): Promise<void> => {
    await c.send("Page.bringToFront");
    expect(await hasta(c, OFRECE), `ofrece entrar: ${await c.eval(TITULO)}`).toBe(true);
    await c.eval(`window.__entra({ credential: ${JSON.stringify(token(sub, nombre))} })`);
    expect(await hasta(c, `!!document.querySelector('#cmp-hola:not([hidden]) .cmp-accion .primary')`)).toBe(true);
    await c.eval(`document.querySelector('#cmp-hola .cmp-accion .primary').click()`);
    expect(await hasta(c, `!!document.querySelector('#cmp-adentro:not([hidden]) h1')`)).toBe(true);
    await sleep(2500);
  };
  const estado = async (c: Pagina): Promise<{ titulo: string; ofrece: boolean }> => ({ titulo: await c.eval(TITULO), ofrece: await c.eval(OFRECE) });
  const enLista = async (): Promise<number> => Number(((await (await api("/estado")).json()) as { total: number }).total);
  try {
    expect((await mundo.pedir(`/v1/sala/${sala.id}/campana/alta`, { cuerpo: { google: token("beto", "Beto"), d: "A".repeat(60), llave: "b".repeat(22), p } })).status).toBe(201);
    const ultima = (): { n: number; cuenta: string } => mundo.ejecutar(`sala:${sala.id}`, "SELECT n, cuenta FROM equipos ORDER BY n DESC LIMIT 1")[0] as { n: number; cuenta: string };
    const ESTA = /Ya est(?:ás adentro|abas en la lista)/;
    const lee = (c: Pagina): Promise<string> => c.eval(LEE) as Promise<string>;
    const uno = await celular(P1);
    await anotar(uno, "ana", "Ana Flores");
    const dos = await celular(P2);
    await anotar(dos, "ana", "Ana Flores");
    await mirar(uno);
    const ana = ultima();
    expect((await api("/quitar", { n: ana.n, motivo: "evento" })).status).toBe(204);
    expect((await api("/volver", { cuenta: ana.cuenta })).status).toBe(204);
    // Los dos quedaron abiertos todo el rato, y ninguno llegó a ver que salió.
    for (let i = 0; i < 3; i++) { await mirar(uno); await mirar(dos); }
    dice("la dejaron volver, abiertos todo el rato", [(await lee(uno)).slice(0, 200), (await lee(dos)).slice(0, 200)]);
    if (MODO !== "antes") for (const c of [uno, dos]) { expect(await lee(c)).not.toMatch(ESTA); expect(await c.eval(OFRECE)).toBe(true); }
    await fotos(uno, P1, "a-vuelve-dejado");
    await fotos(dos, P2, "a-vuelve-suyo");
    if (MODO === "antes") { await dos.eval("localStorage.clear()"); await dos.send("Page.navigate", { url: "about:blank" }); await dos.send("Page.navigate", { url: enlace(P2) }); }
    await anotar(dos, "ana", "Ana Flores");
    const linea = ultima().cuenta;
    expect(await enLista()).toBe(2);
    const cora = await celular(P4);
    await anotar(cora, "cora", "Cora Paz");
    const suya = ultima();
    expect((await api("/quitar", { n: suya.n, motivo: "evento" })).status).toBe(204);
    await mirar(uno);
    expect((await api("/volver", { cuenta: suya.cuenta })).status).toBe(204);
    expect((await api("/fase", { fase: "cerrada" }, "PUT")).status).toBe(204);
    for (let i = 0; i < 3; i++) await mirar(cora);
    dice("volvió y la lista cerró, abierto todo el rato", (await lee(cora)).slice(0, 200));
    if (MODO !== "antes") expect(await lee(cora)).not.toMatch(ESTA);
    await fotos(cora, P4, "b-tarde");
    if (MODO !== "antes") expect(await lee(cora)).not.toMatch(ESTA);
    await fotos(uno, P1, "c-cerrada-dejado");
    const tres = await celular(P3);
    expect(await hasta(tres, OFRECE, 25_000)).toBe(true);
    await sleep(500);
    await tres.eval(`window.__entra({ credential: ${JSON.stringify(token("ana", "Ana Flores"))} })`);
    expect(await hasta(tres, `/Ya est/.test(${LEE})`)).toBe(true);
    await fotos(tres, P3, "c-cerrada-otro");
    const lista = listaDeLaSala(((q: string, ...x: never[]) => mundo.ejecutar(`sala:${sala.id}`, q, ...x)) as never);
    const ronda = roundAt(Math.floor(Date.now() / 1000) + 20);
    const sello = { listHash: Buffer.from(listHash(lista)).toString("hex"), count: lista.length, numWinners: 1, sorteado: false, organizador: null, ronda };
    red.valor = { sello, ganadores: null };
    expect((await api("/fase", { fase: "sellada", sorteo: "123456789" }, "PUT")).status).toBe(204);
    for (const c of [uno, dos, tres, cora]) { await mirar(c); expect(await lee(c)).not.toMatch(/Ganaste|anotó acá ganó/); }
    dice("sellada, el que dejó", (await lee(uno)).slice(0, 200));
    await sleep(22_000);
    red.valor = { sello: { ...sello, sorteado: true }, ganadores: [lista.indexOf(linea)] };
    expect((await api("/resultado", { sorteo: "123456789", comprobante: comprobanteDePrueba("123456789") }, "PUT")).status).toBe(204);
    for (const c of [uno, dos, tres, cora]) { await mirar(c); await hasta(c, `/Ganaste|ya se hizo|ganó|Saliste/.test(${LEE})`, 20_000); }
    dice("apenas se sabe", [(await lee(uno)).slice(0, 220), (await lee(dos)).slice(0, 220), (await lee(tres)).slice(0, 220), (await lee(cora)).slice(0, 220)]);
    await sleep(34_000);
    await fotos(uno, P1, "d-gano-dejado");
    await fotos(dos, P2, "d-gano-suyo");
    await fotos(tres, P3, "d-gano-otro");
    if (MODO === "ahora") {
      const TOCAR = (t: string): string => `[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === ${JSON.stringify(t)})?.click()`;
      await fotos(tres, P3, "e-verlo-aca", `${TOCAR("Verlo acá")}; ${TOCAR("See it here")}`);
      const codigo = async (c: Pagina): Promise<string | null> => (await c.eval(`document.querySelector('.cmp-codigo')?.textContent ?? null`)) as string | null;
      await tres.eval(TOCAR("Verlo acá")); await sleep(500);
      dice("el código en el suyo y en el otro", [await codigo(dos), await codigo(tres), await codigo(uno)]);
      expect(await codigo(tres)).toBe(await codigo(dos));
      expect(await codigo(uno)).toBeNull();
      // No soy yo en el que dejó: pregunta, y la sala lo olvida.
      await uno.send("Page.bringToFront");
      await uno.eval(TOCAR("No soy yo, sacar de este celular")); await sleep(300);
      await uno.eval(TOCAR("Sí, sacar")); await sleep(3500);
      dice("el que dejó, después de No soy yo", (await lee(uno)).slice(0, 220));
      expect(await lee(uno)).not.toMatch(/ganó/);
      expect(mundo.ejecutar(`sala:${sala.id}`, "SELECT COUNT(*) AS c FROM campana_celulares WHERE linea = ?", linea)).toEqual([{ c: 0 }]);
      await mirar(dos);
      expect(await lee(dos)).toContain("Ganaste");
    }
  } finally {
    writeFileSync(`.tmp-agente/f2/${MODO}.txt`, dicho.join("\n") + "\n");
    await navegador.close();
    puente.close(); puente.closeAllConnections();
    for (const x of sitios) { x.close(); x.closeAllConnections(); }
  }
});
