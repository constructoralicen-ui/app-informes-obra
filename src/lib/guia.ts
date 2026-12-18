import ExcelJS from "exceljs";

export type OpcionesGuia = {
  subobras: { nombre: string; obra: string | null }[];
  rubros: string[];
  unidades: string[];
  encargados: { nombre: string; mail: string | null }[];
};

export const OPCIONES_VACIAS: OpcionesGuia = { subobras: [], rubros: [], unidades: [], encargados: [] };

export function parsearOpciones(valor: string | null | undefined): OpcionesGuia {
  try {
    return { ...OPCIONES_VACIAS, ...(JSON.parse(valor ?? "{}") as Partial<OpcionesGuia>) };
  } catch {
    return OPCIONES_VACIAS;
  }
}

/** Lee la guía de lenguaje de obra (Excel) y arma las indicaciones para la IA. */
export async function leerGuia(datos: ArrayBuffer) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(datos as unknown as Parameters<typeof wb.xlsx.load>[0]);

  const texto = (v: unknown): string => {
    if (v == null) return "";
    if (typeof v === "object") {
      const o = v as Record<string, unknown>;
      if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("").trim();
      // Mails que Excel convierte en vínculo: { text, hyperlink }; el texto a veces viene con formato
      if ("text" in o) return texto(o.text) || String(o.hyperlink ?? "").replace(/^mailto:/i, "").trim();
      if ("result" in o) return texto(o.result);
      if (v instanceof Date) return v.toISOString().slice(0, 10);
    }
    return String(v).trim();
  };

  /** Filas de una hoja como objetos, usando la fila de encabezados (la que tiene la primera columna llena). */
  function filas(nombre: string, marca = "en clickup") {
    const ws = wb.worksheets.find((w) => w.name.trim().toLowerCase() === nombre.toLowerCase());
    if (!ws) return [];
    let encabezado = 0;
    for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
      const v = texto(ws.getRow(r).getCell(1).value).toLowerCase();
      if (v.includes(marca)) {
        encabezado = r;
        break;
      }
    }
    if (!encabezado) return [];
    const cols: string[] = [];
    ws.getRow(encabezado).eachCell((c, i) => (cols[i] = texto(c.value)));
    const out: Record<string, string>[] = [];
    for (let r = encabezado + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const o: Record<string, string> = {};
      cols.forEach((c, i) => c && (o[c] = texto(row.getCell(i).value)));
      if (Object.values(o)[0]) out.push(o);
    }
    return out;
  }

  const lineas: string[] = [];
  const seccion = (titulo: string, items: string[]) => {
    if (items.length) lineas.push(`${titulo}:`, ...items.map((i) => `- ${i}`), "");
  };

  const mapaObras: Record<string, string> = {};
  const listas: Record<string, string> = {};
  const obras = filas("Obras");
  seccion(
    "OBRA (cómo se nombra cada obra)",
    obras
      .filter((o) => o["Cómo se dice en obra"] || o["Nombre en la app"])
      .map((o) =>
        [
          `"${o["Obra en ClickUp"]}"`,
          o["Nombre en la app"] && `en la app se llama "${o["Nombre en la app"]}"`,
          o["Cómo se dice en obra"] && `le dicen: ${o["Cómo se dice en obra"]}`,
        ]
          .filter(Boolean)
          .join("; "),
      ),
  );
  for (const o of obras) {
    const enApp = o["Nombre en la app"] || o["Obra en ClickUp"];
    if (o["Nombre en la app"]) mapaObras[o["Nombre en la app"]] = o["Obra en ClickUp"];
    if (o["ID lista ClickUp"]) listas[enApp] = o["ID lista ClickUp"].replace(/\D/g, "");
  }

  seccion(
    "SUBOBRA (sectores; elegí solo subobras de la obra del informe cuando se indica)",
    filas("SubObras")
      .filter((s) => s["Cómo se dice en obra"] || s["Obra a la que pertenece"])
      .map((s) =>
        [
          `"${s["SubObra en ClickUp"]}"`,
          s["Obra a la que pertenece"] && `pertenece a la obra "${s["Obra a la que pertenece"]}"`,
          s["Cómo se dice en obra"] && `le dicen: ${s["Cómo se dice en obra"]}`,
        ]
          .filter(Boolean)
          .join("; "),
      ),
  );
  seccion(
    "RUBRO (palabras que indican cada rubro)",
    filas("Rubros")
      .filter((r) => r["Cómo se dice en obra"])
      .map((r) => `"${r["Rubro en ClickUp"]}": ${r["Cómo se dice en obra"]}`),
  );
  seccion(
    "ENCARGADO",
    filas("Encargados")
      .filter((e) => e["Cómo lo nombran"] || e["Se ocupa de"])
      .map((e) =>
        [
          `"${e["Encargado en ClickUp"]}"`,
          e["Cómo lo nombran"] && `lo nombran: ${e["Cómo lo nombran"]}`,
          e["Se ocupa de"] && `se ocupa de: ${e["Se ocupa de"]}`,
        ]
          .filter(Boolean)
          .join("; "),
      ),
  );
  seccion(
    "UNIDAD",
    filas("Unidades")
      .filter((u) => u["Cómo se dice en obra"])
      .map((u) => `"${u["Unidad en ClickUp"]}": ${u["Cómo se dice en obra"]}`),
  );

  // Opciones para las listas desplegables de la app
  const unicos = (l: string[]) => [...new Set(l.map((x) => x.trim()).filter(Boolean))];
  const opciones: OpcionesGuia = {
    subobras: filas("SubObras")
      .filter((s) => s["SubObra en ClickUp"])
      .map((s) => ({ nombre: s["SubObra en ClickUp"], obra: s["Obra a la que pertenece"] || null })),
    rubros: unicos(filas("Rubros").map((r) => r["Rubro en ClickUp"])),
    unidades: unicos(filas("Unidades").map((u) => u["Unidad en ClickUp"])),
    encargados: filas("Encargados")
      .filter((e) => e["Encargado en ClickUp"])
      .map((e) => {
        const clave = Object.keys(e).find((k) => /mail|correo/i.test(k));
        const mail = clave ? e[clave].trim().toLowerCase() : "";
        return { nombre: e["Encargado en ClickUp"], mail: /@/.test(mail) ? mail : null };
      }),
  };

  // Usuarios a crear: encargados con mail y contraseña (la contraseña no se guarda en la app)
  const usuarios = filas("Encargados")
    .map((e) => {
      const k = (re: RegExp) => Object.keys(e).find((x) => re.test(x));
      const mail = (e[k(/mail|correo/i) ?? ""] ?? "").replace(/^mailto:/i, "").trim().toLowerCase();
      const clave = (e[k(/contrase|clave|password|pass/i) ?? ""] ?? "").trim();
      return { nombre: e["Encargado en ClickUp"], mail, clave };
    })
    .filter((u) => u.nombre && /@/.test(u.mail) && u.clave);
  const columnasEncargados = Object.keys(filas("Encargados")[0] ?? {});

  // Glosario: cómo se dice en obra -> cómo se escribe la tarea (lenguaje profesional)
  const glosario = filas("Glosario", "se dice")
    .map((g) => {
      const k = (re: RegExp) => Object.keys(g).find((x) => re.test(x)) ?? "";
      const dice = g[k(/se dice/i)];
      const escribe = g[k(/se escribe/i)];
      const rubro = g[k(/rubro/i)];
      return dice && escribe ? `"${dice}" → "${escribe}"${rubro ? ` (rubro ${rubro})` : ""}` : "";
    })
    .filter(Boolean);
  const textoGlosario = glosario.length
    ? `REDACCIÓN PROFESIONAL DE TAREAS (cómo se dice en obra → cómo se escribe; usá este estilo también para casos parecidos):\n${glosario.map((g) => `- ${g}`).join("\n")}`
    : "";
  // Si el archivo trae solo el glosario, no se tocan obras, listas ni encargados
  const esGuia = ["Obras", "SubObras", "Rubros", "Encargados", "Unidades"].some((n) => filas(n).length > 0);

  return { glosario: textoGlosario, glosarioItems: glosario.length, esGuia, texto: lineas.join("\n").trim(), mapaObras, listas, opciones, usuarios, columnasEncargados, completados: lineas.filter((l) => l.startsWith("- ")).length };
}
