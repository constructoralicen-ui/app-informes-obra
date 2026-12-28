import JSZip from "jszip";
import type { ConsumoPlanilla, DatosPlanilla } from "./planillaDatos";

/**
 * Planilla madre con las hojas, fórmulas y macros del Excel original de Licen y los datos actuales de la app.
 *
 * ExcelJS pierde las macros al guardar, por eso se completa el XML del molde (molde/planilla-madre.xlsm). El molde no
 * tiene datos ni precios: cada hoja trae una fila de muestra por tipo, con su estilo y sus fórmulas, que acá se repite.
 * Las fórmulas llevan también su resultado, para que el archivo se lea bien sin abrirlo en Excel (así lo importa la app).
 */
const HOJA = { madre: 2, consumos: 6, preciario: 7, lista: 10 } as const;
const MUESTRA = {
  madre: { rubro: 3, rubroSinNumero: 4, subtitulo: 5, delPreciario: 6, conPrecio: 7, sinPrecio: 8 },
  consumo: 5,
  preciario: { rubro: 5, conPrecio: 6, sinPrecio: 7 },
};

type Valor = string | number | null;
/** `resultado`: la celda conserva la fórmula de la muestra. `formula`: la reemplaza. */
type Celda = Valor | { resultado: Valor; formula?: string };

const escapar = (s: string) =>
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const resultadoXml = (v: Valor) => (typeof v === "number" ? ["", `<v>${v}</v>`] : [' t="str"', `<v>${escapar(v ?? "")}</v>`]);

function celdaXml(ref: string, atributos: string, formula: string, valor: Celda | undefined) {
  if (valor != null && typeof valor === "object") {
    const [tipo, v] = resultadoXml(valor.resultado);
    const f = valor.formula ? `<f>${escapar(valor.formula)}</f>` : formula;
    return `<c r="${ref}"${atributos}${tipo}>${f}${v}</c>`;
  }
  if (valor == null || valor === "") return `<c r="${ref}"${atributos}/>`;
  if (typeof valor === "number") return `<c r="${ref}"${atributos}><v>${valor}</v></c>`;
  return `<c r="${ref}"${atributos} t="inlineStr"><is><t xml:space="preserve">${escapar(valor)}</t></is></c>`;
}

class Hoja {
  private filas: string[] = [];
  private muestras = new Map<number, string>();
  private primera: number;
  proxima: number;

  /** `desde`: primera fila de datos. Las de arriba (títulos) quedan como están; las otras son las muestras. */
  constructor(private xml: string, desde: number) {
    for (const m of xml.matchAll(/<row r="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g)) this.muestras.set(Number(m[1]), m[0]);
    this.primera = this.proxima = desde;
  }

  estilo(muestra: number, columna: string) {
    return this.muestras.get(muestra)?.match(new RegExp(`<c r="${columna}${muestra}" s="(\\d+)"`))?.[1];
  }

  agregar(muestra: number, valores: Record<string, Celda>, estilos: Record<string, string | undefined> = {}) {
    const n = this.proxima++;
    const original = this.muestras.get(muestra);
    if (!original) throw new Error(`El molde de la planilla con macros no tiene la fila ${muestra}`);
    // Referencias a la propia fila ($B8, K5), no las fijas ($B$5)
    const modelo = original
      .replace(`<row r="${muestra}"`, `<row r="${n}"`)
      .replace(new RegExp(`(?<![\\w$])(\\$?[A-Z]{1,2})${muestra}(?!\\d)`, "g"), `$1${n}`);
    this.filas.push(
      modelo.replace(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, (_, col: string, atributos: string, dentro: string | undefined) =>
        celdaXml(`${col}${n}`, estilos[col] ? atributos.replace(/ s="\d+"/, ` s="${estilos[col]}"`) : atributos, dentro ?? "", valores[col]),
      ),
    );
    return n;
  }

  /** Fila armada a mano, para la hoja con listas que se desbordan. */
  agregarXml(fila: (n: number) => string) {
    this.filas.push(fila(this.proxima++));
  }

  toString() {
    const titulos = [...this.muestras].filter(([n]) => n < this.primera).map(([, x]) => x);
    const datos = `<sheetData>${titulos.join("")}${this.filas.join("")}</sheetData>`;
    return this.xml
      .replace(/<sheetData>[\s\S]*<\/sheetData>/, () => datos)
      .replace(/(<dimension ref="A1:[A-Z]+)\d+"/, `$1${Math.max(this.primera, this.proxima - 1)}"`);
  }
}

/** Excel compara sin mirar mayúsculas, y en SUMIFS estos caracteres no son texto común. */
const clave = (s: string) => s.toLowerCase();
const sirveDeCriterio = (nombre: string) => nombre.length <= 255 && !/[*?~]|^[<>=]/.test(nombre);

/** Igual que la columna COSTO POR UNIDAD DE TAREA: sin precio queda vacío. */
const costo = (c: ConsumoPlanilla) => {
  const precio = Number(c.pres_materiales?.precio ?? 0);
  return precio ? Number(c.consumo) * (1 + Number(c.desperdicio)) * precio : null;
};

export async function armarPlanillaConMacros(molde: Uint8Array, { rubros, consumos, materiales }: DatosPlanilla): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(molde);
  const ruta = (n: number) => `xl/worksheets/sheet${n}.xml`;
  // Sin entradas de carpetas, como los guarda Excel
  const guardar = (nombre: string, xml: string) => zip.file(nombre, xml, { createFolders: false });
  const leer = (nombre: string) => zip.file(nombre)!.async("string");
  const [madre, porTarea, preciario, lista] = await Promise.all([
    leer(ruta(HOJA.madre)).then((x) => new Hoja(x, 3)),
    leer(ruta(HOJA.consumos)).then((x) => new Hoja(x, 5)),
    leer(ruta(HOJA.preciario)).then((x) => new Hoja(x, 5)),
    leer(ruta(HOJA.lista)),
  ]);

  // ---------- FT-LISTA MADRE ----------
  const materialDe = new Map<string, number>();
  for (const { tarea, consumo } of consumos) materialDe.set(tarea.id, (materialDe.get(tarea.id) ?? 0) + (costo(consumo) ?? 0));
  // La fórmula busca los materiales por el nombre de la tarea: si se repite en otro rubro, también por el rubro
  const conNombre = new Map<string, string[]>();
  for (const r of rubros) for (const t of r.tareas) conNombre.set(clave(t.nombre), [...(conNombre.get(clave(t.nombre)) ?? []), r.codigo]);
  const m = MUESTRA.madre;
  const con = madre.estilo(m.conPrecio, "E");
  const sin = madre.estilo(m.sinPrecio, "E");
  const desplegable: { nombre: string; unidad: string; rubro: string; opcion: string }[] = [];
  const conNumero: string[] = [];

  for (const r of rubros) {
    const numerado = /^\d+$/.test(r.codigo);
    if (numerado) conNumero.push(`${r.codigo} - ${r.nombre.trim()}`);
    madre.agregar(numerado ? m.rubro : m.rubroSinNumero, { A: r.codigo, B: r.nombre });
    let subtitulo: string | null = null;
    r.tareas.forEach((t, i) => {
      if (t.subtitulo && t.subtitulo !== subtitulo) madre.agregar(m.subtitulo, { B: t.subtitulo });
      subtitulo = t.subtitulo;
      const codigos = conNombre.get(clave(t.nombre))!;
      const conFormula =
        !!t.material_del_preciario && materialDe.has(t.id) && sirveDeCriterio(t.nombre) && codigos.filter((c) => c === r.codigo).length === 1;
      const material = Number(t.precio_material) || null;
      const manoDeObra = Number(t.precio_mano_obra) || null;
      const n = madre.proxima;
      madre.agregar(
        conFormula ? m.delPreciario : m.conPrecio,
        {
          B: t.nombre,
          C: t.unidad,
          E: conFormula
            ? {
                resultado: materialDe.get(t.id)!,
                formula:
                  codigos.length > 1
                    ? `SUMIFS(MatXTarea[COSTO POR UNIDAD DE TAREA],MatXTarea[TAREA],$B${n},MatXTarea[RUBRO],"${r.codigo}")`
                    : undefined,
              }
            : material,
          G: manoDeObra,
        },
        { ...(conFormula ? {} : { E: material ? con : sin }), G: manoDeObra ? con : sin },
      );
      desplegable.push({ nombre: t.nombre, unidad: t.unidad, rubro: r.nombre, opcion: `${r.codigo}.${String(i + 1).padStart(2, "0")} - ${t.nombre}` });
    });
  }

  // ---------- BK-MATERIALES POR TAREAS ----------
  const usos = new Map<string, number>();
  const claveMaterial = (x: { nombre: string; unidad: string }) => `${clave(x.nombre)}|${clave(x.unidad)}`;
  for (const { rubro, tarea, consumo: c } of consumos) {
    if (!c.pres_materiales) continue;
    usos.set(claveMaterial(c.pres_materiales), (usos.get(claveMaterial(c.pres_materiales)) ?? 0) + 1);
    porTarea.agregar(MUESTRA.consumo, {
      A: rubro,
      B: tarea.nombre,
      C: { resultado: tarea.unidad },
      D: c.pres_materiales.nombre,
      E: c.pres_materiales.unidad,
      F: Number(c.consumo),
      G: Number(c.desperdicio),
      H: { resultado: 0 },
      I: { resultado: 0 },
      J: c.observaciones,
      K: { resultado: Number(c.pres_materiales.precio ?? 0) },
      L: { resultado: costo(c) },
    });
  }
  // Una tabla de Excel no puede quedar sin filas
  if (porTarea.proxima === 5) porTarea.agregar(MUESTRA.consumo, {});
  const tabla = await leer("xl/tables/table1.xml");
  guardar("xl/tables/table1.xml", tabla.replace(/ref="A4:L\d+"/g, `ref="A4:L${porTarea.proxima - 1}"`));

  // ---------- BK-PRECIARIO DE MATERIALES ----------
  // Los que no tienen rubro van arriba de todo, antes del primer título
  let rubroActual: string | null = null;
  for (const x of [...materiales].sort((a, b) => Number(!!a.pres_rubros_materiales) - Number(!!b.pres_rubros_materiales))) {
    const r = x.pres_rubros_materiales;
    if (r && r.prefijo !== rubroActual) preciario.agregar(MUESTRA.preciario.rubro, { A: (rubroActual = r.prefijo), B: r.nombre });
    const precio = Number(x.precio) || null;
    preciario.agregar(precio ? MUESTRA.preciario.conPrecio : MUESTRA.preciario.sinPrecio, {
      A: x.codigo,
      B: x.nombre,
      C: x.unidad,
      D: x.presentacion,
      E: precio,
      F: x.fecha_precio,
      G: x.proveedor,
      H: { resultado: usos.get(claveMaterial(x)) ?? 0 },
      I: x.observaciones,
    });
  }

  guardar(ruta(HOJA.madre), madre.toString());
  guardar(ruta(HOJA.consumos), porTarea.toString());
  guardar(ruta(HOJA.preciario), preciario.toString());
  guardar(ruta(HOJA.lista), listaDeTareas(lista, desplegable, conNumero));
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}

/** LISTA TAREAS (oculta): alimenta los desplegables. Son fórmulas en la fila 2 que se desbordan hacia abajo. */
function listaDeTareas(xml: string, tareas: { nombre: string; unidad: string; rubro: string; opcion: string }[], rubros: string[]) {
  const hoja = new Hoja(xml, 2);
  const columnas: Record<string, string[]> = {
    A: tareas.map((t) => t.nombre),
    B: tareas.map((t) => t.unidad),
    C: tareas.map((t) => t.rubro),
    E: tareas.map((t) => t.opcion),
    G: rubros,
  };
  hoja.agregar(2, Object.fromEntries(Object.entries(columnas).map(([c, v]) => [c, { resultado: v[0] ?? "" }])));
  for (let i = 1; i < Math.max(tareas.length, rubros.length); i++)
    hoja.agregarXml(
      (n) => `<row r="${n}">${Object.entries(columnas).map(([c, v]) => (v[i] == null ? "" : celdaXml(`${c}${n}`, "", "", { resultado: v[i] }))).join("")}</row>`,
    );
  return hoja.toString().replace(/ref="([A-G])2:\1\d+"/g, (_, c: string) => `ref="${c}2:${c}${Math.max(2, columnas[c].length + 1)}"`);
}
