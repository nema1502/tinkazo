/** Las piezas sueltas de mostrar que uno es quien dice: la configuración, el nombre, los motivos, el aviso firmado, el cliente y la vuelta. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { leerAviso } from "./aviso-firmado";
import { sqlDePrueba } from "../sqlite-prueba";
import { TOPE_MES_POR_DEFECTO, enCursoPorConexion, leerIdentidad, topeDelDia } from "./config-identidad";
import { clienteDeDidit, decisionDe } from "./didit";
import { CLAVE, DATOS_AJENOS, FLUJO, SECRETO_DEL_AVISO, diditDeMentira, firmar } from "./didit-prueba";
import { type Decision, MOTIVO_DE_RIESGO, NUNCA_PASAN, PASOS, resultadoDe } from "./motivos";
import { comoSeVe, revisarNombre } from "./nombre";
import { Identidad, proximaLectura, vueltaLimpia } from "./servicio-identidad";
import { TEXTO_DEL_FRENO, TEXTO_EN_PAUSA, TEXTOS_ACEPTADOS, TEXTO_ANTES, TEXTO_NO_VOLVISTE, TEXTO_OTRA_CONEXION, TEXTO_OTRA_CUENTA, TEXTO_OTRA_VEZ, TEXTO_OTRO_LUGAR, TEXTO_SIN_COMPARAR, TEXTO_SIN_SESION, textoDelMes, textoSinLugares } from "./textos";
import { VIDA_DEL_VALE_MS, firmarVale, leerVale } from "./vale-ipv4";

const T = Date.UTC(2026, 11, 24, 15, 0, 0);

describe("la configuración", () => {
  const todo = { IDENTIDAD: "1", DIDIT_CLAVE: CLAVE, DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO, DIDIT_FLUJO: FLUJO };
  it("prende solo con el 1 exacto y con todo lo que necesita", () => {
    expect(leerIdentidad(todo)).toMatchObject({ activa: true, falta: [], topeMes: TOPE_MES_POR_DEFECTO, ambiente: "sandbox" });
    for (const v of [undefined, "", "0", "true", "1 ", " 1", "si", "01"]) expect(leerIdentidad({ ...todo, ...(v === undefined ? { IDENTIDAD: "" } : { IDENTIDAD: v }) }).activa, String(v)).toBe(false);
    expect(leerIdentidad({ ...todo, DIDIT_CLAVE: "" })).toMatchObject({ activa: false, puedeBorrar: false, falta: ["didit-clave"] });
    expect(leerIdentidad({ ...todo, DIDIT_AVISO_SECRETO: "corto" })).toMatchObject({ activa: false, falta: ["didit-aviso-secreto"] });
    expect(leerIdentidad({ ...todo, DIDIT_FLUJO: "otro" })).toMatchObject({ activa: false, falta: ["didit-flujo"] });
  });
  it("apagada con la clave puesta, se puede seguir borrando y no reclama nada", () => {
    expect(leerIdentidad({ DIDIT_CLAVE: CLAVE })).toMatchObject({ activa: false, puedeBorrar: true, falta: [] });
  });
  it("el tope del mes: vacío o mal escrito vale 30, un cero de más no abre la canilla y 0 no abre ninguna", () => {
    const tope = (v: string) => leerIdentidad({ ...todo, IDENTIDAD_TOPE_MES: v });
    expect([tope("").topeMes, tope("12").topeMes, tope("0").topeMes, tope("30000").topeMes, tope("treinta").topeMes, tope("-1").topeMes]).toEqual([30, 12, 0, 30, 30, 30]);
    expect(tope("30000")).toMatchObject({ activa: true, falta: ["identidad-tope-mes"] });
  });
  it("una variable escrita como número vale igual, y apagada no rompe nada", () => {
    const suelta = { IDENTIDAD_TOPE_MES: 12 as unknown as string, DIDIT_FLUJO: 3 as unknown as string };
    expect(leerIdentidad(suelta)).toMatchObject({ activa: false, topeMes: 12 });
    expect(leerIdentidad({ ...todo, IDENTIDAD_TOPE_MES: 0 as unknown as string }).topeMes).toBe(0);
  });
  it("en la red principal no prende sin el secreto del vale: quien sale por IPv6 podría no confirmarse nunca", () => {
    const principal = { ...todo, RED: "mainnet" };
    for (const v of [undefined, "", "corto"]) expect(leerIdentidad({ ...principal, ...(v === undefined ? {} : { IDENTIDAD_VALE_SECRETO: v }) }), String(v)).toMatchObject({ activa: false, falta: ["identidad-vale-secreto"], secretoVale: "" });
    expect(leerIdentidad({ ...principal, IDENTIDAD_VALE_SECRETO: "v".repeat(32) })).toMatchObject({ activa: true, falta: [], secretoVale: "v".repeat(32) });
  });
  it("el tope del día sale del tope del mes, y gastarlo entero lleva por lo menos cuatro días", () => {
    expect([topeDelDia(30), topeDelDia(200), topeDelDia(1)]).toEqual([8, 50, 5]);
    for (const mes of [30, 50, 200, 1000]) expect(Math.ceil(mes / topeDelDia(mes)), String(mes)).toBeGreaterThanOrEqual(4);
  });
  it("una sola conexión nunca puede tener en curso todas las de un día", () => {
    for (const mes of [1, 20, 30, 200, 1000]) expect([enCursoPorConexion(mes) >= 2, enCursoPorConexion(mes) < topeDelDia(mes)], String(mes)).toEqual([true, true]);
  });
  it("cada red acepta lo suyo", () => {
    expect(leerIdentidad({ ...todo, RED: "mainnet" }).ambiente).toBe("live");
    expect(leerIdentidad({ ...todo, RED: "testnet" }).ambiente).toBe("sandbox");
  });
});

describe("el nombre", () => {
  it.each([
    ["Ana María", "Rojas Quispe"],
    ["Ñusta", "Peña Güemes"],
    ["Ma. Elena", "de la Quintana"],
    ["José Luis", "D'Arruda"],
    ["Ana-Lía", "Condori Mamani"],
    ["João", "da Conceição"],
    ["Ana", "O"],
    ["ANA", "ROJAS"],
    ["Karaguari", "Cog\u0303ue"],
  ])("vale %s %s, tal cual se escribió", (n, a) => {
    expect(revisarNombre(n, a)).toEqual({ ok: true, nombre: n, apellido: a });
  });
  it("saca espacios de más, junta la tilde suelta y usa un solo apóstrofo", () => {
    expect(revisarNombre("  Ana   Mari\u0301a ", "D\u2019Arruda\n")).toEqual({ ok: true, nombre: "Ana María", apellido: "D'Arruda" });
  });
  it.each([
    ["Ana", "", "apellido", "falta"],
    ["   ", "Rojas", "nombre", "falta"],
    [undefined, "Rojas", "nombre", "falta"],
    ["ana@example.org", "Rojas", "nombre", "correo"],
    ["Ana", "Rojas 2", "apellido", "simbolos"],
    ["Ana", "<b>Rojas</b>", "apellido", "simbolos"],
    ["Ana 🎉", "Rojas", "nombre", "simbolos"],
    ["Ana", "Ro\u200bjas", "apellido", "simbolos"],
    ["Ana", "--", "apellido", "simbolos"],
    ["\u0410\u043d\u0430", "Rojas", "nombre", "simbolos"],
    ["a".repeat(100), "Rojas", "nombre", "largo"],
    ["Ana ".repeat(12).trim(), "Rojas ".repeat(8).trim(), "nombre", "largo"],
  ])("no vale %j %j", (n, a, campo, que) => {
    expect(revisarNombre(n, a)).toEqual({ ok: false, campo, que });
  });
  it("un texto larguísimo se contesta enseguida", () => {
    const empieza = performance.now();
    expect(revisarNombre(`${"a-".repeat(200_000)}!`, "Rojas")).toMatchObject({ ok: false });
    expect(revisarNombre(`${"a'".repeat(24)}!`, "Rojas")).toMatchObject({ ok: false, que: "simbolos" });
    expect(performance.now() - empieza).toBeLessThan(1000);
  });
  it("se ve entero, corto o no se ve", () => {
    const p = { nombre: "Ana María", apellido: "de la Quintana Rojas" };
    expect([comoSeVe(p, "completo"), comoSeVe(p, "corto"), comoSeVe(p, "nada"), comoSeVe(p, null)]).toEqual(["Ana María de la Quintana Rojas", "Ana Q.", null, null]);
    expect(comoSeVe({ nombre: "Ñusta", apellido: "ávila" }, "corto")).toBe("Ñusta Á.");
    expect(comoSeVe({ nombre: "Ana", apellido: "Dos" }, "corto")).toBe("Ana D.");
  });
});

const base: Decision = { status: "Approved", ambiente: "sandbox", flujo: FLUJO, intento: "x", pasos: [...PASOS], aprobados: [...PASOS], algoHizo: true, rechazoElPermiso: false, queDecidieron: [], conexiones: [], errores: [], todos: [] };
const rechazada = (...errores: string[]): Decision => ({ ...base, status: "Declined", errores, todos: errores });

describe("los motivos", () => {
  it.each([
    ["menor", "MINIMUM_AGE_NOT_MET"],
    ["otro-nombre", "FULL_NAME_MISMATCH_WITH_PROVIDED"],
    ["vencido", "DOCUMENT_EXPIRED"],
    ["cara", "LOW_FACE_MATCH_SIMILARITY"],
    ["cara", "LIVENESS_FACE_ATTACK"],
    ["movida", "IMAGE_TOO_BLURRY"],
    ["otro-documento", "DOCUMENT_TYPE_NOT_ALLOWED"],
    ["otro-documento", "COUNTRY_NOT_ALLOWED"],
    ["no-se-leyo", "COULD_NOT_RECOGNIZE_DOCUMENT"],
    ["no-se-leyo", "PRINTED_COPY_DETECTED"],
  ])("%s, por %s", (motivo, riesgo) => {
    expect(resultadoDe(rechazada(riesgo))).toEqual({ fin: "no", motivo, desconocidos: [] });
  });
  it("con varios, el que más le sirve a la persona", () => {
    expect(resultadoDe(rechazada("QR_NOT_DETECTED", "LOW_FACE_MATCH_SIMILARITY", "MINIMUM_AGE_NOT_MET"))).toMatchObject({ motivo: "menor" });
    expect(resultadoDe(rechazada("FULL_NAME_MISMATCH_WITH_PROVIDED", "DOCUMENT_EXPIRED"))).toMatchObject({ motivo: "vencido" });
  });
  it("manda lo que decidió el rechazo, no un comentario al paso", () => {
    expect(resultadoDe({ ...base, status: "Declined", queDecidieron: ["LOW_FACE_MATCH_SIMILARITY"], errores: ["LOW_FACE_MATCH_SIMILARITY"], todos: ["LOW_FACE_MATCH_SIMILARITY", "DOCUMENT_EXPIRED"] })).toMatchObject({ motivo: "cara" });
  });
  it("uno desconocido, o ninguno, es que no se leyó, y el desconocido se dice", () => {
    expect(resultadoDe(rechazada("ALGO_NUEVO"))).toEqual({ fin: "no", motivo: "no-se-leyo", desconocidos: ["ALGO_NUEVO"] });
    expect(resultadoDe(rechazada("constructor".toUpperCase()))).toMatchObject({ motivo: "no-se-leyo" });
    expect(resultadoDe(rechazada())).toEqual({ fin: "no", motivo: "no-se-leyo", desconocidos: [] });
  });
  it.each([
    ["In Review", { fin: "no", motivo: "no-se-leyo" }],
    ["Kyc Expired", { fin: "no", motivo: "vencido" }],
    ["Expired", { fin: "no", motivo: "abandono" }],
    ["Abandoned", { fin: "no", motivo: "abandono" }],
    ["Not Started", { fin: "sigue" }],
    ["In Progress", { fin: "sigue" }],
    ["Resubmitted", { fin: "sigue" }],
    ["Algo Nuevo", { fin: "sigue" }],
  ])("%s", (status, sale) => {
    expect(resultadoDe({ ...base, status })).toMatchObject(sale);
  });
  it("aprobada, pero con un código que nunca pasa o sin los tres pasos, no confirma a nadie", () => {
    expect(resultadoDe(base)).toEqual({ fin: "bien" });
    for (const r of NUNCA_PASAN) expect(resultadoDe({ ...base, todos: [r] }), r).toMatchObject({ fin: "no", motivo: MOTIVO_DE_RIESGO[r] });
    for (const falta of PASOS) expect(resultadoDe({ ...base, pasos: PASOS.filter((p) => p !== falta) }), falta).toMatchObject({ fin: "no" });
    // Que el flujo tenga el paso no dice que haya salido bien.
    for (const falta of PASOS) expect(resultadoDe({ ...base, aprobados: PASOS.filter((p) => p !== falta) }), falta).toEqual({ fin: "no", motivo: "no-se-leyo", desconocidos: ["PASO_SIN_APROBAR"] });
    expect(resultadoDe({ ...base, todos: ["LOW_LIVENESS_SCORE"] })).toMatchObject({ fin: "no", motivo: "cara" });
    // Lo que no se pudo leer o comparar tampoco alcanza.
    for (const r of ["NAME_NOT_DETECTED", "DATE_OF_BIRTH_NOT_DETECTED", "NO_REFERENCE_IMAGE", "SELFIE_MATCH_NOT_COMPUTED", "NO_FACE_DETECTED", "PORTRAIT_IMAGE_NOT_DETECTED"]) expect(resultadoDe({ ...base, todos: [r] }), r).toMatchObject({ fin: "no" });
    // Una foto un poco oscura que igual pasó, pasa.
    expect(resultadoDe({ ...base, todos: ["LOW_FACE_LUMINANCE"] })).toEqual({ fin: "bien" });
  });
});

describe("el aviso firmado", () => {
  const didit = diditDeMentira({ reloj: () => T });
  const rev = { id: "aaaaaaaa-0000-4000-8000-000000000001" };
  const leer = (a: { cuerpo: string; cabeceras: Record<string, string> }, ahora = T) => leerAviso(a.cuerpo, new Headers(a.cabeceras), SECRETO_DEL_AVISO, ahora);

  it("con su firma y su hora, dice qué revisión es y nada más", async () => {
    expect(await leer(await didit.aviso(rev))).toEqual({ ok: true, sesion: rev.id });
  });
  it("acepta la firma con el secreto de antes mientras dura el cambio", async () => {
    expect(await leer(await didit.aviso(rev, { cabecera: "X-Signature-Previous" }))).toMatchObject({ ok: true });
  });
  it("sin firma, con otra, con el cuerpo cambiado o con un texto cualquiera, no", async () => {
    const bueno = await didit.aviso(rev);
    expect(await leer({ ...bueno, cabeceras: { "X-Timestamp": bueno.cabeceras["X-Timestamp"] as string } })).toEqual({ ok: false, razon: "firma" });
    expect(await leer(await didit.aviso(rev, { secreto: "otro-secreto-cualquiera-0000" }))).toEqual({ ok: false, razon: "firma" });
    expect(await leer({ ...bueno, cuerpo: bueno.cuerpo.replace("Approved", "Declined") })).toEqual({ ok: false, razon: "firma" });
    expect(await leer({ ...bueno, cabeceras: { ...bueno.cabeceras, "X-Signature": "z".repeat(64) } })).toEqual({ ok: false, razon: "firma" });
  });
  it("uno viejo no pasa, tampoco repetido con la hora de la cabecera cambiada", async () => {
    const viejo = await didit.aviso(rev, { horaS: T / 1000 - 301 });
    expect(await leer(viejo)).toEqual({ ok: false, razon: "hora" });
    expect(await leer({ ...viejo, cabeceras: { ...viejo.cabeceras, "X-Timestamp": String(T / 1000) } })).toEqual({ ok: false, razon: "hora" });
    expect(await leer(await didit.aviso(rev, { horaS: T / 1000 - 299 }))).toMatchObject({ ok: true });
    expect(await leer(await didit.aviso(rev, { horaS: T / 1000 + 301 }))).toEqual({ ok: false, razon: "hora" });
  });
  it("firmado pero de otra cosa, no nombra ninguna revisión", async () => {
    expect(await leer(await didit.aviso(rev, { tipo: "user.status.updated" }))).toEqual({ ok: true, sesion: null });
    expect(await leer(await didit.aviso({ id: "../otra" }))).toEqual({ ok: true, sesion: null });
    const roto = "no es json";
    expect(await leer({ cuerpo: roto, cabeceras: { "X-Timestamp": String(T / 1000), "X-Signature": await firmar(roto, SECRETO_DEL_AVISO) } })).toEqual({ ok: false, razon: "forma" });
  });
});

describe("el cliente de Didit", () => {
  const pedido = { intento: "abc", nombre: "Ana", apellido: "Rojas", idioma: "es", vuelta: "https://tinkazo.app/" } as const;
  const con = (fetch: (u: string, i?: RequestInit) => Promise<Response>, esperaMs = 5_000) => clienteDeDidit({ clave: CLAVE, flujo: FLUJO, fetch, reloj: () => T, esperaMs });
  const contesta = (cuerpo: unknown, estado = 201) => con(async () => new Response(JSON.stringify(cuerpo), { status: estado }));
  const SESION = "aaaaaaaa-0000-4000-8000-000000000009";

  it("de una respuesta llena de datos salen solo el estado, los códigos y desde dónde se abrió", () => {
    const didit = diditDeMentira({ reloj: () => T });
    return didit.atender(new URL("https://verification.didit.me/v3/session/"), { method: "POST", body: JSON.stringify({ vendor_data: "v", workflow_id: FLUJO, session_expiration_time: 60, expected_details: { first_name: "Ana", last_name: "Rojas" } }) }).then(async () => {
      const r = didit.ultima();
      didit.terminar(r, "Declined", "DOCUMENT_EXPIRED");
      const crudo = await (await didit.atender(new URL(`https://verification.didit.me/v3/session/${r.id}/decision/`))).json();
      for (const d of DATOS_AJENOS) expect(JSON.stringify(crudo), d).toContain(d);
      const d = decisionDe(crudo);
      expect(d).toEqual({ status: "Declined", ambiente: "sandbox", flujo: FLUJO, intento: "v", pasos: ["ID_VERIFICATION", "LIVENESS", "FACE_MATCH", "IP_ANALYSIS"], aprobados: [], algoHizo: true, rechazoElPermiso: false, queDecidieron: [], conexiones: ["200.87.1.2"], errores: ["DOCUMENT_EXPIRED"], todos: ["DOCUMENT_EXPIRED"] });
    });
  });
  it("de las conexiones sale una por cada una distinta, y lo que no es una dirección no se confunde con ninguna", () => {
    // Lo que se prueba acá son las otras dos: la última que miró su servidor es siempre la misma.
    const de = (ip_analyses: unknown, permiso: unknown = { status: "given", step: "LIVENESS", ip_address: "200.87.1.2" }) => decisionDe({ status: "Approved", ip_analyses, biometric_consent: { detected_ip_address: "200.87.1.2", ...(permiso as object | null) } })?.conexiones;
    expect(de([{ ip_address: "2800:CD0::1" }, { ip_address: "200.87.1.2" }, { ip_address: "200.87.1.2" }])).toEqual(["2800:cd0::1", "200.87.1.2"]);
    expect(de([{ ip_address: null }, {}, { ip_address: "x" }])).toEqual(["?", "200.87.1.2"]);
    for (const nada of [null, [], undefined]) expect(de(nada)).toEqual(["?", "200.87.1.2"]);
    // La del permiso también cuenta, y si falta o no lo dio, no se sabe.
    const una = [{ ip_address: "200.87.1.2" }];
    expect(de(una, { status: "given", step: "LIVENESS", ip_address: "190.5.5.5" })).toEqual(["200.87.1.2", "190.5.5.5"]);
    expect(de(una, { status: "given", step: "FACE_MATCH", ip_address: "190.5.5.5" })).toEqual(["200.87.1.2", "190.5.5.5"]);
    // Y si lo aceptó antes de mostrar el documento, no dice quién sacó las fotos.
    for (const step of ["ID_VERIFICATION", "OCR", null, undefined]) expect(de(una, { status: "given", step, ip_address: "200.87.1.2" }), String(step)).toEqual(["200.87.1.2", "?"]);
    for (const p of [null, {}, { status: "given", ip_address: null }, { status: "pending", ip_address: "200.87.1.2" }]) expect(de(una, p), JSON.stringify(p)).toEqual(["200.87.1.2", "?"]);
    // La última que miró su servidor cuenta igual que las otras: si es de otro lado aparece, y si no la dice no se sabe.
    const permiso = { status: "given", step: "LIVENESS", ip_address: "200.87.1.2" };
    expect(de(una, { ...permiso, detected_ip_address: "190.5.5.5" })).toEqual(["200.87.1.2", "190.5.5.5"]);
    for (const detected_ip_address of [null, undefined, "x"]) expect(de(una, { ...permiso, detected_ip_address }), String(detected_ip_address)).toEqual(["200.87.1.2", "?"]);
  });
  it("de cada paso se mira si salió bien, todas las veces que esté", () => {
    const de = (x: Record<string, unknown>) => decisionDe({ status: "Approved", ...x })?.aprobados;
    const bien = [{ status: "Approved" }];
    expect(de({ id_verifications: bien, liveness_checks: bien, face_matches: bien })).toEqual([...PASOS]);
    expect(de({ id_verifications: bien, liveness_checks: null, face_matches: [...bien, { status: "Declined" }] })).toEqual(["ID_VERIFICATION"]);
  });
  it("una dirección que no es la de Didit no se le muestra a nadie", async () => {
    for (const url of ["https://verify.didit.me.example.org/x", "http://verify.didit.me/x", "https://example.org/verify.didit.me", "javascript:alert(1)", ""]) {
      expect(await contesta({ session_id: SESION, url }).abrir(pedido), url).toEqual({ ok: false, codigo: "forma", seguro: false });
    }
  });
  it("un no de Didit es seguro, y un corte, un 500 o una respuesta que no llega, no", async () => {
    expect(await contesta({}, 400).abrir(pedido)).toEqual({ ok: false, codigo: "400", seguro: true });
    expect(await contesta({}, 503).abrir(pedido)).toEqual({ ok: false, codigo: "503", seguro: false });
    expect(await con(async () => Promise.reject(new TypeError("x"))).abrir(pedido)).toEqual({ ok: false, codigo: "red", seguro: false });
    expect(await con(() => new Promise<Response>(() => undefined), 20).abrir(pedido)).toEqual({ ok: false, codigo: "tiempo", seguro: false });
  });
  it("no sigue una redirección con la clave", async () => {
    const vistos: string[] = [];
    const c = con(async (u) => {
      vistos.push(new URL(u).host);
      return new Response(null, { status: 302, headers: { Location: "https://example.org/" } });
    });
    expect(await c.leer(SESION)).toEqual({ ok: false, noEsta: false, codigo: "ajeno" });
    expect(vistos).toEqual(["verification.didit.me"]);
  });
  it("la ficha está borrada solo si dice cuántas borró: un 200 de otra cosa no cuenta", async () => {
    const contesta = (cuerpo: string) => con(async () => new Response(cuerpo, { status: 200 })).borrarFicha("x");
    for (const bien of ['{"deleted":1}', '{"deleted":0}']) expect(await contesta(bien), bien).toEqual({ ok: true });
    for (const mal of ["<html>en mantenimiento</html>", "{}", '{"detail":"algo falló"}', '{"deleted":"1"}', "[]", ""]) expect(await contesta(mal), mal).toEqual({ ok: false, codigo: "forma" });
  });
  it("que diga que borró no alcanza si al preguntar todavía está", async () => {
    const c = con(async (_u, i) => new Response(JSON.stringify(i?.method === "DELETE" ? {} : { status: "Approved" }), { status: 200 }));
    expect(await c.borrarRevision(SESION, "r")).toEqual({ ok: false, codigo: "sigue" });
  });
});

describe("el vale de la conexión IPv4", () => {
  const S = "v".repeat(32);
  const IP = "181.115.7.7";
  it("dice la dirección mientras dura, y con el mismo secreto", async () => {
    const vale = await firmarVale(IP, T, S);
    expect([await leerVale(vale, T, S), await leerVale(vale, T + VIDA_DEL_VALE_MS - 1, S)]).toEqual([IP, IP]);
    expect(await leerVale(vale, T + VIDA_DEL_VALE_MS, S)).toBeNull();
    expect(await leerVale(vale, T, "x".repeat(32))).toBeNull();
    // Uno firmado con un reloj muy adelantado duraría de más.
    expect(await leerVale(await firmarVale(IP, T + 3_600_000, S), T, S)).toBeNull();
  });
  it("cambiado, mal hecho o sin secreto, es como no traer ninguno", async () => {
    const vale = (await firmarVale(IP, T, S)) as string;
    for (const malo of [vale.replace(IP, "190.5.5.5"), vale.replace(/^\d/, "9"), vale.slice(0, -1), `${vale}0`, "", null, undefined, 3, {}, [vale]]) expect(await leerVale(malo, T, S), String(malo)).toBeNull();
    expect(await leerVale(vale, T, "")).toBeNull();
  });
  it("solo se firma una IPv4", async () => {
    for (const ip of ["2800:cd0::1", "::ffff:181.115.7.7", "", "256.1.1.1", "1.2.3", "1.2.3.4.5", "1.2.3.4.", "unknown"]) expect(await firmarVale(ip, T, S), ip).toBeNull();
  });
});

describe("la vuelta, la próxima lectura y el texto del tope", () => {
  const S = "https://tinkazo.app";
  it("solo páginas de este sitio, y sin lo que llevan detrás", () => {
    expect(vueltaLimpia("/", S)).toBe(`${S}/`);
    expect(vueltaLimpia(`${S}/en/`, S)).toBe(`${S}/en/`);
    expect(vueltaLimpia(`${S}/en/verificar?sorteo=12&cuenta=GABC#x`, S)).toBe(`${S}/en/verificar`);
    expect(vueltaLimpia("/crear-campana.html", S)).toBe(`${S}/crear-campana.html`);
    for (const v of ["https://example.org/", "//example.org/", "https://tinkazo.app.example.org/", "javascript:alert(1)", "/s/abc123", "/x/y/z", "http://tinkazo.app/", undefined, 3, `/${"a".repeat(3000)}`]) expect(vueltaLimpia(v, S), String(v).slice(0, 40)).toBeNull();
  });
  it("mira seguido al principio, después espaciado, y nunca pasa de largo el vencimiento", () => {
    const i = { creado: T, vence: T + 24 * 3_600_000 };
    expect(proximaLectura(i, T) - T).toBe(600_000);
    expect(proximaLectura(i, T + 2 * 3_600_000) - T).toBe(3 * 3_600_000);
    expect(proximaLectura(i, T + 23 * 3_600_000)).toBe(i.vence + 60_000);
    expect(proximaLectura(i, i.vence + 60_000)).toBe(i.vence + 3_600_000);
    expect(proximaLectura(i, i.vence + 2 * 3_600_000)).toBe(i.vence + 3 * 3_600_000);
  });
  it("dice el mes que viene en las dos lenguas, y en inglés sin tildes ni signos raros", () => {
    for (const x of [textoDelMes(Date.UTC(2027, 0, 1, 4)), TEXTO_EN_PAUSA, TEXTO_ANTES, TEXTO_NO_VOLVISTE, TEXTO_OTRA_CONEXION, TEXTO_OTRA_CUENTA, TEXTO_OTRA_VEZ, TEXTO_OTRO_LUGAR, TEXTO_SIN_COMPARAR, TEXTO_SIN_SESION, textoSinLugares(Date.UTC(2027, 0, 1, 4)), ...Object.values(TEXTOS_ACEPTADOS), ...Object.values(TEXTO_DEL_FRENO)]) {
      expect(x.en).toMatch(/^[\x20-\x7e]+$/);
      expect(x.es + x.en).not.toMatch(/[;«»·]/);
      expect(`${x.es} ${x.en}`).not.toMatch(/\b(?:cara|carnet|rostro|identidad|kyc|face|identity)\b/i);
    }
    const t = textoSinLugares(Date.UTC(2027, 0, 1, 4));
    expect(t.es).toContain("Volvé el 1 de enero");
    expect(t.en).toContain("Come back on January 1");
    expect(t.en).toMatch(/^[\x20-\x7e]+$/);
    expect(t.es + t.en).not.toMatch(/[;«»·]/);
  });
});

describe("la vuelta de la alarma", () => {
  it("una revisión que rompe al leerla no frena a las demás ni a los borrados de nadie", async () => {
    const falso = diditDeMentira({ reloj: () => T });
    const cfg = leerIdentidad({ IDENTIDAD: "1", DIDIT_CLAVE: CLAVE, DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO, DIDIT_FLUJO: FLUJO });
    const sql = sqlDePrueba();
    const anotado: string[] = [];
    const servicio = new Identidad({
      sql,
      cfg: () => cfg,
      didit: () => clienteDeDidit({ clave: CLAVE, flujo: FLUJO, fetch: (u, i) => falso.atender(new URL(u), i), reloj: () => T }),
      reloj: () => T,
      azar: () => "x",
      huella: async (_de, valor) => {
        if (valor === "200.87.1.2") throw new DOMException("x", "DataError");
        return valor;
      },
      registrar: (evento, datos) => void anotado.push(`${evento} ${String(datos?.donde ?? datos?.resultado)}`),
      despues: (p) => void p.catch(() => undefined),
      alarma: () => undefined,
    });
    servicio.registro.preparar();
    const ids = ["rota", "sana", "borrada"].map((intento) => {
      const { id } = falso.nacer({ vendor_data: intento, workflow_id: FLUJO, session_expiration_time: 60, expected_details: { first_name: "Ana", last_name: "Rojas" } });
      servicio.registro.apartar({ id: intento, persona: intento, huella: "h", propias: "4.h", flujo: FLUJO, nombre: "Ana", apellido: "Rojas", texto: "t", ahora: T, vence: T + 1e6, proxima: 0 });
      servicio.registro.nacio(intento, { sesion: id, enlace: "https://verify.didit.me/x", vence: T + 1e6, proxima: 0 }, null, T);
      falso.terminar(falso.ultima(), "Approved");
      falso.ultima().conexiones = [intento === "rota" ? "200.87.1.2" : "190.7.7.7"];
      return id;
    });
    servicio.registro.cerrar("borrada", { estado: "cancelada", ocupa: true }, T);
    await servicio.vuelta();
    await vi.waitFor(() => expect([...falso.revisiones.keys()]).toEqual([ids[0]]));
    expect(anotado).toContain("error-interno identidad-leer");
    // Se vuelve a probar más tarde, no enseguida.
    expect(servicio.registro.intento("rota")).toMatchObject({ estado: "abierta", proxima: T + 600_000 });
    expect(servicio.registro.intento("sana")?.estado).toBe("volver");
  });
  it("con un instante por delante no empieza otra: quedaría para mucho después sin haberse leído", async () => {
    const sql = sqlDePrueba();
    const cfg = leerIdentidad({ IDENTIDAD: "1", DIDIT_CLAVE: CLAVE, DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO, DIDIT_FLUJO: FLUJO });
    let ahora = T;
    let pedidos = 0;
    const lento = async (): Promise<Response> => {
      pedidos++;
      ahora = T + 4_999;
      throw new TypeError("x");
    };
    const servicio = new Identidad({
      sql,
      cfg: () => cfg,
      didit: (hasta) => clienteDeDidit({ clave: CLAVE, flujo: FLUJO, fetch: lento, reloj: () => ahora, ...(hasta === undefined ? {} : { hasta }) }),
      reloj: () => ahora,
      azar: () => "x",
      huella: async () => "h",
      registrar: () => undefined,
      despues: () => undefined,
      alarma: () => undefined,
      presupuestoMs: 5_000,
    });
    servicio.registro.preparar();
    for (const n of [1, 2]) {
      servicio.registro.apartar({ id: `i${n}`, persona: `p${n}`, huella: "h", propias: "4.h", flujo: FLUJO, nombre: "Ana", apellido: "Rojas", texto: "t", ahora: T, vence: T + 1e6, proxima: 0 });
      servicio.registro.nacio(`i${n}`, { sesion: `aaaaaaaa-0000-4000-8000-00000000000${n}`, enlace: "https://verify.didit.me/x", vence: T + 1e6, proxima: 0 }, null, T);
    }
    await servicio.vuelta();
    expect(pedidos).toBe(1);
    expect(sql.exec("SELECT id FROM identidad_intentos WHERE proxima = 0").toArray()).toHaveLength(1);
  });
  it("con Didit colgado no se pasa de su tiempo, y lo que faltó queda para la próxima", async () => {
    const sql = sqlDePrueba();
    const cfg = leerIdentidad({ IDENTIDAD: "1", DIDIT_CLAVE: CLAVE, DIDIT_AVISO_SECRETO: SECRETO_DEL_AVISO, DIDIT_FLUJO: FLUJO });
    let pedidos = 0;
    const colgado = () => {
      pedidos++;
      return new Promise<Response>(() => undefined);
    };
    const servicio = new Identidad({
      sql,
      cfg: () => cfg,
      didit: (hasta) => clienteDeDidit({ clave: CLAVE, flujo: FLUJO, fetch: colgado, reloj: () => Date.now(), ...(hasta === undefined ? {} : { hasta }) }),
      reloj: () => Date.now(),
      azar: () => "x",
      huella: async () => "h",
      registrar: () => undefined,
      despues: () => undefined,
      alarma: () => undefined,
      presupuestoMs: 100,
    });
    servicio.registro.preparar();
    const ahora = Date.now();
    for (const n of [1, 2, 3]) {
      const id = `i${n}`;
      servicio.registro.apartar({ id, persona: `p${n}`, huella: "h", propias: "4.h", flujo: FLUJO, nombre: "Ana", apellido: "Rojas", texto: "t", ahora, vence: ahora + 1e6, proxima: 0 });
      servicio.registro.nacio(id, { sesion: `aaaaaaaa-0000-4000-8000-00000000000${n}`, enlace: "https://verify.didit.me/x", vence: ahora + 1e6, proxima: 0 }, null, ahora);
    }
    const empieza = performance.now();
    await servicio.vuelta();
    // Un solo pedido sin contestar esperaría ocho segundos.
    expect(performance.now() - empieza).toBeLessThan(4_000);
    expect(pedidos).toBe(1);
    expect(sql.exec("SELECT id FROM identidad_intentos WHERE proxima = 0").toArray()).toHaveLength(2);
  });
});

describe("lo que dicen las guías que se guarda", () => {
  const leer = (ruta: string) => readFileSync(new URL(`../../../../${ruta}`, import.meta.url), "utf8").replace(/[\s*]+/gu, " ");
  it("el marco legal y los pasos para prenderlo cuentan también lo que queda cuando no sale bien", () => {
    for (const ruta of ["docs/legal.md", "docs/operacion.md"]) {
      const texto = leer(ruta);
      expect(texto, ruta).toMatch(/no sale bien[^.]*el motivo[^.]*30 días/u);
      expect(texto, ruta).toMatch(/hasta fin de mes una huella [^.]*cuenta (?:los|sus) intentos[^.]* no se va ni al borrar todo/u);
    }
  });
  it("el servicio cuenta los dos nombres que puede guardar: el confirmado y el escrito", () => {
    for (const ruta of ["workers/patrocinio/README.md", "workers/patrocinio/src/index.ts"]) {
      expect(leer(ruta), ruta).toContain("el confirmado, hasta que la persona lo borra, y el escrito, mientras la revisión está abierta o espera la vuelta");
    }
  });
});
