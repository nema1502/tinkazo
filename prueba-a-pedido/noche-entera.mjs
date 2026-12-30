// La noche entera, con la sala de verdad y tres celulares.
Object.assign(process.env, { VITE_MUNDO: "1", VITE_SITIO_NUEVO: "1", VITE_ANOTARSE_NUEVO: "1" });
const { recorrerLaNoche } = await import("../scripts/lib/juntos-mundo.mjs");
const tope = setTimeout(() => { console.log("tope de nueve minutos"); process.exit(3); }, 9 * 60_000);
const r = await recorrerLaNoche(["--out", ".tmp-agente/noche", "--falta", "75"]);
clearTimeout(tope);
process.exit(r);
