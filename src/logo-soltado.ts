/**
 * Qué archivo sirve para la ventana Tu logo: una imagen o un PDF, que ella sabe abrir. Lo miran la página del sorteo (`logo-soltar.ts`), Tu marca y
 * el propio editor (`ui/logo-editor.ts`), que también se abre desde Crear campaña, donde nadie más mira lo que se suelta.
 */
export const esDeLogo = (f: File): boolean => esTipoDeLogo(f.type) || /\.(svg|heic|heif|avif|webp|pdf)$/i.test(f.name);
/** Lo mismo antes de soltar, cuando el navegador dice solo el tipo. */
export const esTipoDeLogo = (tipo: string): boolean => /^image\/|^application\/pdf$/.test(tipo);
/** De varios archivos, el primero que sirve. Si ninguno, el primero igual: el editor dice por qué no abre. */
export const elDeLogo = (d: DataTransfer | null): File | null => {
  const L = [...(d?.files ?? [])];
  return L.find(esDeLogo) ?? L[0] ?? null;
};
/** Si lo que se arrastra trae archivos, y no un texto o un enlace. */
export const traeArchivos = (d: DataTransfer | null): boolean => [...(d?.types ?? [])].includes("Files");

/**
 * Un archivo que nadie toma: el navegador lo abriría y se iría de la página, con lo que se estaba armando adentro. Se queda, y el puntero dice
 * antes de soltar que ahí no va. Corre después de las zonas que sí lo aceptan: lo que ya tomaron no se toca.
 */
export function frenarLoSoltado(): void {
  addEventListener("dragover", (e) => {
    if (e.defaultPrevented || !traeArchivos(e.dataTransfer)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "none";
  });
  addEventListener("drop", (e) => {
    if (!e.defaultPrevented && traeArchivos(e.dataTransfer)) e.preventDefault();
  });
}
