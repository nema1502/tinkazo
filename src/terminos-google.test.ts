import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { VIDA_CAMPANA_MS } from "../workers/sala/src/campana";
import { codigosDeEntrega, lineaDePersona } from "../workers/sala/src/linea-persona";
import { crearTablaDePerfiles, guardarPerfil } from "../workers/sala/src/perfiles";
import type { Ejecutar, ValorSql } from "../workers/sala/src/registro";
import { SIN_CUENTA, VIDA_MEMORIA_MS, VIDA_MEMORIA_PERSONA_MS, guardarMemoria, leerMemoria } from "./campana/memoria";
import { TEXTOS_DEL_PERFIL } from "./campana/textos-perfil";
import { T } from "./i18n";
import { TEXTOS_MODO_OFICIAL } from "./i18n-modo-oficial";

/**
 * Los Términos de quien se anota con su cuenta de Google. Cuando la sala y el sitio tienen prendido guardar el perfil, Tinkazo
 * guarda el correo, el nombre y la foto de esa persona: el recuadro lo dice, y la nota de los servicios deja de decir que no
 * hay ninguna base de participantes. Lo que el recuadro afirma y se puede comprobar contra el código se comprueba acá: si la
 * tabla de perfiles suma una columna, o la sala cambia lo que vive, esta prueba falla hasta que el texto lo diga.
 */

const IDIOMAS = ["es", "en"] as const;
const texto = (idioma: (typeof IDIOMAS)[number], clave: string): string => String(T[idioma][clave] ?? "");
const leer = (ruta: string): string => readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8");

/** Un almacenamiento del navegador de mentira, en memoria. */
function almacenDePrueba(): Storage {
  const datos = new Map<string, string>();
  return {
    getItem: (clave) => datos.get(clave) ?? null,
    setItem: (clave, valor) => void datos.set(clave, valor),
    removeItem: (clave) => void datos.delete(clave),
    clear: () => datos.clear(),
    key: (i) => [...datos.keys()][i] ?? null,
    get length() {
      return datos.size;
    },
  };
}

const INICIO_ES =
  "No hay publicidad ni rastreadores que te sigan de un sitio a otro. En un sorteo común, la lista y los nombres que viajan cifrados con la " +
  "clave del enlace no quedan en ninguna base que podamos leer. Si te anotás con tu cuenta de Google y la pantalla lo dice, guardamos " +
  "tu correo, tu nombre y tu foto, como cuenta el recuadro Si te anotás con tu cuenta de Google, más arriba. Si entrás con Google o con tu correo para organizar, guardamos tu nombre y tu correo, como cuenta ese otro recuadro.";
const INICIO_EN =
  "No ads and no trackers that follow you from site to site. In a regular draw, the list and the names that travel encrypted with the link's key " +
  "are not kept in any database we can read. If you sign up with your Google account and the screen says so, we keep your email, name " +
  "and photo, as the box If you sign up with your Google account above explains. If you sign in with Google or with your email to run draws, we keep your name and email, as that other box explains.";

describe("los Términos: el recuadro de quien se anota con su cuenta de Google", () => {
  it("tiene su título y su texto en los dos idiomas", () => {
    expect(texto("es", "tmGoogleT")).toBe("Si te anotás con tu cuenta de Google");
    expect(texto("en", "tmGoogleT")).toBe("If you sign up with your Google account");
    for (const idioma of IDIOMAS) expect(texto(idioma, "tmGoogleB").length, idioma).toBeGreaterThan(600);
  });

  it("terminos.html lo trae justo debajo de Lo que se guarda en una campaña, con su id y el texto en español del diccionario", () => {
    const html = leer("terminos.html");
    const hallazgo =
      /<article class="nota" id="campana-datos">[\s\S]*?<\/article>\s*<article class="nota" id="campana-google">\s*<h3 data-i="tmGoogleT">([^<]*)<\/h3>\s*<p data-i="tmGoogleB">([^<]*)<\/p>\s*<\/article>/u.exec(
        html,
      );
    expect(hallazgo).not.toBeNull();
    expect(hallazgo?.[1]).toBe(texto("es", "tmGoogleT"));
    expect(hallazgo?.[2]).toBe(texto("es", "tmGoogleB"));
    // A la vista siempre: ni dentro de lo que depende de una bandera ni dentro de un plegado.
    const aLaVista = html.replace(/<template\b[\s\S]*?<\/template>/gu, "").replace(/<details\b[\s\S]*?<\/details>/gu, "");
    expect(aLaVista).toContain('id="campana-google"');
  });

  it("dice todo lo que guarda la tabla de perfiles, columna por columna", () => {
    let creada = "";
    const anotar: Ejecutar = (consulta) => {
      creada = consulta;
      return [];
    };
    crearTablaDePerfiles(anotar);
    const columnas = (/\(([\s\S]*)\)/u.exec(creada)?.[1] ?? "").split(",").map((columna) => columna.trim().split(/\s+/u)[0]);
    // Si esta lista cambia, el recuadro tiene que decir lo nuevo en el mismo cambio.
    expect(columnas).toEqual(["id", "correo", "nombre", "foto", "primera_ms", "ultima_ms", "veces"]);
    expect(texto("es", "tmGoogleB")).toContain(
      "Tinkazo guarda tu correo, tu nombre, la dirección de tu foto de perfil y el identificador de tu cuenta de Google, " +
        "con la fecha de la primera vez que te anotaste, la de la última vez que entraste con Google a una campaña y en cuántas campañas te anotaste.",
    );
    expect(texto("en", "tmGoogleB")).toContain(
      "Tinkazo keeps your email, your name, the address of your profile photo and your Google account identifier, " +
        "with the date of the first time you signed up, the date of the last time you signed in with Google to a campaign and how many campaigns you signed up for.",
    );
  });

  it("la última fecha es la de la última vez que entró con Google a una campaña: volver a una donde ya estaba la mueve", () => {
    // La misma tabla y la misma sentencia de la sala, en un SQLite de verdad en memoria.
    const db = new DatabaseSync(":memory:");
    const sql: Ejecutar = <T,>(consulta: string, ...parametros: ValorSql[]): T[] => db.prepare(consulta).all(...parametros) as unknown as T[];
    crearTablaDePerfiles(sql);
    const ana = { id: "google:108000000000000000003", correo: "ana@example.org", nombre: "Ana", foto: "" };
    guardarPerfil(sql, ana, 1_000);
    // Vuelve a la misma campaña desde otro celular: no se anota de nuevo, pero entró con Google y la sala verificó su token.
    guardarPerfil(sql, ana, 5_000, false);
    expect(db.prepare("SELECT primera_ms, ultima_ms, veces FROM perfiles").all()).toEqual([{ primera_ms: 1_000, ultima_ms: 5_000, veces: 1 }]);
    // Por eso el recuadro no dice la última vez que te anotaste, y cuenta campañas, no veces.
    for (const idioma of IDIOMAS) {
      expect(texto(idioma, "tmGoogleB"), idioma).not.toMatch(/la primera y de la última vez que te anotaste|the first and of the last time you signed up/u);
    }
    expect(texto("es", "tmGoogleB")).toContain("la de la última vez que entraste con Google a una campaña y en cuántas campañas te anotaste");
    expect(texto("en", "tmGoogleB")).toContain("the date of the last time you signed in with Google to a campaign and how many campaigns you signed up for");
    const legal = leer("docs/legal.md").replace(/\s+/gu, " ");
    expect(legal).toContain("la de la última vez que entró con Google a una campaña (también al volver a una donde ya estaba) y en cuántas campañas se anotó");
  });

  it("se guarda solo cuando la pantalla lo dice, y la pantalla nombra lo mismo que el recuadro", () => {
    expect(texto("es", "tmGoogleB")).toContain("Cuando la pantalla donde te anotás lo dice, Tinkazo guarda");
    expect(texto("en", "tmGoogleB")).toContain("When the screen where you sign up says so, Tinkazo keeps");
    expect(TEXTOS_DEL_PERFIL.es.cpEntrarNotaPerfil).toContain("Guardamos tu correo, tu nombre y tu foto hasta que pidas borrarlos");
    expect(TEXTOS_DEL_PERFIL.en.cpEntrarNotaPerfil).toContain("We keep your email, name and photo until you ask us to delete them");
    // Y para qué: lo mismo que dice el recuadro, con menos palabras.
    expect(TEXTOS_DEL_PERFIL.es.cpEntrarNotaPerfil).toContain("para saber quiénes usan Tinkazo y escribirte por tus sorteos o novedades");
    expect(TEXTOS_DEL_PERFIL.en.cpEntrarNotaPerfil).toContain("to know who uses Tinkazo and to write to you about your draws or news");
  });

  it("dice para qué se usa, qué recibe quien organiza, dónde queda y cómo pedir que se borre, con el correo de contacto de la página", () => {
    const es = texto("es", "tmGoogleB");
    const en = texto("en", "tmGoogleB");
    expect(es).toContain("Lo usamos para saber quiénes usan Tinkazo, para darte tu premio si ganás y para escribirte por tus sorteos o por novedades del servicio.");
    expect(en).toContain("We use it to know who uses Tinkazo, to give you your prize if you win and to write to you about your draws or about news of the service.");
    // El nombre de la cuenta de Google viaja cifrado con la clave del enlace y quien organiza lo ve en la pantalla del evento.
    expect(es).toContain(
      "Quien organiza no recibe tu correo ni tu foto, y tu nombre sí puede verse en la pantalla del evento. " +
        "Fuera de eso, esos datos no se publican y no se venden.",
    );
    expect(en).toContain(
      "The organizer doesn't get your email or your photo. Your name may show on the event screen. " +
        "Apart from that, this data is not published or sold.",
    );
    for (const dicho of [es, en]) expect(dicho).not.toMatch(/no recibe esos datos|does not receive this data/u);
    // La pantalla donde la persona se anota dice lo mismo, con las mismas palabras.
    expect(TEXTOS_DEL_PERFIL.es.cpQueGuardamosPerfil).toContain(
      "Quien organiza no recibe tu correo ni tu foto, y tu nombre sí puede verse en la pantalla del evento.",
    );
    expect(TEXTOS_DEL_PERFIL.en.cpQueGuardamosPerfil).toContain(
      "The organizer doesn't get your email or your photo. Your name may show on the event screen.",
    );
    expect(es).toContain("Quedan guardados en Cloudflare hasta que pidas borrarlos: escribinos a hola@tinkazo.app desde ese correo.");
    expect(en).toContain("It is stored on Cloudflare until you ask us to delete it: write to hola@tinkazo.app from that email address.");
    // El mismo correo que la página da para escribir.
    for (const idioma of IDIOMAS) expect(texto(idioma, "tmMore5"), idioma).toContain("hola@tinkazo.app");
  });

  it("la línea de la lista no es el correo ni el identificador y cambia de una campaña a otra", async () => {
    const usuario = "google:108000000000000000001";
    const una = await lineaDePersona("00".repeat(32), usuario);
    const otra = await lineaDePersona("11".repeat(32), usuario);
    expect(una).not.toBe(otra);
    for (const linea of [una, otra]) {
      expect(linea).not.toContain(usuario);
      expect(linea).not.toContain("108000000000000000001");
      expect(linea).not.toContain("@");
    }
    expect(texto("es", "tmGoogleB")).toContain(
      "En la lista del sorteo no va nada de eso. Va una línea que te representa en esa campaña, que no es tu correo ni tu identificador " +
        "y es distinta en cada campaña, y tu nombre cifrado, igual que en las demás campañas. " +
        "En la red queda sellada solo la huella de la lista de esas líneas.",
    );
    expect(texto("en", "tmGoogleB")).toContain(
      "None of that goes into the draw list. The list holds a line that stands for you in that campaign, which is not your email or " +
        "your identifier and is different in every campaign, and your encrypted name, as in other campaigns. " +
        "Only a fingerprint of the list of those lines is sealed on the network.",
    );
  });

  it("quien gana tiene un código para mostrar, de cuatro cifras", async () => {
    const sal = "22".repeat(32);
    const ganadora = await lineaDePersona(sal, "google:108000000000000000002");
    expect((await codigosDeEntrega(sal, [ganadora]))[0]).toMatch(/^\d{4}$/u);
    expect(texto("es", "tmGoogleB")).toContain(
      "Si ganás, lo ves al abrir la página desde tu celular, con un código para mostrarle a quien organiza, que te entrega el premio. " +
        "Si el premio es en dólares digitales, te los manda a tu cuenta después de ver tu código.",
    );
    expect(texto("en", "tmGoogleB")).toContain(
      "If you win, you see it when you open the page on your phone, with a code to show the organizer, who gives you the prize. " +
        "If the prize is in digital dollars, they send it to your account after checking your code.",
    );
    for (const idioma of IDIOMAS) expect(texto(idioma, "tmGoogleB"), idioma).not.toMatch(/en persona|in person/iu);
  });

  it("la sala vive 24 horas y después ya no da el código, y el celular repite que ganaste hasta un día después de la última vez que habló con la sala", () => {
    expect(VIDA_CAMPANA_MS).toBe(24 * 3_600_000);
    // Lo que recuerda el celular en estas campañas dura un día contado desde la última vez que lo guardó, que es cuando la página
    // recibió de la sala cómo estaba la campaña. El texto dice eso y no más: ni que ya no lo ve, ni que lo ve para siempre.
    expect(VIDA_MEMORIA_PERSONA_MS).toBe(24 * 3_600_000);
    const guardadoMs = 1_800_000_000_000;
    const almacen = almacenDePrueba();
    guardarMemoria(almacen, "sala-de-prueba", {
      cuenta: SIN_CUENTA,
      fase: "sorteada",
      resultado: "gano",
      comprobante: null,
      guardado: guardadoMs,
      premio: "Auriculares de Casa Andina",
    });
    expect(leerMemoria(almacen, "sala-de-prueba", guardadoMs + VIDA_MEMORIA_PERSONA_MS)).toMatchObject({ resultado: "gano", premio: "Auriculares de Casa Andina" });
    expect(leerMemoria(almacen, "sala-de-prueba", guardadoMs + VIDA_MEMORIA_PERSONA_MS + 1)).toBeNull();
    expect(VIDA_MEMORIA_MS).toBe(7 * 24 * 3_600_000);
    expect(texto("es", "tmGoogleB")).toMatch(
      /La sala de la campaña vive 24 horas como máximo, o 7 días si te falta recibir dólares digitales: pasado ese tiempo ya no puede darte tu código\. Si ya viste que ganaste, tu celular lo recuerda un día desde la última vez que la página habló con la sala, o 7 con dólares digitales\.$/u,
    );
    expect(texto("en", "tmGoogleB")).toMatch(
      /The campaign room lives 24 hours at most, or 7 days if you still have digital dollars to receive: after that it can no longer give you your code\. If you already saw that you won, your phone remembers it for a day from the last time the page talked to the room, or 7 with digital dollars\.$/u,
    );
    for (const idioma of IDIOMAS) {
      expect(texto(idioma, "tmGoogleB"), idioma).not.toMatch(/salvo que|unless you had/iu);
      expect(texto(idioma, "tmGoogleB"), idioma).not.toMatch(/ya no puede decirte si ganaste|can no longer tell you whether you won/iu);
    }
  });

  it("no promete que no se guarda nada, y lo que se guarda lo llama un registro: no hay ninguna pantalla para entrar con él", () => {
    for (const idioma of IDIOMAS) {
      expect(texto(idioma, "tmGoogleB"), idioma).not.toMatch(/no guardamos|no se guarda nada|don't keep|nothing is kept|ninguna cuenta|any account/iu);
      // Ni en el recuadro ni en la pantalla se le llama cuenta de Tinkazo: con esa fila no se entra a ningún lado.
      expect(texto(idioma, "tmGoogleB"), idioma).not.toMatch(/cuenta de Tinkazo|Tinkazo account/u);
      expect(TEXTOS_DEL_PERFIL[idioma].cpQueGuardamosPerfil, idioma).not.toMatch(/cuenta de Tinkazo|Tinkazo account/u);
    }
    expect(texto("es", "tmGoogleB")).toContain("Es un registro, no una cuenta: por ahora no hay dónde entrar con él.");
    expect(texto("en", "tmGoogleB")).toContain("It is a record, not an account: for now there is nowhere to sign in with it.");
    expect(TEXTOS_DEL_PERFIL.es.cpQueGuardamosPerfil).toContain("en un registro que no es una cuenta para entrar");
    expect(TEXTOS_DEL_PERFIL.en.cpQueGuardamosPerfil).toContain("in a record that isn't an account you can sign in to");
    // Lo que la sala tiene para ese registro: guardarlo, y ninguna función que lo lea, lo liste o deje entrar con él.
    const sala = leer("workers/sala/src/perfiles.ts");
    expect(sala).not.toMatch(/export function (leer|listar|buscar|entrar|ingresar)\w*Perfil/u);
    expect(leer("docs/legal.md").replace(/\s+/gu, " ")).toContain("Es un registro y no una cuenta: por ahora no hay dónde entrar con él");
  });

  it("sin palabras de la cadena ni signos que el sitio no usa, porque el recuadro está a la vista", () => {
    // La misma lista que mira sin-jerga-a-la-vista.test.ts en lo que se ve de los términos sin desplegar nada.
    const jerga = /\b(XLM|USDC|stroops?|testnet|mainnet|drand|hash(es)?|SHA|BLS|Soroban|ledger|Stellar|blockchain|billetera|wallet|token)\b/iu;
    for (const idioma of IDIOMAS) {
      for (const clave of ["tmGoogleT", "tmGoogleB"]) {
        expect(texto(idioma, clave), `${idioma}.${clave}`).not.toMatch(jerga);
        // Punto y coma, comillas, rayas, punto medio, exclamaciones y flechas, escritos por su número.
        expect(texto(idioma, clave), `${idioma}.${clave}`).not.toMatch(/[;«»"“”„—–·¡!]/u);
        expect(texto(idioma, clave), `${idioma}.${clave}`).not.toMatch(/[←-⇿⟵-⟿]/u);
        expect(texto(idioma, clave).trim(), `${idioma}.${clave}`).toBe(texto(idioma, clave));
      }
    }
  });
});

describe("los Términos: Lo que se guarda en una campaña no dice que eso es lo único", () => {
  // Con el perfil prendido, quien se anota con Google en una campaña deja además su perfil, que no se borra con la sala. El
  // recuadro cuenta lo que queda en la sala y manda al de abajo: no puede decir que eso es todo.
  it("cuenta lo que queda en la sala, sin decir que es lo único", () => {
    expect(texto("es", "tmCampDatosB").startsWith("Si te anotás en una campaña de empresa, en la sala queda esto: una huella de la persona, ")).toBe(true);
    expect(texto("en", "tmCampDatosB").startsWith("If you sign up for a company campaign, here is what the room keeps: a fingerprint of the person, ")).toBe(true);
    for (const idioma of IDIOMAS) expect(texto(idioma, "tmCampDatosB"), idioma).not.toMatch(/solo esto|only this/iu);
  });

  it("termina mandando al recuadro de abajo a quien se anota con su cuenta de Google", () => {
    expect(texto("es", "tmCampDatosB").endsWith(" que se comparte con un enlace. Si te anotás con tu cuenta de Google, leé también el recuadro de abajo.")).toBe(true);
    expect(texto("en", "tmCampDatosB").endsWith(" which is shared with a link. If you sign up with your Google account, read the box below too.")).toBe(true);
  });

  it("terminos.html lo trae igual en español, y el recuadro de abajo es el de Google", () => {
    const html = leer("terminos.html");
    expect(html.includes(`<p data-i="tmCampDatosB">${texto("es", "tmCampDatosB")}</p>`), "terminos.html, tmCampDatosB").toBe(true);
    expect(html.includes("y solo esto"), "la frase de antes").toBe(false);
    // El orden de la página: el recuadro de Google es el que sigue.
    expect(/<article class="nota" id="campana-datos">[\s\S]*?<\/article>\s*<article class="nota" id="campana-google">/u.test(html)).toBe(true);
  });
});

describe("los Términos: la nota de los servicios remite al recuadro de quienes se anotan con Google", () => {
  it("empieza con el texto nuevo en el diccionario del modo Oficial, y lo demás sigue como estaba", () => {
    expect(TEXTOS_MODO_OFICIAL.es.tmMore1?.startsWith(`${INICIO_ES} Durante un sorteo el sitio pide afuera el número que publica un faro público`)).toBe(true);
    expect(TEXTOS_MODO_OFICIAL.en.tmMore1?.startsWith(`${INICIO_EN} During a draw the site fetches the number a public beacon publishes`)).toBe(true);
    expect(TEXTOS_MODO_OFICIAL.es.tmMore1).toMatch(/Los topes por dirección IP se cuentan en memoria, menos los de preparar aparatos y los de los sorteos gratis que recibís al prepararlos, que guardan un código de la conexión\. La dirección nunca se escribe en disco ni en registros\.$/u);
    expect(TEXTOS_MODO_OFICIAL.en.tmMore1).toMatch(/The limits per IP address are counted in memory, except the ones for setting up devices and for the free draws you get when you set them up, which store a code for the connection\. The address is never written to disk or to logs\.$/u);
  });

  it("empieza con el texto nuevo también en el diccionario de siempre, en los dos idiomas", () => {
    // Se pregunta si está y no se compara el archivo entero: si falla, el mensaje no vuelca siete mil renglones.
    const fuente = leer("src/i18n.ts");
    const es = `tmMore1: "${INICIO_ES} Durante un sorteo el sitio pide afuera el número que publica un faro público`;
    const en = `tmMore1: "${INICIO_EN} During a draw the site fetches the number a public beacon publishes`;
    expect(fuente.includes(es), "src/i18n.ts, tmMore1 en español").toBe(true);
    expect(fuente.includes(en), "src/i18n.ts, tmMore1 en inglés").toBe(true);
  });

  it("ningún diccionario ni la página dicen ya que no hay una base de participantes que podamos leer", () => {
    for (const archivo of ["src/i18n.ts", "src/i18n-modo-oficial.ts", "terminos.html"]) {
      const contenido = leer(archivo);
      expect(contenido.includes("ni una base de datos de participantes que podamos leer"), archivo).toBe(false);
      expect(contenido.includes("no database of participants we can read"), archivo).toBe(false);
    }
  });

  it("nombra el recuadro por su título, letra por letra, en los dos idiomas", () => {
    expect(texto("es", "tmMore1")).toContain(`como cuenta el recuadro ${texto("es", "tmGoogleT")}, más arriba.`);
    expect(texto("en", "tmMore1")).toContain(`as the box ${texto("en", "tmGoogleT")} above explains.`);
  });

  it("no afirma que exista una lista ni que sea la única: dice lo que se guarda solo si la pantalla lo dice", () => {
    for (const archivo of ["src/i18n.ts", "src/i18n-modo-oficial.ts", "terminos.html"]) {
      const contenido = leer(archivo);
      expect(contenido.includes("La única lista de personas"), archivo).toBe(false);
      expect(contenido.includes("The only list of people"), archivo).toBe(false);
    }
    expect(texto("es", "tmMore1")).toContain("y la pantalla lo dice, guardamos");
    expect(texto("en", "tmMore1")).toContain("and the screen says so, we keep");
    for (const idioma of IDIOMAS) expect(texto(idioma, "tmMore1"), idioma).not.toMatch(/única|único|the only/iu);
  });

  it("no afirma que ningún nombre queda en una base que podamos leer: con el perfil prendido, el de la cuenta de Google queda", () => {
    for (const archivo of ["src/i18n.ts", "src/i18n-modo-oficial.ts", "terminos.html"]) {
      const contenido = leer(archivo);
      expect(contenido.includes("Las listas y los nombres de un sorteo no quedan en ninguna base"), archivo).toBe(false);
      expect(contenido.includes("The lists and names of a draw are not kept in any database"), archivo).toBe(false);
    }
    // La frase vale para un sorteo común: en una campaña la sala guarda la cuenta o la línea de cada persona, y lo cuentan sus recuadros.
    expect(texto("es", "tmMore1")).toContain("En un sorteo común, la lista y los nombres que viajan cifrados con la clave del enlace no quedan en ninguna base que podamos leer.");
    expect(texto("en", "tmMore1")).toContain("In a regular draw, the list and the names that travel encrypted with the link's key are not kept in any database we can read.");
    for (const archivo of ["src/i18n.ts", "src/i18n-modo-oficial.ts", "terminos.html"]) {
      const contenido = leer(archivo);
      expect(contenido.includes("La lista de un sorteo, y los nombres que viajan cifrados"), archivo).toBe(false);
      expect(contenido.includes("A draw's list, and the names that travel encrypted"), archivo).toBe(false);
    }
  });

  it("terminos.html trae la nota con el mismo texto en español que el diccionario", () => {
    expect(leer("terminos.html").includes(`<li data-i="tmMore1">${texto("es", "tmMore1")}</li>`), "terminos.html, tmMore1").toBe(true);
  });
});

describe("los documentos dicen lo mismo que los Términos, con el interruptor apagado y prendido", () => {
  const sinSaltos = (ruta: string): string => leer(ruta).replace(/\s+/gu, " ");

  it("premios.md ya no afirma sin más que no se guarda el correo ni nada para volver a la persona", () => {
    const premios = sinSaltos("docs/premios.md");
    expect(premios.includes("y no queda guardado ni su correo ni su identificador."), "la frase de antes").toBe(false);
    expect(premios.includes("no se manda correo ni se guarda nada para volver a la persona"), "la frase de antes").toBe(false);
    expect(premios.includes("Con el interruptor del perfil apagado, que es como nace, no queda guardado ni su correo ni su identificador."), "apagado").toBe(true);
    expect(premios.includes("`PERFILES`") && premios.includes("`VITE_GUARDAR_PERFIL`"), "los dos interruptores").toBe(true);
    expect(premios.includes("la tabla `perfiles` del objeto de cupos, que no se borra con la sala"), "dónde queda").toBe(true);
  });

  it("legal.md cuenta el perfil entre los datos de los participantes y como excepción a no tener datos legibles", () => {
    const legal = sinSaltos("docs/legal.md");
    expect(legal.includes("**En una campaña que se anota con la cuenta de Google**"), "el punto nuevo").toBe(true);
    expect(legal.includes(`su recuadro ${texto("es", "tmGoogleT")}`), "nombra el recuadro de los términos").toBe(true);
    expect(legal.includes("Ya es así: el enlace corto guarda una copia cifrada que Tinkazo no puede leer, y la borra a pedido. Se mantiene cuando lleguen los correos. La excepción"), "la excepción").toBe(true);
    expect(legal.includes("tampoco tiene plazo"), "el plazo que falta").toBe(true);
  });

  it("operacion.md y legal.md no dicen que quien organiza no recibe nada: el nombre puede verse en la pantalla del evento", () => {
    for (const ruta of ["docs/operacion.md", "docs/legal.md"]) {
      const documento = sinSaltos(ruta);
      expect(documento.includes("Quien organiza no los recibe"), ruta).toBe(false);
      expect(documento.includes("Quien organiza no recibe el correo ni la foto, y el nombre sí puede verse en la pantalla del evento"), ruta).toBe(true);
    }
  });

  it("operacion.md, el README de la sala y premios.md cuentan que la pantalla dice que se guarda solo si la sala lo confirma", () => {
    const operacion = sinSaltos("docs/operacion.md");
    expect(operacion.includes("**La pantalla dice que se guarda solo si la sala lo confirma.**"), "operacion.md").toBe(true);
    expect(operacion.includes("trae `\"perfil\": true` únicamente con `PERFILES` prendida"), "operacion.md, el campo").toBe(true);
    expect(operacion.includes("`curl -s https://s.tinkazo.app/v1/sala/<id>/campana/estado`) tiene que traer `\"perfil\":true`"), "operacion.md, cómo se comprueba").toBe(true);
    const readme = sinSaltos("workers/sala/README.md");
    expect(readme.includes("**La pantalla dice que se guarda solo si la sala lo confirma.**"), "README de la sala").toBe(true);
    expect(readme.includes("suma `\"perfil\": true` (apagada, el campo no existe)"), "README de la sala, la ruta").toBe(true);
    expect(sinSaltos("docs/premios.md").includes("Esa página lo dice solo si la sala lo confirma en el estado público de la campaña"), "premios.md").toBe(true);
  });

  it("prd.md ya no dice sin más que no hay ninguna base de participantes que Tinkazo pueda leer", () => {
    const prd = sinSaltos("docs/prd.md");
    expect(prd.includes("No hay base de datos de participantes que Tinkazo pueda leer:"), "la frase de antes").toBe(false);
    expect(prd.includes("No hay base de datos de participantes que Tinkazo pueda leer, con una excepción que nace apagada"), "la excepción").toBe(true);
    expect(prd.includes("y todo se borra con la sala del evento, que vive 24 horas como máximo. En una campaña de personas"), "lo que no se borra con la sala").toBe(true);
  });
});

describe("los Términos: la descripción de la página habla de los nombres de la lista", () => {
  // Con el perfil guardado, Tinkazo tiene el nombre de quien se anota con Google. Lo que no puede leer son los nombres de la
  // lista de quien organiza, y la descripción que muestran los buscadores promete eso y nada más.
  it("dice solo que los nombres de la lista no se publican, sin afirmar que Tinkazo no los puede leer", () => {
    expect(texto("es", "descTerminos")).toContain("los nombres de su lista no se publican. ");
    expect(texto("en", "descTerminos")).toContain("names on their list are not published. ");
    expect(texto("es", "descTerminos")).not.toMatch(/puede leer|pueden leer/u);
    expect(texto("en", "descTerminos")).not.toMatch(/cannot read|can't read/u);
  });

  it("terminos.html la repite en la descripción, en los datos estructurados y en la vista previa al compartir", () => {
    const html = leer("terminos.html");
    const es = texto("es", "descTerminos");
    expect(html.includes(`<meta name="description" content="${es}" />`), "la meta description").toBe(true);
    expect(html.includes(`"description":"${es}"`), "los datos estructurados").toBe(true);
    expect(html, "terminos.html no afirma que Tinkazo no puede leer los nombres").not.toMatch(/Tinkazo no los puede leer|Tinkazo cannot read/u);
    for (const etiqueta of ['property="og:description"', 'name="twitter:description"']) {
      const contenido = new RegExp(`<meta ${etiqueta} content="([^"]*)"`, "u").exec(html)?.[1] ?? "";
      expect(contenido, etiqueta).toBe(es);
    }
  });
});
