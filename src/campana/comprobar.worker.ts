import { comprobar, type DatosParaComprobar } from "./comprobar";

self.onmessage = async ({ data }: MessageEvent<DatosParaComprobar>) => {
  self.postMessage(await comprobar(data).catch(() => "red"));
};
