import {
  Document,
  Image,
  Page,
  Path,
  StyleSheet,
  Svg,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import type { Tarea } from "@/lib/tipos";
import type { TipoInforme } from "@/lib/tipoInforme";
import { LOGO_TRAZOS, LOGO_VIEWBOX } from "@/lib/pdf-logo";
// Importar pdf.tsx registra las tipografías (Kargen y Roboto).
import { tituloCorto, type DatosPdf } from "@/lib/pdf";

/*
 * Documento compacto: sirve igual para un informe suelto que para varios juntos (tanda, día o mes).
 * - Un solo resumen corto (una línea por informe cuando son varios).
 * - Una sola tabla de tareas/trabajos por rubro, cada fila con la letra de su foto.
 * - Todas las fotos ordenadas al final, con su letra y las tareas que la nombran.
 */

const AZUL = "#2b4164";
const CORAL = "#ef4d36";
const CELESTE = "#1ab6ce";
const CELESTE_OSC = "#0f7f91";
const TEXTO = "#1f2a3a";
const GRIS = "#6b7686";
const LINEA = "#e6eaf0";
const FONDO = "#f4f6f9";

const s = StyleSheet.create({
  page: {
    paddingTop: 26,
    paddingBottom: 44,
    paddingHorizontal: 34,
    fontSize: 9,
    fontFamily: "Roboto",
    color: TEXTO,
  },
  pie: {
    position: "absolute",
    bottom: 16,
    left: 34,
    right: 34,
    fontSize: 7.5,
    color: GRIS,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: LINEA,
    paddingTop: 6,
  },
  h: {
    fontFamily: "Kargen",
    color: AZUL,
    fontSize: 12,
    marginBottom: 6,
    marginTop: 4,
  },
  sm: { fontSize: 7.5, color: GRIS },
  th: { fontSize: 7, color: GRIS, fontWeight: 500, letterSpacing: 0.6 },
});

export type DatosDocumento = {
  tipo: TipoInforme;
  /** "Tanda", "Día" o "Mes"; vacío si es un informe suelto */
  nivel?: string;
  /** Título del período (ej. "Viernes, 18 de diciembre de 2026"); si es un informe suelto, su propio título */
  titulo: string;
  obra: string;
  informes: DatosPdf[];
};

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
/** "17 de diciembre de 2026" → "17/12" */
function fechaCorta(larga: string) {
  const m = larga.match(/(\d{1,2}) de ([a-záéíóú]+)/i);
  const mes = m ? MESES.indexOf(m[2].toLowerCase()) : -1;
  return m && mes >= 0
    ? `${m[1].padStart(2, "0")}/${String(mes + 1).padStart(2, "0")}`
    : larga;
}
/** 0 → A, 25 → Z, 26 → AA */
const letra = (i: number): string =>
  i < 26
    ? String.fromCharCode(65 + i)
    : letra(Math.floor(i / 26) - 1) + letra(i % 26);
/** Primera oración, cortada si es muy larga. */
function primeraOracion(t: string, max = 160) {
  const o = (t.match(/^.*?[.!?](\s|$)/)?.[0] ?? t).trim();
  return o.length > max ? o.slice(0, max - 1).trimEnd() + "…" : o;
}
const num = (n: number) => String(n).replace(".", ",");
const partirRubro = (r: string) => {
  const m = r.match(/^\s*(\d+)\s*[-–]\s*(.*)$/);
  return m ? ([m[1], m[2]] as const) : (["", r] as const);
};

function Logo({ alto, color }: { alto: number; color: string }) {
  return (
    <Svg
      viewBox={LOGO_VIEWBOX}
      style={{ height: alto, width: (alto * 477.2) / 189.14 }}
    >
      {LOGO_TRAZOS.map((d, i) => (
        <Path key={i} d={d} fill={color} />
      ))}
    </Svg>
  );
}

function Pie() {
  return (
    <View style={s.pie} fixed>
      <Text>Licen · licen.ar</Text>
      <Text
        render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
      />
    </View>
  );
}

function Letras({ letras, color }: { letras: string[]; color: string }) {
  if (!letras.length) return <Text style={s.sm}>–</Text>;
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "center",
        alignItems: "flex-start",
      }}
    >
      {letras.map((l) => (
        <Text
          key={l}
          style={{
            fontFamily: "Kargen",
            fontSize: 8,
            lineHeight: 1,
            color: "white",
            backgroundColor: color,
            borderRadius: 3,
            paddingHorizontal: 3.5,
            paddingTop: 2,
            paddingBottom: 1.5,
            margin: 1,
          }}
        >
          {l}
        </Text>
      ))}
    </View>
  );
}

type Fila = { n: number; t: Tarea; fecha: string; letras: string[] };
type FotoDoc = {
  letra: string;
  f: DatosPdf["fotos"][number];
  fecha: string;
  autor: string;
  desc: string;
  tareas: number[];
  titulos: string[];
};

/** A: todo compacto con tira de fotos chicas al final · B: tabla con columna de fotos al costado · C: hoja de fotos completa con sus tareas */
export type Variante = "A" | "B" | "C";

function Fotos({
  fotos,
  cols,
  alto,
  color,
  semanal,
  conDesc,
}: {
  fotos: FotoDoc[];
  cols: number;
  alto: number;
  color: string;
  semanal: boolean;
  conDesc: boolean;
}) {
  const ancho = `${(100 - 2 * (cols - 1)) / cols}%`;
  const filas: FotoDoc[][] = [];
  for (let i = 0; i < fotos.length; i += cols)
    filas.push(fotos.slice(i, i + cols));
  const chica = cols >= 4 || cols === 1;
  return (
    <View style={{ marginTop: cols === 1 ? 0 : 12 }}>
      {filas.map((fila, k) => (
        <View key={k} wrap={false}>
          {k === 0 ? (
            <Text style={[s.h, cols === 1 ? { marginTop: 0 } : {}]}>Fotos</Text>
          ) : null}
          <View style={{ flexDirection: "row" }}>
            {fila.map((f, j) => (
              <View
                key={f.letra}
                style={{
                  width: ancho,
                  marginRight: j < cols - 1 ? "2%" : 0,
                  marginBottom: 8,
                }}
              >
                <View style={{ position: "relative" }}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image
                    src={f.f}
                    style={{
                      width: "100%",
                      height: alto,
                      objectFit: "cover",
                      borderRadius: 5,
                    }}
                  />
                  <Text
                    style={{
                      position: "absolute",
                      top: 4,
                      left: 4,
                      fontFamily: "Kargen",
                      fontSize: chica ? 10 : 12,
                      lineHeight: 1,
                      color: "white",
                      backgroundColor: color,
                      borderRadius: 3,
                      paddingHorizontal: 5,
                      paddingTop: 3,
                      paddingBottom: 2,
                    }}
                  >
                    {f.letra}
                  </Text>
                </View>
                <Text
                  style={{
                    marginTop: 3,
                    fontSize: chica ? 7 : 7.5,
                    color: GRIS,
                    lineHeight: 1.25,
                  }}
                >
                  {f.fecha}
                  {f.tareas.length
                    ? ` · ${semanal ? (f.tareas.length > 1 ? "Trabajos" : "Trabajo") : f.tareas.length > 1 ? "Tareas" : "Tarea"} ${f.tareas.join(", ")}`
                    : ""}
                </Text>
                {conDesc && f.desc ? (
                  <Text style={{ fontSize: 7, color: GRIS, lineHeight: 1.25 }}>
                    {f.desc}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}

function Documento({ d, variante }: { d: DatosDocumento; variante: Variante }) {
  const semanal = d.tipo === "semanal";
  const color = semanal ? CELESTE_OSC : CORAL;
  const varios = d.informes.length > 1;

  // Letras de fotos en orden: informe 1 (A, B…), informe 2 (…)
  const fotos: FotoDoc[] = [];
  const letrasDe: string[][] = d.informes.map((inf) =>
    inf.fotos.map((f, j) => {
      const l = letra(fotos.length);
      const desc =
        inf.contenido?.observaciones_fotos?.find((o) => o.foto === j + 1)
          ?.descripcion ?? "";
      fotos.push({
        letra: l,
        f,
        fecha: fechaCorta(inf.fecha),
        autor: inf.autor,
        desc: primeraOracion(desc, 130),
        tareas: [],
        titulos: [],
      });
      return l;
    }),
  );

  // Todas las tareas juntas, agrupadas por rubro
  const todas = d.informes.flatMap((inf, i) =>
    inf.tareas
      .filter((t) => t.incluir)
      .map((t) => {
        const nums = t.fotos?.length
          ? t.fotos
          : inf.fotos.length === 1
            ? [1]
            : [];
        return {
          t,
          fecha: fechaCorta(inf.fecha),
          letras: nums.map((n) => letrasDe[i][n - 1]).filter(Boolean),
        };
      }),
  );
  const grupos = new Map<string, typeof todas>();
  for (const x of todas) {
    const r = x.t.rubro?.trim() || "Otros";
    grupos.set(r, [...(grupos.get(r) ?? []), x]);
  }
  let n = 0;
  const rubros: [string, Fila[]][] = [...grupos.entries()]
    .sort(([a], [b]) =>
      a === "Otros"
        ? 1
        : b === "Otros"
          ? -1
          : a.localeCompare(b, "es", { numeric: true }),
    )
    .map(([r, lista]) => [r, lista.map((x) => ({ ...x, n: ++n }))]);
  for (const [, filas] of rubros)
    for (const f of filas)
      for (const l of f.letras)
        for (const x of fotos.filter((x) => x.letra === l)) {
          x.tareas.push(f.n);
          x.titulos.push(`${f.n}. ${f.t.titulo}`);
        }

  const fechas = new Set(todas.map((x) => x.fecha));
  const conFecha = fechas.size > 1;
  const urgentes = todas.filter((x) => x.t.prioridad === "urgente").length;
  const autores = [...new Set(d.informes.map((x) => x.autor).filter(Boolean))];

  const numeros: [string, string][] = [
    ...(varios
      ? [
          [String(d.informes.length), semanal ? "Partes" : "Informes"] as [
            string,
            string,
          ],
        ]
      : []),
    [
      String(todas.length),
      semanal
        ? todas.length === 1
          ? "Trabajo"
          : "Trabajos"
        : todas.length === 1
          ? "Tarea"
          : "Tareas",
    ],
    ...(!semanal && urgentes
      ? [
          [String(urgentes), urgentes === 1 ? "Urgente" : "Urgentes"] as [
            string,
            string,
          ],
        ]
      : []),
    [String(fotos.length), fotos.length === 1 ? "Foto" : "Fotos"],
  ];

  // Resumen: el del informe si es uno solo; si son varios, una línea por informe con sus fotos
  const resumenes = d.informes
    .map((inf, i) => ({
      letras: letrasDe[i],
      fecha: fechaCorta(inf.fecha),
      texto: inf.contenido?.resumen ?? "",
    }))
    .filter((r) => r.texto);
  const compacto = variante !== "C";
  // A tener en cuenta (solo informe de visita)
  const pendientes = semanal
    ? []
    : d.informes.flatMap((inf, i) =>
        (inf.contenido?.pendientes_y_riesgos ?? [])
          .slice(0, compacto ? (varios ? 1 : 2) : varios ? 2 : 4)
          .map((p) => ({
            letras: letrasDe[i],
            texto: compacto ? primeraOracion(p, 130) : p,
          })),
      );

  const maxLetras = Math.max(1, ...letrasDe.map((l) => l.length));
  const anchoLetras = Math.min(maxLetras, 4) * 14 + 8;

  const cols = semanal
    ? { n: 18, foto: 40, cant: 46, fecha: conFecha ? 36 : 0 }
    : { n: 18, foto: 40, cant: 40, enc: 78, pri: 50, fecha: conFecha ? 34 : 0 };

  const etiqueta = `${semanal ? (varios ? "PARTES SEMANALES" : "PARTE SEMANAL") : "INFORME DE VISITA"}${d.nivel ? ` · ${d.nivel.toUpperCase()}` : ""}`;

  const tabla = (
    <>
      {/* Tabla única de tareas / trabajos */}
      <Text style={s.h} minPresenceAhead={60}>
        {semanal ? "Trabajos realizados" : "Tareas a ejecutar"}
      </Text>
      <View
        style={{
          flexDirection: "row",
          borderBottomWidth: 1,
          borderBottomColor: AZUL,
          paddingBottom: 3,
        }}
        fixed={false}
      >
        <Text style={[s.th, { width: cols.n }]}>N°</Text>
        <Text style={[s.th, { flex: 1 }]}>
          {semanal ? "TRABAJO" : "TAREA"} · UBICACIÓN
        </Text>
        {conFecha ? (
          <Text style={[s.th, { width: cols.fecha }]}>FECHA</Text>
        ) : null}
        <Text
          style={[
            s.th,
            { width: cols.cant, textAlign: "right", paddingRight: 6 },
          ]}
        >
          CANT.
        </Text>
        {!semanal ? (
          <Text style={[s.th, { width: (cols as { enc: number }).enc }]}>
            ENCARGADO
          </Text>
        ) : null}
        {!semanal ? (
          <Text style={[s.th, { width: (cols as { pri: number }).pri }]}>
            PRIORIDAD
          </Text>
        ) : null}
        <Text style={[s.th, { width: cols.foto, textAlign: "center" }]}>
          FOTO
        </Text>
      </View>
      {rubros.map(([rubro, filas]) => {
        const [nro, nombre] = partirRubro(rubro);
        return (
          <View key={rubro}>
            {filas.map((f, i) => {
              const urg = f.t.prioridad === "urgente";
              return (
                <View key={f.n} wrap={false}>
                  {i === 0 ? (
                    <View
                      style={{
                        backgroundColor: semanal ? "#e9f8fb" : FONDO,
                        paddingVertical: 3,
                        paddingHorizontal: 6,
                        marginTop: 4,
                        flexDirection: "row",
                        justifyContent: "space-between",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: "Kargen",
                          fontSize: 8.5,
                          color: semanal ? CELESTE_OSC : AZUL,
                        }}
                      >
                        {nro ? `${nro} · ${nombre}` : nombre}
                      </Text>
                      <Text style={s.sm}>{filas.length}</Text>
                    </View>
                  ) : null}

                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      paddingVertical: compacto ? 2 : 4,
                      borderBottomWidth: 0.5,
                      borderBottomColor: LINEA,
                    }}
                  >
                    <Text style={{ width: cols.n, color: GRIS, fontSize: 8 }}>
                      {f.n}
                    </Text>
                    <View style={{ flex: 1, paddingRight: 6 }}>
                      <Text>
                        {f.t.titulo}
                        {compacto && f.t.ubicacion ? (
                          <Text style={{ color: GRIS, fontSize: 7.5 }}>
                            {" "}
                            · {f.t.ubicacion}
                          </Text>
                        ) : null}
                      </Text>
                      {!compacto && f.t.ubicacion ? (
                        <Text style={s.sm}>{f.t.ubicacion}</Text>
                      ) : null}
                    </View>
                    {conFecha ? (
                      <Text
                        style={{
                          width: cols.fecha,
                          fontSize: 8,
                          color: GRIS,
                        }}
                      >
                        {f.fecha}
                      </Text>
                    ) : null}
                    <Text
                      style={{
                        width: cols.cant,
                        textAlign: "right",
                        paddingRight: 6,
                        fontSize: 8.5,
                      }}
                    >
                      {f.t.cantidad != null
                        ? `${num(f.t.cantidad)} ${f.t.unidad ?? ""}`
                        : ""}
                    </Text>
                    {!semanal ? (
                      <Text
                        style={{
                          width: (cols as { enc: number }).enc,
                          fontSize: 8,
                        }}
                      >
                        {f.t.encargado ?? ""}
                      </Text>
                    ) : null}
                    {!semanal ? (
                      <Text
                        style={{
                          width: (cols as { pri: number }).pri,
                          fontSize: 7.5,
                          fontWeight: urg ? 700 : 400,
                          color: urg
                            ? CORAL
                            : f.t.prioridad === "alta"
                              ? CORAL
                              : GRIS,
                        }}
                      >
                        {f.t.prioridad.toUpperCase()}
                      </Text>
                    ) : null}
                    <View style={{ width: cols.foto, alignItems: "center" }}>
                      <Letras letras={f.letras} color={color} />
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        );
      })}

      {/* A tener en cuenta */}
      {pendientes.length ? (
        <View
          style={{
            backgroundColor: "#fff4f2",
            borderRadius: 8,
            padding: 10,
            marginTop: 12,
          }}
          wrap={pendientes.length > 8}
        >
          <Text style={[s.h, { marginTop: 0, fontSize: 11 }]}>
            A tener en cuenta
          </Text>
          {pendientes.map((p, i) => (
            <View key={i} style={{ flexDirection: "row", marginVertical: 1.5 }}>
              <View
                style={{
                  width: anchoLetras,
                  flexDirection: "row",
                  alignItems: "flex-start",
                }}
              >
                <Letras letras={p.letras} color={color} />
              </View>
              <Text style={{ flex: 1 }}>{p.texto}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );

  return (
    <Document title={`${d.titulo} - ${d.obra}`} author="Licen">
      <Page size="A4" style={s.page}>
        <View
          style={
            compacto
              ? { lineHeight: 1.25, fontSize: 8.5 }
              : { lineHeight: 1.35, fontSize: 9 }
          }
        >
          {/* Encabezado */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "flex-start",
            }}
          >
            <Logo alto={20} color={AZUL} />
            <View style={{ alignItems: "flex-end" }}>
              <Text
                style={{
                  fontFamily: "Kargen",
                  color,
                  fontSize: 11,
                  letterSpacing: 0.6,
                }}
              >
                {etiqueta}
              </Text>
              <Text style={s.sm}>{autores.join(", ")}</Text>
            </View>
          </View>

          {/* Banda de título con los números */}
          <View
            style={{
              marginTop: 10,
              marginBottom: 10,
              backgroundColor: semanal ? CELESTE : AZUL,
              borderRadius: 10,
              padding: 12,
              flexDirection: "row",
              alignItems: "center",
            }}
          >
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text
                style={{
                  fontFamily: "Kargen",
                  color: semanal ? AZUL : "white",
                  fontSize: 16,
                  lineHeight: 1.15,
                }}
              >
                {varios ? d.titulo : tituloCorto(d.titulo)}
              </Text>
              <Text
                style={{
                  color: semanal ? "white" : "#d6deea",
                  fontSize: 9,
                  marginTop: 3,
                }}
              >
                {d.obra}
                {!varios && d.informes[0]
                  ? ` · ${semanal ? "Semana al " : ""}${d.informes[0].fecha}`
                  : ""}
              </Text>
            </View>
            {numeros.map(([v, et], i) => (
              <View
                key={i}
                style={{
                  alignItems: "center",
                  width: 52,
                  marginLeft: 4,
                  backgroundColor: semanal ? "#ffffff33" : "#3d5579",
                  borderRadius: 7,
                  paddingVertical: 5,
                }}
              >
                <Text
                  style={{
                    fontFamily: "Kargen",
                    fontSize: 15,
                    color: et.startsWith("Urgente")
                      ? "#ffd0c8"
                      : semanal
                        ? AZUL
                        : "white",
                  }}
                >
                  {v}
                </Text>
                <Text
                  style={{ fontSize: 6.5, color: semanal ? AZUL : "#d6deea" }}
                >
                  {et}
                </Text>
              </View>
            ))}
          </View>

          {/* Resumen */}
          {resumenes.length ? (
            <View
              style={{
                backgroundColor: FONDO,
                borderRadius: 8,
                padding: 10,
                marginBottom: 10,
              }}
              wrap={resumenes.length > 8}
            >
              <Text style={[s.h, { marginTop: 0, fontSize: 11 }]}>Resumen</Text>
              {varios ? (
                resumenes.map((r, i) => (
                  <View
                    key={i}
                    style={{ flexDirection: "row", marginVertical: 1.5 }}
                  >
                    <View
                      style={{
                        width: anchoLetras,
                        flexDirection: "row",
                        alignItems: "flex-start",
                      }}
                    >
                      <Letras letras={r.letras} color={color} />
                    </View>
                    {conFecha ? (
                      <Text
                        style={[s.sm, { width: 28, fontSize: 8, marginTop: 1 }]}
                      >
                        {r.fecha}
                      </Text>
                    ) : null}
                    <Text style={{ flex: 1 }}>{primeraOracion(r.texto)}</Text>
                  </View>
                ))
              ) : (
                <Text>
                  {compacto
                    ? primeraOracion(resumenes[0].texto, 300)
                    : resumenes[0].texto}
                </Text>
              )}
            </View>
          ) : null}

          {variante === "B" ? (
            <View style={{ flexDirection: "row" }}>
              <View style={{ flex: 1 }}>{tabla}</View>
              {fotos.length ? (
                <View style={{ width: 140, marginLeft: 12 }}>
                  <Fotos
                    fotos={fotos}
                    cols={1}
                    alto={92}
                    color={color}
                    semanal={semanal}
                    conDesc={false}
                  />
                </View>
              ) : null}
            </View>
          ) : (
            <>
              {tabla}
              {variante === "C" && fotos.length ? (
                <View style={{ lineHeight: 1.3, fontSize: 8.5 }}>
                  {fotos.map((f, i) => (
                    <View key={f.letra} wrap={false}>
                      {i === 0 ? (
                        <View
                          style={{
                            flexDirection: "row",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginBottom: 10,
                            marginTop: 8,
                          }}
                        >
                          <Text style={[s.h, { margin: 0, fontSize: 14 }]}>
                            Registro fotográfico
                          </Text>
                          <Text style={s.sm}>{d.obra}</Text>
                        </View>
                      ) : null}
                      <View
                        style={{
                          flexDirection: "row",
                          marginBottom: 12,
                          borderBottomWidth: 0.5,
                          borderBottomColor: LINEA,
                          paddingBottom: 12,
                        }}
                      >
                        <View style={{ width: "48%", position: "relative" }}>
                          {/* eslint-disable-next-line jsx-a11y/alt-text */}
                          <Image
                            src={f.f}
                            style={{
                              width: "100%",
                              height: 160,
                              objectFit: "cover",
                              borderRadius: 6,
                            }}
                          />
                          <Text
                            style={{
                              position: "absolute",
                              top: 6,
                              left: 6,
                              fontFamily: "Kargen",
                              fontSize: 14,
                              lineHeight: 1,
                              color: "white",
                              backgroundColor: color,
                              borderRadius: 4,
                              paddingHorizontal: 7,
                              paddingTop: 4,
                              paddingBottom: 3,
                            }}
                          >
                            {f.letra}
                          </Text>
                        </View>
                        <View style={{ flex: 1, paddingLeft: 12 }}>
                          <Text
                            style={{
                              fontFamily: "Kargen",
                              color: AZUL,
                              fontSize: 12,
                            }}
                          >
                            Foto {f.letra}
                          </Text>
                          <Text style={[s.sm, { marginBottom: 6 }]}>
                            {f.fecha}
                            {f.autor ? ` · ${f.autor}` : ""}
                          </Text>
                          {f.desc ? (
                            <Text style={{ color: GRIS, marginBottom: 6 }}>
                              {f.desc}
                            </Text>
                          ) : null}
                          {f.titulos.length ? (
                            <>
                              <Text style={[s.th, { marginBottom: 2 }]}>
                                {semanal ? "TRABAJOS" : "TAREAS"}
                              </Text>
                              {f.titulos.map((t) => (
                                <Text key={t} style={{ marginBottom: 2 }}>
                                  {t}
                                </Text>
                              ))}
                            </>
                          ) : null}
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
              {variante === "A" && fotos.length ? (
                <Fotos
                  fotos={fotos}
                  cols={5}
                  alto={92}
                  color={color}
                  semanal={semanal}
                  conDesc={false}
                />
              ) : null}
            </>
          )}
        </View>
        <Pie />
      </Page>
    </Document>
  );
}

export function generarDocumento(d: DatosDocumento, variante: Variante = "C") {
  return renderToBuffer(<Documento d={d} variante={variante} />);
}
