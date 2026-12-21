/** Anchos en los que se sirven las fotos: miniatura para elegir y tamaño para ver en pantalla. */
export const ANCHOS_FOTO = [320, 900] as const;
export type AnchoFoto = (typeof ANCHOS_FOTO)[number];

/**
 * Dirección de una foto achicada. Es siempre la misma para la misma foto, así el navegador la guarda
 * y no la vuelve a bajar. Los permisos los controla /api/foto.
 */
export const urlFoto = (ruta: string, ancho: AnchoFoto = 900) =>
  `/api/foto/${ruta.split("/").map(encodeURIComponent).join("/")}?w=${ancho}`;

/** Pasa la dirección de una foto a su miniatura. */
export const miniatura = (url: string) => url.replace(/\?w=\d+$/, `?w=${ANCHOS_FOTO[0]}`);
