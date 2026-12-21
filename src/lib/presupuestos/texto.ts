/** Texto para comparar y buscar: sin tildes, en minúsculas y con espacios simples. */
export const claveTexto = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
