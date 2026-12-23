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

/** "Foto 2", "Fotos 2 y 3" o "Fotos 2, 3 y 4". */
export const nombreFotos = (numeros: number[]) =>
  numeros.length === 1 ? `Foto ${numeros[0]}` : `Fotos ${numeros.slice(0, -1).join(", ")} y ${numeros.at(-1)}`;
