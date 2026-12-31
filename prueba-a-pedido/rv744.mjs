// Revisión del recorrido entero de #744. COMBO=aparato,tema,idioma
import { arrancar, dormir, s, GENTE } from "./base.mjs";
import { sit, mira, nombres, fin } from "./comun.mjs";
const [aparato, tema, idioma] = (process.env.COMBO || "suyo,light,es").split(",");
const k = `rv744-${aparato === "compu" ? "pc" : "cel"}-${idioma}`;
const G = [...GENTE.slice(0, 7), "María de los Ángeles Fernández Villarroel"];
const nav = await arrancar();
const o = { aparato, tema, idioma };
let p = await nav.persona("yo", o), cuenta = "{}";
const nueva = async (n) => { const q = await p.otraPestana(n); await p.cerrar(); p = q; };
const T = async (q, opt) => { const r = await p.tocar(q, opt); console.log("  toque", String(q), "->", JSON.stringify(r)); return r; };
const foto = async (n) => { await mira(p, `${k}-${n}`); console.log("  encimado:", (await p.encimado()).slice(0, 15).join(" | ")); };
const fila = async () => console.log("  fila:", await p.valor("JSON.stringify(JSON.parse(localStorage.getItem('tinkazo.history.testnet')||'[]').map(({ vistos, numWinners, porGrabar, winners }) => ({ vistos, numWinners, porGrabar, winners })))"));

await sit("lista a medio armar y se cierra", async () => {
  await p.herramienta(); await p.entrar(); await p.cargar(G); await p.premios(["Bicicleta", "Licuadora", "Termo"]); await dormir(1200);
  await foto("01-armada");
  await nueva("b"); await p.herramienta(); await dormir(4000); await foto("02-vuelve");
});
await sit("se sella, se cierra en la espera, Retomarlo", async () => {
  if (!(await p.valor("document.getElementById('ta')?.value"))) await p.cargar(G);
  await p.sortear(); await dormir(1200); await foto("03-espera");
  await nueva("c"); await p.herramienta(); await dormir(3500); await foto("04-aviso");
  await T("[data-retomar-pendiente]"); await dormir(2500); await foto("05-retomado");
});
await sit("se cierra en pleno juego", async () => {
  await p.verElJuego(220); await dormir(5000); await foto("06-jugando"); await nueva("d"); await p.herramienta(); await dormir(5000); await foto("07-aviso-tras-juego");
  cuenta = await p.valor("JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => /guest|session/i.test(k))))");
  await p.ir("/?red=prueba#mis-sorteos", 7000); await foto("08-mis-sorteos"); await fila();
  await T("#hist-list [data-retomar]"); await dormir(3000); await foto("09-sigue");
  console.log("  GANO uno:", (await p.quienGano()).join(", ")); await foto("10-gano-uno"); await fila();
});
await sit("entre premios", async () => {
  await nueva("e"); await p.herramienta(); await dormir(4000); await foto("11-aviso-entre");
  await T("[data-retomar-pendiente]"); await dormir(3500); await foto("12-retomado-entre");
  await T("#mundo-sigue"); console.log("  GANO dos:", (await p.quienGano()).join(", ")); await foto("13-gano-dos"); await fila();
});
await sit("otro aparato con la misma cuenta", async () => {
  const antes = p;
  p = await nav.persona("otro", { ...o, aparato: aparato === "compu" ? "suyo" : "compu" });
  await p.ir("/precios", 2500); await p.valor(`Object.entries(${cuenta}).forEach(([k, v]) => localStorage.setItem(k, v))`);
  await p.ir("/?red=prueba#mis-sorteos", 10000); await foto("14-otro");
  const copia = (l) => p.valor(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => ${JSON.stringify(l.join("\n"))} } }), 1`);
  await T("#hist-list [data-retomar]"); await dormir(1800); await foto("15-traer");
  await copia(G.slice(0, 5)); await T(".dlg-main"); await dormir(1500); await foto("16-no-es");
  await copia(G); await T(".dlg-main"); await dormir(1500); await foto("17-cual");
  await T("[data-vistos='2']"); await dormir(5000); await foto("18-sigue-en-otro");
  await T("#mundo-sigue"); console.log("  GANO tres:", (await p.quienGano()).join(", ")); await dormir(1500); await foto("19-gano-tres");
  await p.ir("/?red=prueba#mis-sorteos", 8000); await foto("20-completo-otro"); await fila();
  await p.cerrar(); p = antes;
});
await sit("el primero vuelve despues: que le ofrece", async () => {
  await nueva("f"); await p.herramienta(); await dormir(4000); await foto("21-primero-vuelve");
  await p.valor("location.hash = '#mis-sorteos'"); await dormir(5000); await foto("22-primero-mis-sorteos"); await fila();
});
await sit("repetir con la misma gente, con otra lista a medio armar, y salir", async () => {
  await nueva("g"); await p.herramienta(); await dormir(2000); await foto("23-herramienta"); await p.poner("#ta", "Otra Uno\nOtra Dos"); await dormir(900);
  await p.valor("location.hash = '#mis-sorteos'"); await dormir(3500); await p.valor("document.querySelector('[data-repetir]')?.scrollIntoView({ block: 'center' })"); await dormir(500); await foto("24-repetir-boton");
  await T("[data-repetir]"); await dormir(3500); await foto("25-repetido"); console.log("  lista:", await nombres(p));
  await T("#btn-recuperar"); await dormir(1500); await foto("26-recuperada"); console.log("  lista:", await nombres(p));
  await T(/^(Tu cuenta|Your account)/); await dormir(2500); await foto("27-cuenta"); await T(/^(Salir|Cerrar sesión|Sign out|Log out)/); await dormir(1500); await foto("28-salir");
});
fin(nav); console.log(s()); await nav.cerrar(); process.exit(0);
