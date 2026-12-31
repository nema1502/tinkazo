import { arrancar, dormir, s, GENTE } from "./base.mjs";
import { sit, mira, nombres, fin } from "./comun.mjs";
const [aparato, tema, idioma] = (process.env.COMBO || "suyo,light,es").split(",");
const k = `rv744c-${aparato === "compu" ? "pc" : "cel"}-${idioma}`;
const G = GENTE.slice(0, 8);
const nav = await arrancar();
const o = { aparato, tema, idioma };
let p = await nav.persona("yo", o), otro, cuenta = "{}";
const nueva = async (n) => { const q = await p.otraPestana(n); await p.cerrar(); p = q; };
const T = async (x, q, opt) => { const r = await x.tocar(q, opt); console.log("  toque", String(q), "->", JSON.stringify(r)); return r; };
const foto = async (x, n) => { await mira(x, `${k}-${n}`); console.log("  encimado:", (await x.encimado()).slice(0, 15).join(" | ")); };
const copia = (x, l) => x.valor(`Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => ${JSON.stringify(l.join("\n"))} } }), 1`);
await sit("sortear y ver el primero", async () => {
  await p.herramienta(); await p.entrar(); await p.cargar(G); await p.premios(["Bicicleta", "Licuadora", "Termo"]); await p.sortear(); console.log("  GANO uno:", (await p.quienGano()).join(", "));
  cuenta = await p.valor("JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => /guest|session/i.test(k))))");
  await nueva("yo-b");
});
await sit("el otro aparato", async () => {
  otro = await nav.persona("otro", { ...o, aparato: aparato === "compu" ? "suyo" : "compu" });
  await otro.ir("/precios", 2500); await otro.valor(`Object.entries(${cuenta}).forEach(([k, v]) => localStorage.setItem(k, v))`);
  await otro.p.send("Page.addScriptToEvaluateOnNewDocument", { source: `(() => { const t0 = performance.now(); globalThis.__h = []; let ult = ""; setInterval(() => { const l = document.getElementById("hist-ninguno"), filas = document.querySelectorAll("#hist-list [data-retomar]").length; const ahora = (l && l.checkVisibility() ? l.textContent : "-") + " / filas " + filas; if (ahora !== ult) { ult = ahora; __h.push(((performance.now() - t0) / 1000).toFixed(1) + " s: " + ahora); } }, 100); })()` });
  await otro.ir("/?red=prueba#mis-sorteos", 16000); console.log("  la linea en el tiempo:", await otro.valor("JSON.stringify(globalThis.__h)"));
  await foto(otro, "01-otro");
  await T(otro, "#hist-list [data-retomar]"); await dormir(1800); await copia(otro, G); await T(otro, ".dlg-main"); await dormir(1500); await foto(otro, "02-cual");
  await T(otro, "[data-vistos='1']"); await dormir(5000); await foto(otro, "03-sigue");
  await T(otro, ".dlg-pie .ghost, .dlg-card button.ghost, .modal-card button.ghost"); await T(otro, /(Sí, seguir con|Yes, continue with)/); await dormir(5000); await foto(otro, "03b-tras-si");
  await T(otro, "#mundo-sigue"); console.log("  GANO dos:", (await otro.quienGano()).join(", ")); await foto(otro, "04-dos");
  await otro.siguiente(); console.log("  GANO tres:", (await otro.quienGano()).join(", ")); await foto(otro, "05-tres");
  await otro.ir("/?red=prueba#mis-sorteos", 9000); await foto(otro, "06-completo");
});
await sit("el primero vuelve despues de que todo salio en el otro", async () => {
  await nueva("yo-c"); await p.herramienta(); await dormir(5000); await foto(p, "07-primero");
  await p.ir("/?red=prueba#mis-sorteos", 9000); await foto(p, "08-primero-mis");
  await p.ir("/?red=prueba", 2000); await p.herramienta(); await dormir(2000); await T(p, "[data-ahora-no]"); await dormir(800); await foto(p, "09-ahora-no");
});
await sit("el primero termina lo suyo, repite y sale", async () => {
  await nueva("yo-d"); await p.herramienta(); await dormir(4000);
  await p.ir("/?red=prueba#mis-sorteos", 9000); await T(p, "#hist-list [data-retomar]"); await dormir(3000); await foto(p, "10-sigue");
  await T(p, "#mundo-sigue"); console.log("  GANO dos:", (await p.quienGano()).join(", ")); await p.siguiente(); console.log("  GANO tres:", (await p.quienGano()).join(", ")); await foto(p, "10b-final");
  await nueva("yo-e"); await p.herramienta(); await dormir(2500); await foto(p, "10c-sin-aviso");
  await p.poner("#ta", "Otra Uno\nOtra Dos"); await dormir(900);
  await p.valor("location.hash = '#mis-sorteos'"); await dormir(3500); await p.valor("document.querySelector('[data-repetir]')?.scrollIntoView({ block: 'center' })"); await dormir(700); await foto(p, "11-repetir-boton");
  await T(p, "[data-repetir]"); await dormir(3500); await foto(p, "11b-repetido"); console.log("  lista:", await nombres(p));
  await T(p, "#btn-recuperar"); await dormir(1500); await foto(p, "12-recuperada"); console.log("  lista:", await nombres(p));
  await p.valor("[...document.querySelectorAll('button')].find((b) => /^(Tu cuenta|Your account)/.test(b.getAttribute('aria-label')||''))?.click()"); await dormir(2500);
  console.log("  salir:", await p.valor("(() => { const b = [...document.querySelectorAll('.modal-card button')].find((x) => /(Cerrar sesión|Salir|Sign out|Log out)/.test(x.textContent.trim())); b?.click(); return b?.textContent.trim(); })()")); await dormir(2000); await foto(p, "13-salir");
  await T(p, "[data-cambiar-de-cuenta]"); await dormir(4000); await foto(p, "14-cambiar"); console.log("  cuadro:", await nombres(p));
});
fin(nav); console.log(s()); await nav.cerrar(); process.exit(0);
