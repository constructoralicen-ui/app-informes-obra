/** La app guarda todos los precios sin IVA y lo suma al final del presupuesto. */
export const IVA_MATERIALES = 0.21;

/** Los Excel que descarga la app lo aclaran en el encabezado: a esos no hay que sacarles el IVA otra vez. */
export const diceSinIva = (encabezado: string) => /sin iva/i.test(encabezado);

export const sacarIva = (precio: number | null) => (precio == null ? null : Math.round((precio / (1 + IVA_MATERIALES)) * 100) / 100);

export const sumarIva = (precio: number) => precio * (1 + IVA_MATERIALES);
