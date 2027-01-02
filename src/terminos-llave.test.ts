import { readFileSync } from "node:fs";
import { p256 } from "@noble/curves/nist.js";
import { describe, expect, it } from "vitest";
import { TABLA_DE_BANDERAS, permisoPrendidoEn } from "../scripts/lib/renta.mjs";
import { SESION_MS } from "../workers/patrocinio/src/llave/sesion";
import { conGratisMes } from "./alta-textos-con-cobro";
import { MESES_EN, MESES_ES, diaEnPalabras } from "./fecha-de-los-terminos";
import { T } from "./i18n";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";
import { caminoDeSello, seOfreceEnTuCuenta, type DatosDelCamino } from "./llave/camino";
import { opcionesDeRegistro } from "./llave/ceremonia";
import { aBase64url } from "./llave/contrato-portero";
import { type AlmacenLocal, VIDA_DE_LA_CREACION_MS, claveDe, creacionGuardada, guardarCreacion, huerfanaAnotada } from "./llave/estado";
import { nombreVisible } from "./llave/nombre-visible";
import { textoDeLaLlave } from "./llave/textos";
import { CLAVES_DEL_PERMISO, DIA_DEL_PERMISO, SE_PRENDIO_ALGUNA_VEZ, conElPermisoEnLaPagina, conLoDelPermiso, conLoGuardado, ponerElPermisoEnLosTextos } from "./permiso-en-terminos";
import { variablesDelPorteroEnElToml } from "./stellar/comision-config";

/**
 * Los Términos de quien prepara su aparato para sellar (la llave de quien organiza). Lo que el recuadro afirma y se puede
 * comprobar contra el código se comprueba acá: si el servicio guarda una columna más, cambia lo que vive una sesión o gana una
 * forma de borrar, esta prueba falla hasta que el texto lo diga.
 */

const IDIOMAS = ["es", "en"] as const;
type Idioma = (typeof IDIOMAS)[number];
const texto = (idioma: Idioma, clave: string): string => String(T[idioma][clave] ?? "");
const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/** Si alguna ruta de quien opera marca perdida la cuenta de un aparato. */
const alguienLoMarca = (admin: string): boolean => /\/v1\/admin\/llave\/perdida/u.test(admin);
/** Si el correo de aviso ofrece ayuda para marcar un aparato como perdido. */
const loPromete = (correo: string): boolean => /marcar ese aparato como perdido|mark that device as lost/iu.test(correo);
/** El aviso prendido promete marcar un aparato y nadie lo puede marcar por la persona. */
const prometeSinPoder = (toml: string, admin: string, correo: string): boolean =>
  variablesDelPorteroEnElToml(toml, ["LLAVE_AVISO_CORREO"]).LLAVE_AVISO_CORREO === "1" && loPromete(correo) && !alguienLoMarca(admin);

/** Lo que tienen que decir los Términos del permiso por horas (issue 850) con la bandera prendida en el sitio, y no dicen. */
function faltaDelPermiso(dice: (idioma: Idioma, clave: string) => string): string[] {
  const pide: Array<[string, RegExp, RegExp]> = [
    ["tmLlavePerdido", /Dura hasta 12 horas o hasta que tocás Salir\. Cerrar Tinkazo no lo corta\./u, /It lasts up to 12 hours or until you tap Sign out\. Closing Tinkazo doesn't end it\./u],
    ["tmLlaveSesion", /12 horas/u, /12 hours/u],
    ["tmLlaveSesion", /permiso/u, /permission/u],
    ["tmLlaveGuarda", /permiso/u, /permission/u],
    ["tmLlaveGuarda", /se copia a tus otros equipos, y con qué administrador/u, /copied to your other devices, and by which password manager/u],
    ["tmMore2", /tocar Entrar aunque después no entres/u, /tapping to sign in even if you don't finish/u],
    ["tmMore2", /desde dónde se tocó Entrar/u, /where that tap was/u],
  ];
  const faltan = pide.flatMap(([k, es, en]) => [...(es.test(dice("es", k)) ? [] : [`es ${k} ${es.source}`]), ...(en.test(dice("en", k)) ? [] : [`en ${k} ${en.source}`])]);
  // Con el permiso, sellar sí usa la confirmación con Google.
  if (dice("es", "tmLlaveSesion").includes("Sellar no la necesita.")) faltan.push("es tmLlaveSesion");
  if (dice("en", "tmLlaveSesion").includes("Sealing doesn't need it.")) faltan.push("en tmLlaveSesion");
  return faltan;
}

/** El permiso con su día en la fecha de los Términos, sea o no lo último que se sumó. */
const conSuDia = (l: Idioma): RegExp => {
  const dia = diaEnPalabras(DIA_DEL_PERMISO)[l];
  return l === "es"
    ? new RegExp(`(?:Vigentes desde el ${dia}, cuando sumamos|El ${dia} habíamos sumado) el permiso para todo el evento y guardar si la llave de cada aparato se copia a tus otros equipos\\.`, "u")
    : new RegExp(`(?:In effect since ${dia}, when we added|On ${dia} we had added) the permission for the whole event and keeping whether each device's key is copied to your other devices\\.`, "u");
};

/** Los días que nombra la fecha de los Términos, en AAAA-MM-DD y en el orden en que se leen. */
function diasDeLaFecha(l: Idioma, frase: string): string[] {
  const cada = l === "es" ? /(\d{1,2}) de ([a-z]+) de (\d{4})(?:, cuando sumamos| habíamos sumado)/gu : /([A-Z][a-z]+) (\d{1,2}), (\d{4})(?:, when we added| we had added)/gu;
  return [...frase.matchAll(cada)].map(([, a, b, anio]) => {
    const [dia, mes] = l === "es" ? [a, MESES_ES.indexOf(b as string)] : [b, MESES_EN.indexOf(a as string)];
    return `${anio}-${String(mes + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
  });
}

/**
 * Lo que los Términos tienen que decir el día que se prenda entrar con el correo y un código (`CORREO_PROPIO` en `1` o en `cuentas`): que
 * se manda el código, que se cuentan por conexión con un código y no con la dirección, qué formas abren la cuenta, lo que queda en el
 * navegador y desde qué correo se escribe para borrar lo suyo. Devuelve lo que falta. `dice` da el texto de una clave.
 */
const faltaDelCorreoPropio = (dice: (l: Idioma, k: string) => string): string[] => {
  const pide: Array<[string, RegExp, RegExp]> = [
    ["tmLlaveDatos", /código de 6 números/u, /6-digit code/u],
    ["tmLlaveDatos", /con Google o con (un|ese) código/u, /with Google or with (a|that) code/u],
    ["tmLlaveGuarda", /cuántos códigos se piden[^.]*conexión/u, /how many codes are requested[^.]*connection/u],
    ["tmLlaveGuarda", /códigos equivocados/u, /wrong codes/u],
    ["tmLlaveSesion", /90 días/u, /90 days/u],
    ["tmLlaveBorrar", /el correo con el que entrás/u, /the email you sign in with/u],
  ];
  return pide.flatMap(([k, es, en]) => [...(es.test(dice("es", k)) ? [] : [`es ${k} ${es.source}`]), ...(en.test(dice("en", k)) ? [] : [`en ${k} ${en.source}`])]);
};
/** Si el archivo del portero prende entrar con el correo y un código. */
const correoPropioPrendidoEn = (toml: string): boolean => ["1", "cuentas"].includes(String(variablesDelPorteroEnElToml(toml, ["CORREO_PROPIO"]).CORREO_PROPIO));

/**
 * Lo que los Términos tienen que decir antes de prender entrar con la huella (#557), en el servicio o en el sitio: desde ese momento el
 * servicio guarda el nombre y el código de cada persona que entra con Google. Son los textos enteros, para pasarlos en ese cambio. El HTML
 * de terminos.html cambia en el mismo cambio: `paginas-dicen-lo-de-hoy.test.ts` compara los dos.
 */
const DE_LA_HUELLA: ReadonlyArray<readonly [clave: string, es: string, en: string]> = [
  // También fuera del recuadro: desde ese momento el nombre se guarda de todos los que entran con Google, usen o no la huella.
  ["tmQ4B", "van a nuestro servicio, que guarda solo tu nombre, cifrado, y no a Pollar", "go to our service, which keeps only your name, encrypted, and not to Pollar"],
  ["tmLlaveT", "Si entrás o sellás con tu huella, tu cara o tu PIN", "If you sign in or seal with your fingerprint, face or PIN"],
  ["tmLlaveA", "Con esa misma llave también podés entrar: al tocar Entrar, el sitio te puede pedir la huella, la cara o el PIN en lugar de Google.", "You can also sign in with that same key: when you tap Sign in, the site may ask for your fingerprint, face or PIN instead of Google."],
  ["tmLlavePerdido", "Quien lo pueda desbloquear también puede entrar a tu cuenta, aunque hayas cerrado sesión. Si preparaste un aparato que no es tuyo, sacalo de tus aparatos antes de irte: la llave puede quedar también en la cuenta de Google de su dueño. Si solo abriste tu Google en una compu ajena, cerrá tu Google en ese navegador. Sacar cerraría también tu celular.", "Anyone who can unlock it can also sign in to your account, even if you signed out. If you set up a device that isn't yours, remove it from your devices before you leave: the key may also stay in its owner's Google account. If you only opened your Google on someone else's computer, sign out of Google in that browser. Remove would also close your phone."],
  ["tmLlaveOtro", "En otro aparato entrás con Google la primera vez. Cuando lo preparás, desde ahí entrás con tu huella, tu cara o tu PIN.", "On another device you sign in with Google the first time. Once you set it up, you sign in there with your fingerprint, face or PIN."],
  ["tmLlaveDatos", "los recibe en ese momento. Guarda solo tu nombre, cifrado, para reconocerte cuando entrás con tu huella, tu cara o tu PIN. El correo, la foto y el identificador no los guarda.", "receives them at that moment. It keeps only your name, encrypted, to recognize you when you sign in with your fingerprint, face or PIN. It doesn't keep the email, the photo or the identifier."],
  ["tmLlaveDatos", "Guarda también, cifrado, el código con que tu navegador sabe qué es tuyo.", "It also keeps, encrypted, the code your browser uses to know what is yours."],
  ["tmLlaveSesion", "Entrar con la huella, la cara o el PIN también vale 30 días, y ahí queda solo tu nombre. Después de cerrar sesión, tu navegador recuerda qué llaves abren, sin tu nombre, para ofrecerte entrar así la próxima vez.", "Signing in with your fingerprint, face or PIN also works for 30 days, and only your name stays there. After you sign out, your browser remembers which keys open, without your name, so it can offer you that way in next time."],
];
const faltaDeLaHuella = (dice: (l: Idioma, k: string) => string): string[] => [
  ...DE_LA_HUELLA.flatMap(([k, es, en]) => [...(dice("es", k).includes(es) ? [] : [`es ${k}`]), ...(dice("en", k).includes(en) ? [] : [`en ${k}`])]),
  // Lo que deja de ser cierto.
  ...(dice("es", "tmLlaveDatos").includes("no guarda ninguno") ? ["es no guarda ninguno"] : []),
  ...(dice("en", "tmLlaveDatos").includes("keeps none of them") ? ["en keeps none"] : []),
  ...(dice("es", "tmQ4B").includes("que no los guarda") ? ["es tmQ4B no los guarda"] : []),
  ...(dice("en", "tmQ4B").includes("which doesn't store them") ? ["en tmQ4B doesn't store them"] : []),
];
/** Si el servicio o el sitio publicado entran con la huella. Una fila que no está o no se entiende cuenta como prendida. */
const huellaPrendidaEn = (toml: string, tabla: string): boolean => !toml.includes('\nHUELLA_ENTRA = "0"') || !/^\| `VITE_HUELLA_ENTRA` \|[^|]*\| `(sin definir|0)` \|/mu.test(tabla);

const A_LA_VISTA = ["tmLlaveA", "tmLlaveB", "tmLlavePerdido", "tmLlaveOtro", "tmLlaveBorraste"];
/** Los que nombran un botón van con su nombre en negrita, así que en el HTML llevan `data-i-html`. */
const CON_UN_BOTON = ["tmLlavePerdido", "tmLlaveBorraste"];
const atributo = (k: string): string => `${CON_UN_BOTON.includes(k) ? "data-i-html" : "data-i"}="${k}"`;
const EN_EL_PLEGADO = ["tmLlaveTopes", "tmLlaveDatos", "tmLlaveGuarda", "tmLlaveCorreo", "tmLlaveSesion", "tmLlaveBorrar"];
const CLAVES = ["tmLlaveT", ...A_LA_VISTA, "tmLlaveMas", ...EN_EL_PLEGADO];
/** Lo que el recuadro dice de los sorteos gratis: llegan por un solo camino por persona. */
const UN_CAMINO = {
  es: "Los sorteos oficiales gratis te llegan por un solo camino, al preparar tu aparato o con tu cuenta de siempre, nunca por los dos.",
  en: "Your free Live draws come through one path only, when you set up your device or with your usual account, never both.",
} as const;
/** Lo que decían los textos cuando los sorteos gratis del aparato eran una sola vez y nunca los de cada mes. */
const SOLO_UNA_VEZ = /para sellar (son|se dan) una sola vez|para sellar, es una sola vez|recibís sorteos oficiales gratis, es una sola vez|to seal (come|are given) only once|to seal, that happens only once|set it up, that happens only once|no cada mes|not every month/u;

/**
 * Las columnas de una tabla de la llave, por su nombre. Se leen del texto del archivo: traerlo acá arrastra los tipos del Worker,
 * que el sitio no tiene.
 */
function columnas(tabla: string, archivo = "tablas-llave.ts"): string[] {
  const crudo = leer(`workers/patrocinio/src/llave/${archivo}`);
  // En `tablas-llave.ts` una tabla va en varios renglones. En las demás, cada texto es una entera.
  const fuente = archivo === "tablas-llave.ts" ? crudo.replace(/",\s*"/gu, " ") : crudo;
  const desde = fuente.indexOf(`CREATE TABLE IF NOT EXISTS ${tabla} (`);
  expect(desde, tabla).toBeGreaterThan(-1);
  const cuerpo = fuente.slice(fuente.indexOf("(", desde) + 1, fuente.indexOf('"', desde)).replace(/PRIMARY KEY \([^)]*\)/u, "").replace(/\)\s*$/u, "");
  return cuerpo
    .split(",")
    .map((c) => c.trim().split(/\s+/u)[0] ?? "")
    .filter((c) => c !== "");
}

describe("los Términos: el recuadro de quien prepara su aparato para sellar", () => {
  it("terminos.html trae el recuadro con el texto en español del diccionario, y lo que importa a la vista", () => {
    const html = leer("terminos.html");
    const recuadro = /<article class="nota" id="sellar-con-tu-aparato">[\s\S]*?<\/article>/u.exec(html)?.[0] ?? "";
    for (const k of CLAVES) expect(recuadro.includes(`${atributo(k)}>${texto("es", k)}</`), k).toBe(true);
    const sinPlegado = recuadro.replace(/<details\b[\s\S]*?<\/details>/gu, "");
    for (const k of A_LA_VISTA) expect(sinPlegado.includes(atributo(k)), k).toBe(true);
    for (const k of EN_EL_PLEGADO) expect(sinPlegado.includes(atributo(k)), k).toBe(false);
  });

  it("con las reglas de escritura: el inglés en ASCII, y sin palabras técnicas más que la marca una vez", () => {
    const tecnicas = /\b(webauthn|contratos?|contracts?|hash(es)?|firma criptogr[aá]fica|smart accounts?|tokens?|servidor(es)?|servers?|blockchain)\b/iu;
    for (const l of IDIOMAS) {
      const todo = CLAVES.map((k) => texto(l, k)).join(" ");
      expect(todo.match(/passkey/giu), l).toHaveLength(1);
      expect(todo, l).not.toMatch(tecnicas);
      expect(todo, l).not.toMatch(/[;«»–—·→]|100\s*%|garantiza|guarantee|imposible|impossible/iu);
    }
    for (const k of CLAVES) expect(texto("en", k), k).toMatch(/^[\x20-\x7e]+$/u);
  });

  it("la huella y la cara se quedan en el aparato: el registro pide el desbloqueo ahí mismo y sin un informe del aparato", () => {
    const o = opcionesDeRegistro({
      rp: { rpId: "tinkazo.app" } as never,
      nombreVisible: "Sorteos de Ana",
      excluir: [],
      desafio: new Uint8Array(32),
      idDeUsuario: new Uint8Array(32),
      tiempoMs: 60_000,
    });
    expect(o.authenticatorSelection?.userVerification).toBe("required");
    expect(o.authenticatorSelection?.authenticatorAttachment).toBe("platform");
    expect(o.attestation).toBe("none");
    expect(texto("es", "tmLlaveA")).toContain("La huella de tu dedo, tu cara y tu PIN nunca salen de tu aparato.");
    expect(texto("en", "tmLlaveA")).toContain("Your fingerprint, face and PIN never leave your device.");
  });

  it("dice lo que guarda el servicio: si una tabla suma una columna, el recuadro tiene que decir lo nuevo en el mismo cambio", () => {
    expect(columnas("personas")).toEqual(["persona", "huella_correo", "creada", "ultimo", "sesion_desde", "bloqueada"]);
    expect(columnas("cuentas_llave")).toEqual([
      "credencial", "cuenta", "persona", "pub", "rp_id", "estado", "etiqueta", "gastada", "hash_interno", "hash_externo", "ledger_nacimiento",
      "sobre", "huella_args", "claves", "ultimo_sello", "creada", "actualizada", "grupo_ip", "perdida_a_mano", "copiada", "guardada_en",
    ]);
    expect(columnas("regalos_unicos")).toEqual(["huella", "camino", "quien", "ref", "creado"]);
    expect(columnas("frenos_ip")).toEqual(["grupo", "dia", "creaciones", "entradas", "regalos"]);
    expect(texto("es", "tmLlaveDatos")).toContain("En su lugar guarda dos códigos, uno de tu identificador y otro de tu correo, hechos con claves nuestras.");
    expect(texto("es", "tmLlaveGuarda")).toContain("cuándo entraste por primera y por última vez");
    expect(texto("es", "tmLlaveGuarda")).toContain(
      "De cada aparato guarda su cuenta, los datos públicos de su llave, si es un celular o una compu, cuándo lo preparaste, cuándo selló por última vez, cuándo se marcó que ya no lo usás y si lo marcamos nosotros.",
    );
    expect(texto("en", "tmLlaveGuarda")).toContain("For each device it keeps its account, the public data of its key,");
    // `copiada` y `guardada_en` se guardan recién con el permiso por horas: hoy no se dice, y lo suma el armado que lo prende.
    for (const l of IDIOMAS) expect(`${texto(l, "tmLlaveGuarda")} ${texto(l, "tmMore4")}`, l).not.toMatch(/administrador de contraseñas|password manager|se copia a tus otros|is copied to your other/u);
    expect(conLoDelPermiso("es", texto("es", "tmLlaveGuarda"))).toContain("También guarda si la llave de cada aparato se copia a tus otros equipos, y con qué administrador de contraseñas.");
    expect(conLoDelPermiso("en", texto("en", "tmLlaveGuarda"))).toContain("It also keeps whether each device's key is copied to your other devices, and by which password manager.");
    expect(texto("es", "tmLlaveGuarda")).toContain("cuenta cuántos aparatos se preparan y cuántas veces se dan los sorteos gratis por día desde una misma conexión, con un código y nunca con tu dirección IP");
    expect(texto("en", "tmLlaveGuarda")).toContain("how many devices are set up and how many times the free draws are given per day from the same connection");
    expect(texto("en", "tmLlaveDatos")).toContain("Instead it keeps two codes, one for your identifier and one for your email");
    expect(texto("en", "tmLlaveGuarda")).toContain("when you signed in for the first and the last time");
  });

  it("si el permiso por horas se prendió alguna vez, al apagarlo los Términos siguen diciendo lo que el servicio guarda de cada uno", () => {
    // El cambio que lo prende deja anotado que ya se prendió, y eso no vuelve atrás.
    if (permisoPrendidoEn(leer(TABLA_DE_BANDERAS))) expect(SE_PRENDIO_ALGUNA_VEZ).toBe(true);
    const pagina = leer("terminos.html");
    const apagada = conElPermisoEnLaPagina({}, pagina, true);
    const textos = { es: { ...T.es }, en: { ...T.en } } as Record<Idioma, Record<string, unknown>>;
    ponerElPermisoEnLosTextos({}, textos, true);
    expect(textos.es.tmLlaveGuarda).toContain("De cada permiso para todo el evento guarda la hora, la cuenta y lo que se mandó para abrirlo.");
    expect(textos.en.tmLlaveGuarda).toContain("For each permission for the whole event it keeps the time, the account and what was sent to open it.");
    expect(apagada).toContain(`${atributo("tmLlaveGuarda")}>${String(textos.es.tmLlaveGuarda)}</`);
    expect(textos.es.tmLlaveGuarda).toContain("También guarda si la llave de cada aparato se copia a tus otros equipos");
    // La fecha no retrocede: el día en que se sumó sigue ahí, con lo que se sumó.
    for (const l of IDIOMAS) expect(String(textos[l].tmMore4), l).toMatch(conSuDia(l));
    expect(apagada).toContain(`${atributo("tmMore4")}>${String(textos.es.tmMore4)}</`);
    // De cómo se usa ya no cuenta nada: todo lo demás queda igual.
    const sinEsos = { tmLlaveGuarda: "", tmMore4: "" };
    for (const l of IDIOMAS) expect({ ...textos[l], ...sinEsos }).toEqual({ ...T[l], ...sinEsos });
    expect(apagada.replace(String(textos.es.tmLlaveGuarda), texto("es", "tmLlaveGuarda")).replace(String(textos.es.tmMore4), texto("es", "tmMore4"))).toBe(pagina);
  });

  it("el permiso por horas no se prende en el sitio sin que los Términos digan qué queda en el navegador, cuánto dura y qué se guarda", () => {
    const tabla = leer(TABLA_DE_BANDERAS);
    // Con la bandera, el armado los pone en los dos idiomas y en la página (`src/permiso-en-terminos.ts`). Sin ella, no dicen nada.
    expect(faltaDelPermiso((l, k) => conLoDelPermiso(l, texto(l, k)))).toEqual([]);
    expect(faltaDelPermiso(texto)).toHaveLength(16);
    // La guarda frena de verdad: con los textos de antes del permiso no pasa.
    const deAntes = (l: Idioma, k: string): string => (k !== "tmLlaveSesion" ? "" : l === "es" ? "Sellar no la necesita." : "Sealing doesn't need it.");
    expect(faltaDelPermiso(deAntes)).toHaveLength(16);
    const pagina = leer("terminos.html");
    for (const apagado of [{}, { VITE_PERMISO: "0" }]) expect(conElPermisoEnLaPagina(apagado, pagina, false)).toBe(pagina);
    const prendida = conElPermisoEnLaPagina({ VITE_PERMISO: "1" }, pagina);
    const textos = { es: { ...T.es }, en: { ...T.en } } as Record<Idioma, Record<string, unknown>>;
    ponerElPermisoEnLosTextos({}, textos, false);
    expect(textos).toEqual({ es: { ...T.es }, en: { ...T.en } });
    // Con su día, y una sola vez aunque se aplique dos. La frase sigue siendo una que el armado sabe leer: el gratis por mes se acomoda.
    expect(prendida.match(/Vigentes desde el/gu)).toHaveLength(1);
    expect(prendida).toMatch(conSuDia("es"));
    expect(conLoDelPermiso("en", texto("en", "tmMore4"))).toMatch(conSuDia("en"));
    expect(conGratisMes(prendida, "es", 5)).toMatch(conSuDia("es"));
    // Cerrar la página no corta nada: el texto no puede dar a entender que sí.
    for (const l of IDIOMAS) expect(conLoDelPermiso(l, texto(l, "tmLlavePerdido")), l).not.toMatch(/quedó abierto|left open/u);
    for (const vez of [1, 2]) {
      ponerElPermisoEnLosTextos({ VITE_PERMISO: "1" }, textos);
      for (const k of CLAVES_DEL_PERMISO) {
        expect(prendida.includes(`${atributo(k)}>${String(textos.es[k])}</`), `${k} ${vez}`).toBe(true);
        for (const l of IDIOMAS) expect(String(textos[l][k]), k).not.toMatch(/[;«»–—·→]/u);
        expect(String(textos.en[k]), k).toMatch(/^[\x20-\x7e]+$/u);
      }
    }
    const fila = tabla.split("\n").find((l) => l.startsWith("| `VITE_PERMISO` |")) ?? "";
    expect(permisoPrendidoEn(tabla.replace(fila, fila.replace("`sin definir`", "`1`")))).toBe(true);
  });

  it("la fecha de arriba es siempre la de lo último que se sumó: el permiso va en el lugar de su día, se arme antes o después que lo demás", () => {
    // Algo que se suma después del permiso, y algo de antes de casi todo lo de hoy.
    for (const fecha of ["2030-01-15", "2026-11-20"])
      for (const l of IDIOMAS) {
        const hoy = texto(l, "tmMore4");
        const final = conLoDelPermiso(l, conGratisMes(hoy, l, 5, fecha));
        const dias = diasDeLaFecha(l, final);
        expect(dias, l).toEqual([...dias].sort().reverse());
        // No se pierde nada de lo que ya decía.
        expect(dias).toHaveLength(diasDeLaFecha(l, hoy).length + 2);
        expect(final).toMatch(conSuDia(l));
        expect(conGratisMes(conLoDelPermiso(l, hoy), l, 5, fecha)).toBe(final);
        // Ya apagado, lo que se guardó sigue en el mismo lugar.
        expect(conLoGuardado(l, conGratisMes(hoy, l, 5, fecha))).toBe(final);
      }
  });

  it("entrar con el correo y un código no se prende sin que los Términos digan qué se manda, qué se guarda y qué queda en el navegador", () => {
    const toml = leer("workers/patrocinio/wrangler.toml");
    if (correoPropioPrendidoEn(toml)) expect(faltaDelCorreoPropio(texto)).toEqual([]);
    // La guarda frena de verdad: con los textos de hoy no pasa, y con los dos valores que lo prenden se entera.
    expect(faltaDelCorreoPropio(() => "")).toHaveLength(12);
    if (!correoPropioPrendidoEn(toml)) expect(faltaDelCorreoPropio(texto).length).toBeGreaterThan(0);
    expect(toml).toContain('CORREO_PROPIO = "0"');
    for (const valor of ["1", "cuentas"]) expect(correoPropioPrendidoEn(toml.replace('CORREO_PROPIO = "0"', `CORREO_PROPIO = "${valor}"`)), valor).toBe(true);
  });

  it("entrar con la huella no se prende, ni en el servicio ni en el sitio, sin que los Términos digan qué se guarda y quién puede entrar", () => {
    const toml = leer("workers/patrocinio/wrangler.toml").replace(/\r\n/gu, "\n");
    const tabla = leer(TABLA_DE_BANDERAS);
    if (huellaPrendidaEn(toml, tabla)) expect(faltaDeLaHuella(texto)).toEqual([]);
    expect(columnas("quien_entra", "quien-entra.ts")).toEqual(["persona", "quien", "cuando"]);
    // La guarda frena de verdad: con los textos de antes no pasa, y se entera de las dos maneras de prenderla.
    expect(faltaDeLaHuella((l) => (l === "es" ? "no guarda ninguno" : "keeps none of them"))).toHaveLength(DE_LA_HUELLA.length * 2 + 2);
    // Hoy los dos lugares que lo dicen de otra manera están en la lista de lo que falta.
    if (!huellaPrendidaEn(toml, tabla)) expect(faltaDeLaHuella(texto)).toEqual(expect.arrayContaining(["es tmQ4B", "en tmQ4B", "es tmQ4B no los guarda", "en tmQ4B doesn't store them", "es no guarda ninguno", "en keeps none"]));
    const apagado: [string, string] = ['\nHUELLA_ENTRA = "0"\n', "| `VITE_HUELLA_ENTRA` | apagada | `sin definir` | algo |"];
    expect(huellaPrendidaEn(...apagado)).toBe(false);
    expect(huellaPrendidaEn(apagado[0].replace("0", "1"), apagado[1])).toBe(true);
    for (const valor of ["definida", "1"]) expect(huellaPrendidaEn(apagado[0], apagado[1].replace("sin definir", valor)), valor).toBe(true);
    expect(huellaPrendidaEn(apagado[0], "")).toBe(true);
    for (const [k, , en] of DE_LA_HUELLA) expect(en, k).toMatch(/^[\x20-\x7e]+$/u);
    for (const [k, es] of DE_LA_HUELLA) expect(es, k).not.toMatch(/[;«»–—·→]/u);
  });

  it("lo que guarda entrar con el correo está nombrado, tabla por tabla, en los pasos para prenderlo: una nueva o una columna más se dice en el mismo cambio", () => {
    const tablas: Record<string, string[]> = {};
    for (const archivo of ["codigo-por-correo.ts", "formas-de-entrar.ts", "cuentas-de-correo.ts"]) {
      for (const [, tabla = ""] of leer(`workers/patrocinio/src/llave/${archivo}`).matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(/gu)) tablas[tabla] = columnas(tabla, archivo);
    }
    expect(tablas).toEqual({
      codigos_de_correo: ["id", "huella", "ventana", "para", "resumen", "buzon", "grupo", "creado", "vence", "intentos", "usado", "no_salio"],
      frenos_de_correo: ["clave", "dia", "van"],
      formas_de_entrar: ["forma", "persona", "sujeto", "creado"],
      formas_sueltas: ["forma", "persona", "creado"],
      cuentas_de_correo: ["persona", "buzon", "dominio", "creado", "regalo"],
      cuentas_miradas: ["usuario", "creado"],
    });
    const paso = leer("workers/patrocinio/README.md").split("\n").find((l) => l.startsWith("  3. Mandarse un código")) ?? "";
    for (const tabla of Object.keys(tablas)) expect(paso, tabla).toContain(`\`${tabla}\``);
    expect(leer("workers/patrocinio/src/llave/codigo-por-correo.ts")).toContain("export const MARCA_VIVE_MS = 90 * DIA_MS;");
  });

  it("los plazos son los del código: 30 días la confirmación, 35 días el registro de los sellos, y los topes de aparatos", () => {
    expect(SESION_MS).toBe(30 * 24 * 3_600_000);
    expect(leer("workers/patrocinio/src/llave/sellar.ts")).toContain("export const PURGA_SELLOS_MS = 35 * DIA_MS;");
    expect(leer("workers/patrocinio/src/llave/personas.ts")).toContain("export const CREAR_POR_DIA = 2;");
    expect(leer("workers/patrocinio/src/llave/personas.ts")).toContain("export const CREAR_POR_30_DIAS = 3;");
    expect(texto("es", "tmLlaveSesion")).toContain("vale 30 días en el aparato donde la hiciste. Se borra cuando cerrás sesión o, ya vencida, cuando volvés a la herramienta");
    expect(texto("en", "tmLlaveSesion")).toContain("works for 30 days on the device where you did it. It's cleared when you sign out or, once expired, when you come back to the tool");
    // Las cuentas de antes (18-dic): qué se guarda para reconocerlas, y que el correo no.
    expect(texto("es", "tmLlaveDatos")).toContain("guardamos cuál es: el identificador que le da Pollar y su dirección pública");
    expect(texto("en", "tmLlaveDatos")).toContain("keep which one it is: the identifier Pollar gives it and its public address");
    expect(texto("es", "tmLlaveBorrar")).toContain("se borra de nuestro servicio a los 35 días");
    expect(texto("en", "tmLlaveBorrar")).toContain("is deleted from our service after 35 days");
    expect(leer("workers/patrocinio/src/llave/personas.ts")).toContain("export const MAX_ACTIVAS = 4;");
    expect(texto("es", "tmLlaveTopes")).toContain("Podés preparar dos aparatos por día y 3 cada 30 días, o alguno más si marcaste uno que ya no usás. Podés tener hasta 4 a la vez.");
    expect(texto("en", "tmLlaveTopes")).toContain("You can set up two devices a day and 3 every 30 days, or a few more if you marked one you don't use anymore. You can have up to 4 at a time.");
    // Entre las 4 cuentan solo las activas y las que se están creando: una perdida deja su lugar, y la marca la persona o quien
    // opera. El perdido y el que quedó sin los datos del navegador lo ocupan hasta que se marcan. Se lee del texto: traer el
    // archivo acá arrastra los tipos del Worker.
    expect(leer("workers/patrocinio/src/llave/personas.ts")).toContain('const activas = filas.filter((f) => f.estado === "creando" || f.estado === "activa").length;');
    expect(texto("es", "tmLlaveTopes")).toContain("los que quedaron sin los datos del navegador, hasta que los marcás o nos escribís para que los marquemos.");
    expect(texto("en", "tmLlaveTopes")).toContain("devices whose browser data was cleared, until you mark them or write to us so we mark them.");
    expect(texto("es", "tmLlaveBorraste")).toContain("hay que preparar el aparato de nuevo, con las mismas condiciones que otro aparato. Se crea otra llave con otra cuenta, y ocupa un lugar más");
    expect(texto("en", "tmLlaveBorraste")).toContain("under the same conditions as another device");
  });

  it("el código de la cuenta de Google de un aparato a medias no tiene un plazo: pasada su semana sigue en el navegador, y el texto no promete uno", () => {
    const datos = new Map<string, string>();
    const almacen: AlmacenLocal = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
    const DIA = 24 * 3_600_000;
    const inicio = Date.UTC(2026, 11, 1);
    const sujeto = "a".repeat(64);
    guardarCreacion(
      "mainnet",
      { credentialId: aBase64url(new Uint8Array(20).fill(9)), publicKey: aBase64url(p256.getPublicKey(new Uint8Array(32).fill(7), false)), etiqueta: "celular", clientDataJSON: aBase64url(new Uint8Array(20).fill(3)), authenticatorData: aBase64url(new Uint8Array(37).fill(5)), hora: inicio, sujeto },
      almacen,
    );
    expect(datos.get(claveDe("mainnet", "creacion"))).toContain(sujeto);
    // Medio día después de vencer, al volver a prepararlo, el código pasa a otra anotación con la hora de ese momento.
    expect(creacionGuardada("mainnet", almacen, inicio + VIDA_DE_LA_CREACION_MS + DIA / 2)).toBeNull();
    expect(huerfanaAnotada("mainnet", almacen, inicio + 10 * DIA, sujeto)?.sujeto).toBe(sujeto);
    expect([...datos.values()].join(" ")).toContain(sujeto);
    expect(texto("es", "tmLlaveSesion")).toContain("queda también un código de tu cuenta de Google, hasta que lo prepares de nuevo o borres los datos del navegador.");
    expect(texto("en", "tmLlaveSesion")).toContain("it also keeps a code for your Google account until you set it up again or clear your browser's data.");
    for (const l of IDIOMAS) expect(texto(l, "tmLlaveSesion"), l).not.toMatch(/7 d[ií]as|7 days/u);
  });

  it("no promete un borrado que el servicio no hace: hoy no hay una ruta que borre a una persona", () => {
    for (const archivo of ["personas.ts", "rutas-identidad.ts", "index-llave.ts", "crear.ts", "sellar.ts"]) {
      expect(leer(`workers/patrocinio/src/llave/${archivo}`).includes("DELETE FROM personas"), archivo).toBe(false);
    }
    expect(texto("es", "tmLlaveBorrar")).toContain("El sitio todavía no tiene un botón para borrar lo tuyo.");
    expect(texto("es", "tmLlaveBorrar")).toContain("escribinos a hola@tinkazo.app desde el correo de tu cuenta de Google y te decimos qué podemos borrar");
    expect(texto("en", "tmLlaveBorrar")).toContain("The site doesn't have a button to delete your data yet.");
  });

  it("nombra el botón del panel como se lee en el panel, en los dos idiomas", () => {
    // Se lee del texto: traer esa pantalla acá arrastra la página entera.
    const historia = leer("src/ui/llave-historia.ts");
    const buscarlo = { es: "Buscarlo", en: "Find it" };
    for (const l of IDIOMAS) {
      expect(historia).toContain(`  boton: "${buscarlo[l]}",`);
      expect(texto(l, "tmLlavePerdido"), l).toContain(`<strong>${textoDeLaLlave("llYaNoUso", l)}</strong>`);
      expect(texto(l, "tmLlaveBorraste"), l).toContain(`<strong>${buscarlo[l]}</strong>`);
    }
  });

  it("otro aparato se ofrece preparar mientras la persona no activó su cuenta de siempre ni selló con ella", () => {
    const nuevo: DatosDelCamino = {
      redDeLaLlave: "mainnet",
      seOfreceAca: true,
      redDeLaPagina: "mainnet",
      ingreso: "google",
      cuentaEnEsteAparato: false,
      aparato: { enApp: false, puedeSellar: true } as DatosDelCamino["aparato"],
      cuentaDelProveedorActiva: false,
      yaSello: false,
      ahoraNo: false,
    };
    expect(caminoDeSello(nuevo)).toBe("pedir-aparato");
    expect(caminoDeSello({ ...nuevo, cuentaDelProveedorActiva: true })).toBe("proveedor");
    expect(caminoDeSello({ ...nuevo, yaSello: true })).toBe("proveedor");
    // Con el portero que junta los sorteos de la persona y los de su cuenta de siempre (#570), la llave se le ofrece también a quien
    // ya la usa (en Tu cuenta, no en el toque), y el texto dice que entonces sus sorteos se juntan. Sin ese aviso, como antes.
    expect(seOfreceEnTuCuenta({ ...nuevo, cuentaDelProveedorActiva: true, bolsaUnica: true })).toBe(true);
    expect(seOfreceEnTuCuenta({ ...nuevo, yaSello: true, bolsaUnica: true })).toBe(true);
    expect(seOfreceEnTuCuenta({ ...nuevo, yaSello: true })).toBe(false);
    expect(texto("es", "tmLlaveOtro")).toContain("Si ya usabas tu cuenta de siempre y el sitio igual te ofrece prepararlo, es porque ya podemos juntar tus sorteos");
    for (const l of IDIOMAS) expect(texto(l, "tmLlaveOtro"), l).not.toMatch(/No lo ofrece si ya activaste|It doesn't if you already activated/u);
    // Ya selló quien selló con la cuenta del proveedor: lo que trajo Buscarlo de otro aparato preparado no cuenta, así que el
    // texto no pide prepararlo antes de buscarlos. El día que vuelvan a contar, la frase vuelve en el mismo cambio.
    expect(leer("src/ui/llave-sello.ts")).toContain("historia.historyOf(quien).some(selladaConElProveedor)");
    expect(leer("src/ui/llave-sello.ts")).toContain("!e.sinSello && !filaDeLaLlave(e)");
    for (const l of IDIOMAS) expect(texto(l, "tmLlaveOtro"), l).not.toMatch(/Buscarlo|Find it/u);
    expect(texto("en", "tmLlaveOtro")).toContain("If you already used your usual account and the site still offers to set it up, it's because we can now bring your draws together");
  });

  it("si no podés entrar, lo marca quien opera: la ruta existe, pide la clave de operar, y el texto lo dice", () => {
    const admin = leer("workers/patrocinio/src/admin.ts");
    expect(alguienLoMarca(admin)).toBe(true);
    expect(admin).toContain('"/v1/admin/llave/perdida": { clave: "operar", metodos: { POST: "llave-perdida" }, soloConLlave: true },');
    // Solo marca la cuenta si el correo desde el que escribió es el de su dueña: por eso el texto pide escribir desde ese.
    expect(leer("workers/patrocinio/src/llave/perdida-a-mano.ts")).toContain('if (resultado === "otro-correo" || resultado === "creando") return r(409, { motivo: resultado });');
    expect(texto("es", "tmLlavePerdido")).toContain(
      "Si no ves esa línea o no podés entrar, escribinos a hola@tinkazo.app desde el correo de tu cuenta de Google y lo marcamos por vos.",
    );
    expect(texto("en", "tmLlavePerdido")).toContain(
      "If you don't see that line or can't sign in, write to us at hola@tinkazo.app from the email of your Google account and we'll mark it for you.",
    );
  });

  it("el correo de aviso no se prende mientras prometa marcar un aparato que nadie puede marcar por la persona", () => {
    const toml = leer("workers/patrocinio/wrangler.toml");
    const admin = leer("workers/patrocinio/src/admin.ts");
    const correo = leer("workers/patrocinio/src/llave/aviso-correo.ts");
    expect(prometeSinPoder(toml, admin, correo)).toBe(false);
    // Lo que hay hoy: el correo lo promete y la ruta lo hace.
    expect(loPromete(correo)).toBe(true);
    // Si la ruta se fuera con el aviso prendido, falla. Sin la ruta y con el aviso apagado, o sin la promesa, pasa.
    const sinRuta = admin.replaceAll("/v1/admin/llave/perdida", "/v1/admin/llave/otra");
    const prendido = `${toml}\n[env.mainnet.vars]\nLLAVE_AVISO_CORREO = "1"\n`;
    expect(variablesDelPorteroEnElToml(prendido, ["LLAVE_AVISO_CORREO"]).LLAVE_AVISO_CORREO).toBe("1");
    expect(prometeSinPoder(prendido, sinRuta, correo)).toBe(true);
    expect(prometeSinPoder(prendido, admin, correo)).toBe(false);
    expect(prometeSinPoder(prendido, sinRuta, correo.replace(/marcar ese aparato como perdido|mark that device as lost/giu, "revisarlo"))).toBe(false);
  });

  it("el correo de aviso se promete solo con el aviso prendido en el archivo del portero: apagado, el texto dice que no se manda", () => {
    const prendido = variablesDelPorteroEnElToml(leer("workers/patrocinio/wrangler.toml"), ["LLAVE_AVISO_CORREO"]).LLAVE_AVISO_CORREO === "1";
    const AFIRMA = { es: /(?<!no )te mandamos un correo/u, en: /(?<!don't )send you an email/u } as const;
    const NIEGA = { es: /no te mandamos un correo/u, en: /don't send you an email/u } as const;
    for (const l of IDIOMAS) {
      expect(AFIRMA[l].test(texto(l, "tmLlaveCorreo")), l).toBe(prendido);
      expect(NIEGA[l].test(texto(l, "tmLlaveCorreo")), l).toBe(!prendido);
    }
    // El día que se prenda, el texto vuelve a afirmarlo en el mismo cambio: esta prueba falla hasta entonces.
    expect(leer("terminos.html")).toContain(`data-i="tmLlaveCorreo">${texto("es", "tmLlaveCorreo")}<`);
  });

  it("los sorteos gratis llegan por un solo camino, el aparato o la cuenta de siempre, y ningún texto dice que los del aparato son una sola vez", () => {
    // El camino de siempre no le da a un correo que ya tomó la llave: un solo camino por persona.
    expect(leer("workers/patrocinio/src/altas.ts")).toContain('return f !== undefined && !(f.camino === "proveedor" && f.quien === usuario);');
    expect(texto("es", "tmLlaveB")).toContain(UN_CAMINO.es);
    expect(texto("en", "tmLlaveB")).toContain(UN_CAMINO.en);
    // Sin el gratis por mes no dice nada de cada mes: el regalo es uno por persona, por cualquiera de los dos caminos.
    for (const l of IDIOMAS) expect(texto(l, "tmLlaveB"), l).not.toMatch(/cada mes|each month|every month/u);
    for (const pagina of ["terminos.html"]) expect(leer(pagina), pagina).toContain(`data-i="tmLlaveB">${texto("es", "tmLlaveB")}<`);
    for (const k of ["faq3a", "cfCostoB", "rulF3B", "prNote", "prNoteComision", "nextBody", "tmPatrocinio"]) {
      for (const l of IDIOMAS) {
        for (const de of [texto(l, k), String(TEXTOS_MODO_OFICIAL[l][k] ?? "")]) {
          for (const t of [de, conGratisMes(de, l, 5)]) expect(t, `${l} ${k}`).not.toMatch(SOLO_UNA_VEZ);
        }
        expect(texto(l, k), `${l} ${k}`).not.toBe("");
      }
    }
    for (const l of IDIOMAS) expect(conGratisMes(texto(l, "tmLlaveB"), l, 5), l).not.toMatch(SOLO_UNA_VEZ);
    for (const pagina of ["index.html", "como-funciona.html", "ruleta-de-nombres.html", "precios.html", "terminos.html"]) {
      expect(leer(pagina), pagina).not.toMatch(SOLO_UNA_VEZ);
      expect(conGratisMes(leer(pagina), "es", 5), pagina).not.toMatch(SOLO_UNA_VEZ);
    }
  });

  it("con el gratis de cada mes, quien preparó su aparato pide los de cada mes por ese camino, con un botón", () => {
    const mes = (l: Idioma): string => conGratisMes(texto(l, "tmLlaveB"), l, 5);
    expect(mes("es")).toContain(`${UN_CAMINO.es.replace(/\.$/u, "")}, y los de cada mes los pedís por ese mismo camino, con un botón, mientras haya lugar.`);
    expect(mes("en")).toContain(`${UN_CAMINO.en.replace(/\.$/u, "")}, and you ask for the monthly ones that same way, with a button, while there's room.`);
    expect(conGratisMes(leer("terminos.html"), "es", 5)).toContain(`data-i="tmLlaveB">${mes("es")}<`);
    for (const l of IDIOMAS) expect(mes(l), l).not.toMatch(/tampoco con tu cuenta de siempre|not even with your usual account|no recibís los de cada mes|don't get the monthly/u);
  });

  it("con el gratis de cada mes, ningún texto dice que los sorteos gratis no se dan dos veces, ni que el freno de la conexión cuenta los de cada mes", () => {
    // Con el gratis por mes la misma persona los recibe cada mes: lo que se evita es darlos dos veces en el mismo mes.
    const DOS_VECES = /dos veces (a la misma persona|los sorteos gratis)|twice to the same person|free draws twice\b(?! in the same month)/u;
    // Las renovaciones no gastan el freno de la conexión: solo los primeros (`Personas.darRegalo`).
    expect(leer("workers/patrocinio/src/llave/personas.ts")).toContain("if (p.conexion && !r.renovado) {");
    const FRENO_DE_TODOS = /cuántas veces se dan los sorteos gratis|how many times the free draws are given/u;
    for (const l of IDIOMAS) {
      for (const k of ["tmMore1", "tmLlaveDatos", "tmLlaveGuarda"]) {
        for (const de of [texto(l, k), String(TEXTOS_MODO_OFICIAL[l][k] ?? "")]) {
          const t = conGratisMes(de, l, 5);
          expect(t, `${l} ${k}`).not.toMatch(DOS_VECES);
          expect(t, `${l} ${k}`).not.toMatch(FRENO_DE_TODOS);
          expect(conGratisMes(t, l, 5), `${l} ${k} dos veces`).toBe(t);
        }
      }
    }
    expect(conGratisMes(leer("terminos.html"), "es", 5)).not.toMatch(DOS_VECES);
    expect(conGratisMes(leer("terminos.html"), "es", 5)).not.toMatch(FRENO_DE_TODOS);
    // Sin el gratis por mes los textos siguen diciendo que no se dan dos veces.
    expect(String(TEXTOS_MODO_OFICIAL.es.tmMore1)).toMatch(DOS_VECES);
    expect(texto("en", "tmLlaveDatos")).toMatch(DOS_VECES);
  });

  it("los sorteos que quedan se usan desde un aparato preparado; reconocida la cuenta de siempre, también con ella, y los gratis de cada mes se dan una sola vez entre las dos", () => {
    for (const l of IDIOMAS) expect(texto(l, "tmLlaveOtro"), l).not.toMatch(/se usan solo desde un aparato preparado|only work from a device you set up/u);
    expect(texto("es", "tmLlaveOtro")).toContain("Si preparaste un aparato, los sorteos oficiales que te quedan siguen con tu cuenta de Google y se usan desde los aparatos que prepares con ella.");
    expect(texto("es", "tmLlaveOtro")).toContain("si reconocemos esa cuenta como tuya, por el mismo correo, los que te quedan se usan con tu aparato y con esa cuenta, y los gratis de cada mes se dan una sola vez entre las dos cuentas. Si no, los de cada una se quedan en esa.");
    expect(texto("en", "tmLlaveOtro")).toContain("If you set up a device, the Live draws you have left stay with your Google account and work from the devices you set up with it.");
    expect(texto("en", "tmLlaveOtro")).toContain("if we recognize that account as yours, by the same email, the ones you have left work with your device and with that account, and each month's free ones are given only once between the two accounts. If not, each account keeps its own.");
    // Lo que dice el texto es lo que hace el portero: el sello con la llave lee también la bolsa de la cuenta de siempre unida.
    expect(leer("workers/patrocinio/src/cupos.ts")).toContain("const [donde, enlaces] = this.dondeDeLaBolsa(persona, null);");
    expect(leer("terminos.html")).toContain(`data-i="tmLlaveOtro">${texto("es", "tmLlaveOtro")}<`);
  });

  it("la llave lleva el primer nombre de la persona entre las contraseñas del aparato, y el texto lo dice", () => {
    expect(nombreVisible("es", "Ana Flores")).toBe("Sorteos de Ana");
    expect(texto("es", "tmLlaveSesion")).toContain("con tu primer nombre para que la reconozcas");
    expect(texto("en", "tmLlaveSesion")).toContain("with your first name so you can recognize it");
  });

  it("lo que se borra a los 35 días también va en el exporte: el texto dice que puede seguir en las copias", () => {
    expect(leer("workers/patrocinio/src/llave/tablas-llave.ts")).toContain('["sellos_llave", "SELECT * FROM sellos_llave ORDER BY creado, cuenta, nonce"]');
    expect(texto("es", "tmLlaveBorrar")).toContain("Todo puede seguir en nuestras copias de respaldo, también lo borrado.");
    expect(texto("en", "tmLlaveBorrar")).toContain("All of it may still be in our backups, including what was deleted.");
  });
});

describe("el aviso al preparar un aparato en el modelo de amenazas", () => {
  const toml = leer("workers/patrocinio/wrangler.toml");
  const avisoActivo = (config: string): boolean => variablesDelPorteroEnElToml(config, ["LLAVE_AVISO_CORREO"]).LLAVE_AVISO_CORREO === "1";

  it.each([
    ["docs/amenazas.md", "| Sellar con el aparato de otra persona", "El aviso por correo está apagado.", "menos sorteos disponibles"],
    ["docs/threat-model.en.md", "**Sealing with the organizer's device.", "Email alerts are off.", "fewer draws left"],
  ])("%s dice si hay aviso y qué puede notar la persona", (ruta, inicio, apagado, señal) => {
    const fila = leer(ruta).split("\n").find((linea) => linea.startsWith(inicio)) ?? "";
    const coincide = (config: string): boolean => fila.includes(apagado) === !avisoActivo(config);
    expect(coincide(toml), `Revisar ${ruta} al cambiar LLAVE_AVISO_CORREO`).toBe(true);
    expect(fila).toContain(señal);
    // Prender el interruptor no basta para prometer el envío con la sesión del sitio.
    const prendido = toml.replace('LLAVE_AVISO_CORREO = "0"', 'LLAVE_AVISO_CORREO = "1"');
    expect(coincide(prendido), "Revisar el envío con sesión y actualizar el modelo en ambos idiomas").toBe(false);
  });
});

describe("lo demás que dice el sitio de quién guarda tu llave", () => {
  it("la nota de los servicios y la tabla de Cómo funciona cuentan el aparato preparado, y remiten al recuadro por su título", () => {
    for (const l of IDIOMAS) expect(TEXTOS_MODO_OFICIAL[l].tmMore1, l).toContain(texto(l, "tmLlaveT"));
    expect(TEXTOS_MODO_OFICIAL.es.cfG4b).toContain("Si preparaste tu celular o tu compu para sellar, la llave de esos sellos queda entre las contraseñas de ese aparato.");
    expect(TEXTOS_MODO_OFICIAL.en.cfG4b).toContain("If you set up your phone or computer to seal, the key for those seals stays among that device's passwords.");
    expect(TEXTOS_MODO_OFICIAL.es.tmQ4B).toContain("Si sellás con un aparato que preparaste, es la de ese aparato.");
  });

  it("Mis sorteos no promete que lo sellado con otro aparato llega solo: nombra Buscarlo", () => {
    expect(texto("es", "histWhy")).toContain("Si los sellaste con otro aparato preparado, tocá Buscarlo.");
    expect(texto("en", "histWhy")).toContain("If you sealed them with another device you set up, tap Find it.");
    expect(texto("es", "cfGuardaB")).not.toContain("lo ves desde cualquier equipo");
  });

  it("las páginas traen en el HTML los textos que cambiaron", () => {
    expect(leer("index.html").includes(`data-i="histWhy">${texto("es", "histWhy")}<`)).toBe(true);
    expect(leer("seguridad.html").includes(texto("es", "sgOpenD"))).toBe(true);
    expect(leer("como-funciona.html").includes(`data-i="cfGuardaB">${texto("es", "cfGuardaB")}<`)).toBe(true);
    expect(leer("index.html").includes(`data-i="histNoAcct">${texto("es", "histNoAcct")}<`)).toBe(true);
    expect(leer("como-funciona.html").includes(`data-i="cfG2b">${texto("es", "cfG2b")}<`)).toBe(true);
  });
});
