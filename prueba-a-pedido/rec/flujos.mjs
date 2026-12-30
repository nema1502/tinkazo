// De punta a punta, con el portero de verdad en memoria: empezar y volver de todas las maneras. Una foto de cada pantalla, en 390 y en 1366.
import { arrancar, dormir, s, conTope } from "./mundo.mjs";
const nav = await arrancar(), hecho = [];
let mal = 0;
const PANTALLA = "document.querySelector('.cf')?.dataset.pantalla";
const espera = (x, cual, seg = 25) => x.esperar(`la pantalla ${cual}`, `${PANTALLA} === ${JSON.stringify(cual)}`, seg);
const cuenta = async (x) => { await x.toca(/^(Tu cuenta|Your account)/, { espera: 1500 }); };
const hastaElNombre = async (x, foto = null) => {
  await cuenta(x);
  await x.esperar("la tarjeta de verificar", "document.querySelector('.cf-tarjeta .cf-tecla')?.checkVisibility()", 25);
  if (foto) { await dormir(1200); await x.foto(`${foto}-1-tu-cuenta`); }
  await x.toca(".cf-tarjeta .cf-tecla", { espera: 1500 });
  await espera(x, "que");
  if (foto) await x.foto(`${foto}-2-que`);
  await x.toca(".cf-casilla", { espera: 500 });
  await x.toca(".cf .dlg-pie .cf-tecla", { espera: 1200 });
  await espera(x, "nombre");
};
/** Escribe el nombre y se va a la página de Didit. */
const irse = async (x, foto = null) => {
  await x.valor(`(() => { const p = (id, t) => { const e = document.getElementById(id); e.value = t; e.dispatchEvent(new Event("input", { bubbles: true })); }; p("cf-nombre", "Yola"); p("cf-apellido", "Mamani"); })()`);
  if (foto) await x.foto(`${foto}-3-nombre`);
  await x.toca(".cf .dlg-pie .cf-tecla", { espera: 800 });
  await x.esperar("la página de Didit", "location.host === 'verify.didit.me'", 30);
};
const caso = async (nombre, aparato, f) => {
  const id = `${nombre}-${aparato}`;
  try {
    const fin = await conTope(id, () => f(id, aparato), 160_000);
    hecho.push(`BIEN ${id}: ${fin ?? ""}`);
  } catch (e) { mal = 1; hecho.push(`MAL ${id}: ${e.message}`); for (const x of nav.personas.slice(-2)) await x.foto(`MAL-${id}-${x.nombre}`.slice(0, 60)).catch(() => undefined); }
  for (const x of nav.personas.splice(0)) await x.cerrar();
  nav.m.didit.revisiones.clear();
  for (const t of ["intentos", "personas", "borrados", "frenos"]) nav.m.sql.exec(`DELETE FROM identidad_${t}`);
  console.log(s(), hecho.at(-1));
};
let letra = 0;
const otraLetra = () => "abcdef0123456789"[letra++ % 16] ?? "a";
const NUEVA = () => { const l = otraLetra(); return l; };
const persona = (nombre, aparato, o = {}) => nav.persona(nombre, { aparato, sesion: NUEVA(), ...o });
const lee = (x) => x.valor("(document.querySelector('.cf')?.innerText ?? '').replace(/\\s+/g, ' ').trim()");

const cuales = (process.argv[2] ?? "").split(",").filter(Boolean), va = (n) => !cuales.length || cuales.includes(n);
for (const aparato of ["iphone", "compu"]) {
  if (va("aprobada")) await caso("aprobada", aparato, async (id) => {
    const x = await persona("ella", aparato);
    await x.ir("/#sortear", 7000);
    await hastaElNombre(x, id);
    await irse(x, id);
    await nav.vuelve(x, "Approved");
    await espera(x, "momento", 30);
    await dormir(900); await x.foto(`${id}-4-fiesta`);
    await dormir(4500); await x.foto(`${id}-5-verificada`);
    const dice = await lee(x);
    await x.valor(`(() => { window.__que = []; for (const t of ["pointerdown", "click"]) document.addEventListener(t, (e) => window.__que.push(t + " " + e.target.className + " " + e.defaultPrevented), true); })()`);
    const tocado = await x.toca(/\|Ver la carrera de noche$/, { espera: 6000 });
    console.log("tocado", JSON.stringify(tocado), await x.valor("JSON.stringify([window.__que, document.querySelector('.cf-m')?.dataset.va, document.querySelector('.cf')?.dataset.pantalla])"));
    await x.foto(`${id}-6-la-carrera`);
    const juego = await x.lee("#mundo-juego");
    await cuenta(x); await dormir(2500); await x.foto(`${id}-7-tu-cuenta-verificada`);
    await x.toca(/\|Cambiar o borrar$/, { espera: 1500 });
    await espera(x, "mostrar"); await x.toca('input[value="completo"]', { espera: 300 }).catch(() => undefined);
    await x.valor("document.querySelector('input[value=completo]').click()"); await dormir(500);
    await x.foto(`${id}-8-como-se-ve`);
    await x.toca(".cf .dlg-pie .cf-tecla", { espera: 2000 });
    const vista = nav.m.sql.exec("SELECT nombre, mostrar FROM identidad_personas").toArray().at(-1);
    if (vista?.mostrar !== "completo") throw new Error(`quedó ${JSON.stringify(vista)}`);
    return `${dice.slice(0, 140)} // juego elegido: ${juego}`;
  });
  for (const [nombre, como, riesgo, cual] of [["cara", "Declined", "LOW_FACE_MATCH_SIMILARITY", "cara"], ["otro-nombre", "Declined", "FULL_NAME_MISMATCH_WITH_PROVIDED", "otronombre"], ["menor", "Declined", "MINIMUM_AGE_NOT_MET", "menor"], ["documento-vencido", "Declined", "DOCUMENT_EXPIRED", "vencido"], ["en-duda", "In Review", null, "noseleyo"]]) if (va("rechazada")) await caso(`no-${nombre}`, aparato, async (id) => {
    const x = await persona("ella", aparato);
    await x.ir("/#sortear", 6000);
    await hastaElNombre(x); await irse(x);
    await nav.vuelve(x, como, ...(riesgo ? [riesgo] : []));
    await espera(x, cual, 30); await dormir(700); await x.foto(id);
    return lee(x);
  });
  if (va("a-medias")) await caso("a-medias", aparato, async (id) => {
    const x = await persona("ella", aparato);
    await x.ir("/#sortear", 6000);
    await hastaElNombre(x); await irse(x);
    // Cierra la página de Didit y entra al sitio por su cuenta.
    await x.ir("/#sortear", 7000);
    const sola = await x.valor(PANTALLA);
    await cuenta(x); await dormir(2000); await x.foto(`${id}-1-tu-cuenta`);
    const dice = await x.lee(".cf-tarjeta");
    if (await x.tocar(/\|Seguir$/, { espera: 1500 })) await dormir(500);
    const donde = await x.valor("location.host");
    await x.foto(`${id}-2-seguir`);
    return `sola: ${sola}. Tu cuenta: ${dice}. Seguir lleva a ${donde}`;
  });
  if (va("vencida")) await caso("vencida", aparato, async (id) => {
    const x = await persona("ella", aparato);
    await x.ir("/#sortear", 6000);
    await hastaElNombre(x); await irse(x);
    nav.m.sql.exec("UPDATE identidad_intentos SET vence = ? WHERE estado = 'abierta'", Date.now() - 61 * 60_000);
    nav.ultima().estado = "Expired";
    await x.ir("/#sortear", 7000);
    await cuenta(x); await dormir(2000); await x.foto(`${id}-1-tu-cuenta`);
    const dice = await x.lee(".cf-tarjeta");
    await x.toca(".cf-tarjeta .cf-tecla", { espera: 2000 }); await x.foto(`${id}-2-de-nuevo`);
    return `${dice} // ${await x.valor(PANTALLA)}`;
  });
  if (va("otra-cuenta")) await caso("otra-cuenta", aparato, async (id) => {
    // Una persona abre la revisión y le manda el enlace a otra, que tiene su propia cuenta.
    const quien = await persona("quien-la-abre", aparato);
    await quien.ir("/#sortear", 6000);
    await hastaElNombre(quien); await irse(quien);
    const otra = await persona("la-otra", aparato, { llamada: "Nora Quispe" });
    await otra.ir(`https://verify.didit.me/es/session/${nav.ultima().id.slice(-6)}`, 1500);
    await nav.vuelve(otra, "Approved");
    await espera(otra, "otracuenta", 30); await dormir(600); await otra.foto(`${id}-1`);
    await otra.toca(/\|Anularla$/, { espera: 2000 }); await espera(otra, "anulada", 20); await otra.foto(`${id}-2-anulada`);
    const quedo = nav.m.sql.exec("SELECT COUNT(*) AS n FROM identidad_personas WHERE nombre IS NOT NULL").toArray()[0];
    return `${await lee(otra)} // nombres guardados de esta: ${JSON.stringify(nav.m.sql.exec("SELECT estado, motivo FROM identidad_intentos ORDER BY creado DESC LIMIT 1").toArray())} ${JSON.stringify(quedo)}`;
  });
  if (va("mismo-documento")) await caso("mismo-documento", aparato, async (id) => {
    // La misma persona, con el mismo documento, en dos cuentas distintas y desde la misma conexión.
    const una = await persona("cuenta-una", aparato, { ip: "181.9.9.9" });
    await una.ir("/#sortear", 6000); await hastaElNombre(una); await irse(una); await nav.vuelve(una, "Approved"); await espera(una, "momento", 30);
    const otra = await persona("cuenta-otra", aparato, { ip: "181.9.9.9" });
    await otra.ir("/#sortear", 6000); await hastaElNombre(otra); await irse(otra); await nav.vuelve(otra, "Approved"); await dormir(5000); await otra.foto(id);
    return `la segunda cuenta: ${await otra.valor(PANTALLA)}`;
  });
  if (va("sin-internet")) await caso("sin-internet", aparato, async (id) => {
    const x = await persona("ella", aparato);
    await x.ir("/#sortear", 6000); await hastaElNombre(x); await irse(x);
    nav.estado.cortado = true;
    try { await nav.vuelve(x, "Approved"); await espera(x, "nosalio", 40); await x.foto(`${id}-1-no-contesta`); } finally { nav.estado.cortado = false; }
    await x.toca(/\|Probar de nuevo$/, { espera: 1500 }); await espera(x, "momento", 30); await dormir(3500); await x.foto(`${id}-2-despues`);
    return lee(x);
  });
}
if (va("en-el-celular")) await caso("en-el-celular", "compu-y-iphone", async (id) => {
  const compu = await persona("la-compu", "compu", { ip: "181.4.4.4" });
  await compu.ir("/#sortear", 6000); await hastaElNombre(compu); await irse(compu);
  // Sacó las fotos en el celular, con sus datos y sin su cuenta ahí.
  const yo = compu.yo, cel = await nav.persona("el-celular", { aparato: "iphone", ip: "190.7.7.7" });
  await cel.ir(`https://verify.didit.me/es/session/${nav.ultima().id.slice(-6)}`, 1500);
  await nav.vuelve(cel, "Approved");
  await espera(cel, "celfin", 30); await dormir(600); await cel.foto(`${id}-1-celular`);
  const dice = await lee(cel);
  await compu.atras(5000); await dormir(3000); await compu.foto(`${id}-2-compu`);
  const enLaCompu = await compu.valor(PANTALLA);
  // Entra en el celular con su cuenta: ahí se confirma.
  const guardada = JSON.stringify({ sesion: yo.sesion, vence: yo.vence, sujeto: yo.sujeto, google: Date.now(), acepto: Date.now(), nombre: "Yola Mamani", foto: "", correo: "yola@example.org" });
  await cel.valor(`localStorage.setItem("tinkazo.ingreso.sesion.mainnet", ${JSON.stringify(guardada)})`);
  await cel.recargar(7000);
  await espera(cel, "momento", 30); await dormir(4500); await cel.foto(`${id}-3-celular-verificada`);
  await compu.llega(`${PANTALLA} === "momento" || ${PANTALLA} === "mostrar"`, 40); await dormir(3500); await compu.foto(`${id}-4-compu-se-entera`);
  return `${dice} // la compu dijo: ${enLaCompu}, y después: ${await compu.valor(PANTALLA)}`;
});
console.log("\n" + hecho.join("\n"));
console.log(JSON.stringify(nav.roto(), null, 1).slice(0, 3000));
await nav.cerrar();
process.exit(mal);
