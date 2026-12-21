export const pesos = (n: number | string | null | undefined) =>
  n == null || n === ""
    ? "—"
    : Number(n).toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Número para un campo editable, con coma decimal (ej. 1234,5). */
export const numeroCampo = (n: number | string | null | undefined, dec = 2) =>
  n == null || n === "" ? "" : Number(n).toLocaleString("es-AR", { useGrouping: false, maximumFractionDigits: dec });

export const UNIDADES = ["U", "M2", "ML", "M3", "KG", "L", "GL", "MES", "DIA", "HS", "%", "BOLSA"];
