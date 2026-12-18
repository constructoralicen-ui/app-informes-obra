import path from "node:path";
import { Document, Font, Image, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";
import type { TipoInforme } from "@/lib/tipoInforme";
import { LOGO_TRAZOS, LOGO_VIEWBOX } from "@/lib/pdf-logo";

// Colores de la marca (licen.ar)
const AZUL = "#2b4164";
const CORAL = "#ef4d36";
const CELESTE = "#1ab6ce";
const CELESTE_OSC = "#0f7f91";
const TEXTO = "#1f2a3a";
const GRIS = "#6b7686";
const LINEA = "#e6eaf0";
const FONDO = "#f4f6f9";

// Tipografías de la marca: Kargen (títulos) y Roboto (texto). Archivos en src/lib/pdf-fuentes.
const fuentes = path.join(process.cwd(), "src/lib/pdf-fuentes");
Font.register({ family: "Kargen", src: path.join(fuentes, "Kargen-Bold.ttf") });
Font.register({
  family: "Roboto",
  fonts: [
    { src: path.join(fuentes, "Roboto-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fuentes, "Roboto-Medium.ttf"), fontWeight: 500 },
    { src: path.join(fuentes, "Roboto-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((palabra) => [palabra]);

const s = StyleSheet.create({
  page: { paddingTop: 26, paddingBottom: 44, paddingHorizontal: 34, fontSize: 9.5, fontFamily: "Roboto", color: TEXTO },
  pie: {
    position: "absolute", bottom: 16, left: 34, right: 34, fontSize: 7.5, color: GRIS,
    borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 6,
    flexDirection: "row", justifyContent: "space-between",
  },
  card: { borderWidth: 0.75, borderColor: LINEA, borderRadius: 8, padding: 10, marginBottom: 8 },
  cardTit: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  cardH: { fontFamily: "Kargen", fontSize: 11, color: AZUL },
  cardEt: { fontSize: 7, color: GRIS, fontWeight: 500, letterSpacing: 0.8 },
  sm: { fontSize: 8, color: GRIS },
  chip: { fontSize: 7.5, backgroundColor: FONDO, borderRadius: 3, paddingVertical: 1.5, paddingHorizontal: 5, marginRight: 4, marginTop: 3, color: "#3d4a5c" },
  h: { fontFamily: "Kargen", color: AZUL, fontSize: 13, marginBottom: 8 },
});

export type DatosPdf = {
  tipo: TipoInforme;
  titulo: string;
  obra: string;
  fecha: string;
  autor: string;
  contenido: ContenidoInforme | null;
  tareas: Tarea[];
  fotos: { data: Buffer; format: "jpg" | "png" }[];
};

function Logo({ alto, color }: { alto: number; color: string }) {
  return (
    <Svg viewBox={LOGO_VIEWBOX} style={{ height: alto, width: (alto * 477.2) / 189.14 }}>
      {LOGO_TRAZOS.map((d, i) => <Path key={i} d={d} fill={color} />)}
    </Svg>
  );
}

/** "Informe de obra – Obra – Tema" → "Tema" (la obra ya figura aparte). */
export function tituloCorto(t: string) {
  const partes = t.split(/\s+[–—]\s+/).map((x) => x.trim()).filter(Boolean);
  return partes.length > 1 ? partes[partes.length - 1] : t;
}

const num = (n: number) => String(n).replace(".", ",");
const cantidad = (t: Tarea) => (t.cantidad != null ? `${num(t.cantidad)} ${t.unidad ?? ""}`.trim() : "");
/** "17 - PINTURA" → ["17", "PINTURA"] */
const partirRubro = (r: string) => {
  const m = r.match(/^\s*(\d+)\s*[-–]\s*(.*)$/);
  return m ? ([m[1], m[2]] as const) : (["", r] as const);
};

function enGrupos<T>(lista: T[], n: number): T[][] {
  const grupos: T[][] = [];
  for (let i = 0; i < lista.length; i += n) grupos.push(lista.slice(i, i + n));
  return grupos;
}

function Pie() {
  return (
    <View style={s.pie} fixed>
      <Text>Licen · licen.ar</Text>
      <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
    </View>
  );
}

function Foto({ f, alto }: { f: DatosPdf["fotos"][number]; alto: number }) {
  // eslint-disable-next-line jsx-a11y/alt-text
  return <Image src={f} style={{ width: "100%", height: alto, objectFit: "cover", borderRadius: 6 }} />;
}

function Card({ titulo, etiqueta, children, estilo, wrap = false }: { titulo: string; etiqueta?: string; children: React.ReactNode; estilo?: Style; wrap?: boolean }) {
  return (
    <View style={[s.card, estilo ?? {}]} wrap={wrap}>
      <View style={s.cardTit} minPresenceAhead={30}>
        <Text style={s.cardH}>{titulo}</Text>
        {etiqueta ? <Text style={s.cardEt}>{etiqueta}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Hallazgo({ rubro, descripcion }: { rubro: string; descripcion: string }) {
  const [nro, nombre] = partirRubro(rubro);
  return (
    <View wrap={false} style={{ flexDirection: "row", marginVertical: 3, alignItems: "flex-start" }}>
      <View style={{ width: 20, height: 20, borderRadius: 5, backgroundColor: "#e9f8fb", alignItems: "center", justifyContent: "center", marginRight: 7 }}>
        <Text style={{ fontFamily: "Kargen", color: CELESTE_OSC, fontSize: 8.5 }}>{nro || "•"}</Text>
      </View>
      <Text style={{ flex: 1 }}>
        <Text style={{ fontWeight: 700 }}>{nombre}: </Text>
        {descripcion}
      </Text>
    </View>
  );
}

/* ───────────── Informe de visita: diseño "Tablero" ───────────── */

function InformeVisita({ d }: { d: DatosPdf }) {
  const c = d.contenido;
  const tareas = d.tareas.filter((t) => t.incluir);
  const urgentes = tareas.filter((t) => t.prioridad === "urgente").length;
  const [primera, ...resto] = d.fotos;
  const descFoto = (n: number) => c?.observaciones_fotos?.find((o) => o.foto === n)?.descripcion ?? "";
  const pasos = c?.proximos_pasos ?? [];
  const riesgos = c?.pendientes_y_riesgos ?? [];

  return (
    <Page size="A4" style={s.page}>
      <View style={{ fontSize: 9.5, lineHeight: 1.4 }}>
      {/* Encabezado */}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
        <Logo alto={20} color={AZUL} />
        <View style={{ alignItems: "flex-end" }}>
          <Text style={{ fontFamily: "Kargen", color: CORAL, fontSize: 11, letterSpacing: 0.6 }}>INFORME DE VISITA</Text>
          <Text style={s.sm}>{d.fecha} · {d.autor}</Text>
        </View>
      </View>

      {/* Banda de título */}
      <View style={{ marginTop: 12, marginBottom: 12, backgroundColor: AZUL, borderRadius: 10, padding: 14, flexDirection: "row", alignItems: "center" }}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={{ fontFamily: "Kargen", color: "white", fontSize: 17, lineHeight: 1.15 }}>{tituloCorto(d.titulo)}</Text>
          <Text style={{ color: "#d6deea", fontSize: 9, marginTop: 4 }}>{d.obra}</Text>
        </View>
        <View style={{ backgroundColor: "#3d5579", borderRadius: 8, paddingVertical: 8, paddingHorizontal: 10, alignItems: "center", width: 96 }}>
          <Text style={{ fontFamily: "Kargen", color: "#ffd0c8", fontSize: 20 }}>{tareas.length}</Text>
          <Text style={{ color: "#d6deea", fontSize: 7.5 }}>{tareas.length === 1 ? "tarea nueva" : "tareas nuevas"}</Text>
          {urgentes ? <Text style={{ color: "#ffd0c8", fontSize: 7.5, fontWeight: 700 }}>{urgentes} urgente{urgentes > 1 ? "s" : ""}</Text> : null}
        </View>
      </View>

      {/* Como el diseño "Tablero": izquierda resumen, tareas y hallazgos; derecha foto, próximos pasos y riesgos. */}
      <View style={{ flexDirection: "row" }}>
        <View style={{ flex: 1.45, marginRight: 10 }}>
          {c?.resumen ? (
            <Card titulo="Resumen" etiqueta="ESTADO DE OBRA">
              <Text>{c.resumen}</Text>
              {c.avance_general ? (
                <View style={{ marginTop: 8, backgroundColor: "#e9f8fb", borderRadius: 6, padding: 7 }}>
                  <Text style={{ fontSize: 8.5 }}>
                    <Text style={{ fontWeight: 700, color: AZUL }}>Avance general: </Text>
                    {c.avance_general}
                  </Text>
                </View>
              ) : null}
            </Card>
          ) : null}
          {tareas.length ? (
            <Card titulo="Tareas a ejecutar" etiqueta={`${tareas.length} ${tareas.length === 1 ? "TAREA" : "TAREAS"}`} wrap={tareas.length > 8}>
              {tareas.map((t, i) => {
                const urg = t.prioridad === "urgente";
                const alta = t.prioridad === "alta";
                return (
                  <View key={t.id} wrap={false} style={{ flexDirection: "row", paddingVertical: 6, borderTopWidth: i ? 0.5 : 0, borderTopColor: LINEA }}>
                    <View style={{ width: 4, borderRadius: 2, backgroundColor: urg ? CORAL : alta ? "#f5a191" : LINEA, marginRight: 9 }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: 500, fontSize: 10 }}>{t.titulo}</Text>
                      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                        <Text style={[s.chip, urg ? { backgroundColor: CORAL, color: "white", fontWeight: 700 } : alta ? { backgroundColor: "#fde4e0", color: CORAL, fontWeight: 700 } : {}]}>
                          {t.prioridad.toUpperCase()}
                        </Text>
                        {t.encargado ? <Text style={s.chip}>Encargado: {t.encargado}</Text> : null}
                        {cantidad(t) ? <Text style={s.chip}>{cantidad(t)}</Text> : null}
                        {t.ubicacion ? <Text style={s.chip}>Ubicación: {t.ubicacion}</Text> : null}
                        {t.subobra ? <Text style={s.chip}>{t.subobra}</Text> : null}
                      </View>
                    </View>
                  </View>
                );
              })}
            </Card>
          ) : null}
          {c?.hallazgos?.length ? (
            <Card titulo="Hallazgos por rubro" wrap={c.hallazgos.length > 6}>
              {c.hallazgos.map((h, i) => <Hallazgo key={i} rubro={h.rubro} descripcion={h.descripcion} />)}
            </Card>
          ) : null}
        </View>
        <View style={{ flex: 1 }}>
          {primera ? (
            <Card titulo="Foto 1">
              <Foto f={primera} alto={185} />
              {descFoto(1) ? <Text style={[s.sm, { marginTop: 5, fontSize: 7.5 }]}>{descFoto(1)}</Text> : null}
            </Card>
          ) : null}
          {pasos.length ? (
            <Card titulo="Próximos pasos">
              {pasos.map((p, i) => (
                <View key={i} style={{ flexDirection: "row", marginVertical: 2 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: CELESTE, marginRight: 7, marginTop: 2.5 }} />
                  <Text style={{ flex: 1 }}>{p}</Text>
                </View>
              ))}
            </Card>
          ) : null}
          {riesgos.length ? (
            <Card titulo="Pendientes y riesgos" estilo={{ backgroundColor: "#fff4f2", borderColor: "#fbd3cc" }}>
              {riesgos.map((p, i) => (
                <View key={i} style={{ flexDirection: "row", marginVertical: 2 }}>
                  <View style={{ width: 5, height: 5, borderRadius: 1, backgroundColor: CORAL, marginRight: 7, marginTop: 4 }} />
                  <Text style={{ flex: 1 }}>{p}</Text>
                </View>
              ))}
            </Card>
          ) : null}
        </View>
      </View>

      {/* Resto de las fotos, de a dos por fila (el título va pegado a la primera fila) */}
      {enGrupos(resto, 2).map((fila, k) => (
        <View key={k} wrap={false}>
          {k === 0 ? <Text style={[s.h, { marginTop: 4 }]}>Más fotos</Text> : null}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {fila.map((f, j) => {
              const n = k * 2 + j + 2;
              return (
                <View key={j} style={[s.card, { width: "48.5%", padding: 8 }]}>
                  <Text style={[s.cardH, { fontSize: 9.5, marginBottom: 5 }]}>Foto {n}</Text>
                  <Foto f={f} alto={170} />
                  {descFoto(n) ? <Text style={[s.sm, { marginTop: 4 }]}>{descFoto(n)}</Text> : null}
                </View>
              );
            })}
          </View>
        </View>
      ))}
      </View>
      <Pie />
    </Page>
  );
}

/* ───────────── Parte semanal: diseño "Foto y números" ───────────── */

function ParteSemanal({ d }: { d: DatosPdf }) {
  const c = d.contenido;
  const trabajos = d.tareas.filter((x) => x.incluir);
  const grupos = new Map<string, Tarea[]>();
  for (const t of trabajos) {
    const r = t.rubro?.trim() || "Otros";
    grupos.set(r, [...(grupos.get(r) ?? []), t]);
  }
  const rubros = [...grupos.entries()].sort(([a], [b]) => (a === "Otros" ? 1 : b === "Otros" ? -1 : a.localeCompare(b, "es", { numeric: true })));
  const [primera, ...resto] = d.fotos;

  const numeros: [string, string][] = [
    [String(trabajos.length), trabajos.length === 1 ? "Trabajo realizado" : "Trabajos realizados"],
    [String(rubros.length), rubros.length === 1 ? "Rubro" : "Rubros"],
    [String(d.fotos.length), d.fotos.length === 1 ? "Foto" : "Fotos"],
  ];

  return (
    <Page size="A4" style={[s.page, { paddingTop: 0 }]}>
      <View style={{ fontSize: 9.5, lineHeight: 1.4 }}>
      {/* Banda celeste */}
      <View style={{ backgroundColor: CELESTE, marginHorizontal: -34, paddingHorizontal: 34, paddingTop: 24, paddingBottom: 18, marginBottom: 16 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Logo alto={18} color="#ffffff" />
          <Text style={{ backgroundColor: "white", color: "#0f8fa3", fontSize: 7.5, fontWeight: 700, letterSpacing: 1.5, paddingVertical: 3, paddingHorizontal: 9, borderRadius: 10 }}>
            PARTE SEMANAL
          </Text>
        </View>
        <Text style={{ fontFamily: "Kargen", color: AZUL, fontSize: 18, lineHeight: 1.15, marginTop: 14 }}>{tituloCorto(d.titulo)}</Text>
        <Text style={{ color: "white", fontSize: 9.5, marginTop: 4 }}>
          <Text style={{ fontWeight: 500 }}>{d.obra}</Text> · Semana al {d.fecha} · {d.autor}
        </Text>
      </View>

      {/* Foto principal + números + resumen */}
      <View style={{ flexDirection: "row", marginBottom: 14 }} wrap={false}>
        {primera ? (
          <View style={{ width: 215, marginRight: 16 }}>
            <Foto f={primera} alto={275} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {numeros.map(([n, l]) => (
              <View key={l} style={{ width: "31.5%", backgroundColor: FONDO, borderRadius: 8, padding: 9, marginBottom: 8 }}>
                <Text style={{ fontFamily: "Kargen", fontSize: 21, color: AZUL, lineHeight: 1 }}>{n}</Text>
                <Text style={[s.sm, { marginTop: 3 }]}>{l}</Text>
              </View>
            ))}
          </View>
          {c?.resumen ? (
            <View style={{ borderLeftWidth: 3, borderLeftColor: CELESTE, paddingLeft: 10, marginTop: 4 }}>
              <Text style={{ fontSize: 10, color: "#2d3a4f" }}>{c.resumen}</Text>
            </View>
          ) : null}
          {c?.avance_general ? <Text style={[s.sm, { marginTop: 8 }]}>Avance: {c.avance_general}</Text> : null}
        </View>
      </View>

      {/* Trabajos por rubro */}
      <Text style={s.h} minPresenceAhead={80}>Trabajos realizados</Text>
      {rubros.map(([rubro, lista]) => {
        const [nro, nombre] = partirRubro(rubro);
        return (
          <View key={rubro} style={{ borderWidth: 0.75, borderColor: LINEA, borderRadius: 8, marginBottom: 10 }}>
            <View style={{ backgroundColor: AZUL, borderTopLeftRadius: 7, borderTopRightRadius: 7, paddingVertical: 6, paddingHorizontal: 11, flexDirection: "row", justifyContent: "space-between" }} minPresenceAhead={30}>
              <Text style={{ fontFamily: "Kargen", color: "white", fontSize: 10 }}>{nro ? `${nro} · ${nombre}` : nombre}</Text>
              <Text style={{ color: "#c9d3e2", fontSize: 8 }}>{lista.length} {lista.length === 1 ? "trabajo" : "trabajos"}</Text>
            </View>
            {lista.map((t, i) => {
              const extra = [t.subobra, t.ubicacion].filter(Boolean).join(" · ");
              return (
                <View key={t.id} wrap={false} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 7, paddingHorizontal: 11, borderTopWidth: i ? 0.5 : 0, borderTopColor: LINEA }}>
                  <View style={{ width: 13, height: 13, borderRadius: 7, backgroundColor: "#e2f6f9", alignItems: "center", justifyContent: "center", marginRight: 8 }}>
                    <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: CELESTE }} />
                  </View>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text>{t.titulo}</Text>
                    {extra ? <Text style={s.sm}>{extra}</Text> : null}
                  </View>
                  {t.cantidad != null ? (
                    <Text style={{ width: 62, textAlign: "right" }}>
                      <Text style={{ fontFamily: "Kargen", color: AZUL, fontSize: 11 }}>{num(t.cantidad)}</Text>
                      <Text style={{ fontSize: 7.5, color: GRIS }}> {t.unidad ?? ""}</Text>
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}

      {/* Resto de las fotos, de a tres por fila (el título va pegado a la primera fila) */}
      {enGrupos(resto, 3).map((fila, k) => (
        <View key={k} wrap={false}>
          {k === 0 ? <Text style={[s.h, { marginTop: 4 }]}>Más fotos de la semana</Text> : null}
          <View style={{ flexDirection: "row" }}>
            {fila.map((f, j) => (
              <View key={j} style={{ width: "32%", marginRight: j < 2 ? "2%" : 0, marginBottom: 8 }}>
                <Foto f={f} alto={160} />
              </View>
            ))}
          </View>
        </View>
      ))}
      </View>
      <Pie />
    </Page>
  );
}

function InformePdf({ d }: { d: DatosPdf }) {
  const semanal = d.tipo === "semanal";
  return (
    <Document title={`${semanal ? "Parte semanal" : "Informe de visita"} - ${d.obra}`} author="Licen">
      {semanal ? <ParteSemanal d={d} /> : <InformeVisita d={d} />}
    </Document>
  );
}

export function generarPdf(d: DatosPdf) {
  return renderToBuffer(<InformePdf d={d} />);
}

/* ───────────── Varios informes juntos (tanda, día o mes) ───────────── */

export type DatosGrupo = {
  tipo: TipoInforme;
  /** "Tanda", "Día" o "Mes" */
  nivel: string;
  titulo: string;
  obra: string;
  informes: DatosPdf[];
};

/** Portada con el resumen general y el índice; después cada informe con su propio diseño. */
function Portada({ g }: { g: DatosGrupo }) {
  const semanal = g.tipo === "semanal";
  const color = semanal ? CELESTE_OSC : CORAL;
  const tareas = g.informes.flatMap((d) => d.tareas.filter((t) => t.incluir));
  const urgentes = tareas.filter((t) => t.prioridad === "urgente").length;
  const fotos = g.informes.reduce((n, d) => n + d.fotos.length, 0);
  const autores = [...new Set(g.informes.map((d) => d.autor).filter(Boolean))];
  const porRubro = new Map<string, number>();
  for (const t of tareas) porRubro.set(t.rubro?.trim() || "Otros", (porRubro.get(t.rubro?.trim() || "Otros") ?? 0) + 1);
  const rubros = [...porRubro.entries()].sort((a, b) => b[1] - a[1]);
  const numeros: [string, string][] = [
    [String(g.informes.length), semanal ? (g.informes.length === 1 ? "Parte" : "Partes") : g.informes.length === 1 ? "Informe" : "Informes"],
    [String(tareas.length), semanal ? "Trabajos" : "Tareas"],
    [String(fotos), fotos === 1 ? "Foto" : "Fotos"],
    ...(!semanal && urgentes ? [[String(urgentes), urgentes === 1 ? "Urgente" : "Urgentes"] as [string, string]] : []),
  ];

  return (
    <Page size="A4" style={s.page}>
      <View style={{ fontSize: 9.5, lineHeight: 1.4 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <Logo alto={20} color={AZUL} />
          <View style={{ alignItems: "flex-end" }}>
            <Text style={{ fontFamily: "Kargen", color, fontSize: 11, letterSpacing: 0.6 }}>
              {semanal ? "PARTES SEMANALES" : "INFORME DE VISITA"} · {g.nivel.toUpperCase()}
            </Text>
            {autores.length ? <Text style={s.sm}>{autores.join(", ")}</Text> : null}
          </View>
        </View>

        <View style={{ marginTop: 12, marginBottom: 12, backgroundColor: semanal ? CELESTE : AZUL, borderRadius: 10, padding: 14 }}>
          <Text style={{ fontFamily: "Kargen", color: semanal ? AZUL : "white", fontSize: 18, lineHeight: 1.15 }}>{g.titulo}</Text>
          <Text style={{ color: semanal ? "white" : "#d6deea", fontSize: 9.5, marginTop: 4 }}>{g.obra}</Text>
        </View>

        <View style={{ flexDirection: "row", marginBottom: 10 }}>
          {numeros.map(([n, et], i) => (
            <View key={i} style={{ flex: 1, backgroundColor: FONDO, borderRadius: 8, padding: 8, alignItems: "center", marginRight: i < numeros.length - 1 ? 6 : 0 }}>
              <Text style={{ fontFamily: "Kargen", fontSize: 18, color: i === 3 ? CORAL : AZUL }}>{n}</Text>
              <Text style={s.sm}>{et}</Text>
            </View>
          ))}
        </View>

        {rubros.length ? (
          <Card titulo={semanal ? "Trabajos por rubro" : "Tareas por rubro"}>
            {rubros.map(([r, n]) => (
              <View key={r} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 2, borderBottomWidth: 0.5, borderBottomColor: LINEA }}>
                <Text>{r}</Text>
                <Text style={{ fontWeight: 700, color: AZUL }}>{n}</Text>
              </View>
            ))}
          </Card>
        ) : null}

        <Card titulo="Contenido" etiqueta={`${g.informes.length} ${semanal ? "PARTES" : "INFORMES"}`} wrap>
          {g.informes.map((d, i) => {
            const n = d.tareas.filter((t) => t.incluir).length;
            return (
              <View key={i} wrap={false} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4, borderBottomWidth: 0.5, borderBottomColor: LINEA }}>
                <Text style={{ fontFamily: "Kargen", color, width: 22 }}>{i + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: 500 }}>{d.titulo}</Text>
                  <Text style={s.sm}>{d.fecha}{d.autor ? ` · ${d.autor}` : ""}</Text>
                </View>
                <Text style={s.sm}>{n} {semanal ? (n === 1 ? "trabajo" : "trabajos") : n === 1 ? "tarea" : "tareas"}</Text>
              </View>
            );
          })}
        </Card>
      </View>
      <Pie />
    </Page>
  );
}

export function generarPdfGrupo(g: DatosGrupo) {
  return renderToBuffer(
    <Document title={`${g.titulo} - ${g.obra}`} author="Licen">
      <Portada g={g} />
      {g.informes.map((d, i) => (d.tipo === "semanal" ? <ParteSemanal key={i} d={d} /> : <InformeVisita key={i} d={d} />))}
    </Document>,
  );
}
