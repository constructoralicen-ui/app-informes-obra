import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ContenidoInforme, Tarea } from "@/lib/tipos";
import type { TipoInforme } from "@/lib/tipoInforme";

// Colores de la marca (licen.ar)
const NAVY = "#2b4164";
const CORAL = "#ef4d36";
const TEAL = "#1ab6ce";
const GRIS = "#5f6368";

const s = StyleSheet.create({
  page: { padding: 32, fontSize: 10, fontFamily: "Helvetica", color: "#222" },
  banda: { backgroundColor: NAVY, color: "white", padding: 16, borderRadius: 6, marginBottom: 14 },
  marca: { fontSize: 18, fontFamily: "Helvetica-Bold", letterSpacing: 2 },
  tipo: { fontSize: 9, marginTop: 6, letterSpacing: 1 },
  titulo: { fontSize: 15, fontFamily: "Helvetica-Bold", marginTop: 4 },
  meta: { fontSize: 9, marginTop: 4, color: "#dfe6f0" },
  h2: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 12, marginBottom: 6, color: NAVY },
  p: { lineHeight: 1.4 },
  caja: { backgroundColor: "#f3f5f8", padding: 8, borderRadius: 4, marginTop: 6 },
  item: { flexDirection: "row", marginBottom: 3 },
  bullet: { width: 10 },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ccc", paddingVertical: 4 },
  cab: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: NAVY, paddingBottom: 3, fontFamily: "Helvetica-Bold" },
  fotos: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  foto: { width: "48.5%", marginBottom: 10 },
  img: { width: "100%", height: 170, objectFit: "cover", borderRadius: 4 },
  pie: { position: "absolute", bottom: 16, left: 32, right: 32, fontSize: 8, color: GRIS, flexDirection: "row", justifyContent: "space-between" },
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

function Lista({ items }: { items: string[] }) {
  return (
    <View>
      {items.map((t, i) => (
        <View key={i} style={s.item}>
          <Text style={s.bullet}>•</Text>
          <Text style={[s.p, { flex: 1 }]}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

/** Parte semanal: primero las fotos y después los trabajos realizados agrupados por rubro. */
function CuerpoSemanal({ d }: { d: DatosPdf }) {
  const grupos = new Map<string, Tarea[]>();
  for (const t of d.tareas.filter((x) => x.incluir)) {
    const r = t.rubro?.trim() || "Otros";
    grupos.set(r, [...(grupos.get(r) ?? []), t]);
  }
  const rubros = [...grupos.entries()].sort(([a], [b]) => (a === "Otros" ? 1 : b === "Otros" ? -1 : a.localeCompare(b)));
  return (
    <>
      {d.fotos.length ? (
        <View style={s.fotos}>
          {d.fotos.map((f, i) => (
            <View key={i} style={s.foto} wrap={false}>
              {/* eslint-disable-next-line jsx-a11y/alt-text */}
              <Image src={f} style={s.img} />
            </View>
          ))}
        </View>
      ) : null}
      <Text style={s.h2}>Trabajos realizados</Text>
      {rubros.map(([rubro, lista]) => (
        <View key={rubro} wrap={false} style={{ marginBottom: 8 }}>
          <Text style={{ fontFamily: "Helvetica-Bold", color: TEAL, marginBottom: 3, textTransform: "uppercase" }}>{rubro}</Text>
          <Lista
            items={lista.map((t) =>
              [t.titulo, t.cantidad != null ? `${t.cantidad} ${t.unidad ?? ""}`.trim() : "", t.subobra ?? "", t.ubicacion ?? ""]
                .filter(Boolean)
                .join(" · "),
            )}
          />
        </View>
      ))}
    </>
  );
}

function InformePdf({ d }: { d: DatosPdf }) {
  const semanal = d.tipo === "semanal";
  const c = d.contenido;
  const tareas = d.tareas.filter((t) => t.incluir);
  const cols = semanal
    ? [["Trabajo realizado", 4], ["SubObra", 2], ["Ubicación", 2], ["Cant.", 1.2], ["Rubro", 2]]
    : [["Tarea", 4], ["SubObra", 2], ["Ubicación", 2], ["Cant.", 1.2], ["Encargado", 2], ["Prioridad", 1.3]];
  return (
    <Document title={`${semanal ? "Parte semanal" : "Informe de visita"} - ${d.obra}`} author="Licen">
      <Page size="A4" style={s.page}>
        <View style={s.banda}>
          <Text style={s.marca}>LICEN</Text>
          <Text style={[s.tipo, { color: semanal ? TEAL : CORAL }]}>{semanal ? "PARTE SEMANAL" : "INFORME DE VISITA"}</Text>
          <Text style={s.titulo}>{d.titulo}</Text>
          <Text style={s.meta}>{d.obra} · {d.fecha} · {d.autor}</Text>
        </View>

        {semanal ? <CuerpoSemanal d={d} /> : null}

        {!semanal && c?.resumen ? (
          <>
            <Text style={s.h2}>Resumen</Text>
            <Text style={s.p}>{c.resumen}</Text>
            {c.avance_general ? <Text style={[s.p, s.caja]}>Avance general: {c.avance_general}</Text> : null}
          </>
        ) : null}

        {!semanal && c?.hallazgos?.length ? (
          <>
            <Text style={s.h2}>{semanal ? "Observaciones" : "Hallazgos por rubro"}</Text>
            <Lista items={c.hallazgos.map((h) => `${h.rubro}: ${h.descripcion}`)} />
          </>
        ) : null}

        {!semanal && tareas.length ? (
          <>
            <Text style={s.h2}>{semanal ? "Trabajos realizados" : "Tareas a ejecutar"}</Text>
            <View style={s.cab}>
              {cols.map(([h, f]) => <Text key={h} style={{ flex: f as number }}>{h}</Text>)}
            </View>
            {tareas.map((t) => {
              const valores: Record<string, string> = {
                "Trabajo realizado": t.titulo,
                Tarea: t.titulo,
                SubObra: t.subobra ?? "",
                Ubicación: t.ubicacion ?? "",
                "Cant.": t.cantidad != null ? `${t.cantidad} ${t.unidad ?? ""}` : "",
                Rubro: t.rubro ?? "",
                Encargado: t.encargado ?? "",
                Prioridad: t.prioridad,
              };
              return (
                <View key={t.id} style={s.fila} wrap={false}>
                  {cols.map(([h, f]) => <Text key={h} style={{ flex: f as number, paddingRight: 4 }}>{valores[h as string]}</Text>)}
                </View>
              );
            })}
          </>
        ) : null}

        {!semanal && c?.pendientes_y_riesgos?.length ? (
          <>
            <Text style={s.h2}>Pendientes y riesgos</Text>
            <Lista items={c.pendientes_y_riesgos} />
          </>
        ) : null}

        {!semanal && c?.proximos_pasos?.length ? (
          <>
            <Text style={s.h2}>Próximos pasos</Text>
            <Lista items={c.proximos_pasos} />
          </>
        ) : null}

        {!semanal && d.fotos.length ? (
          <>
            <Text style={s.h2} break={d.fotos.length > 2}>Registro fotográfico</Text>
            <View style={s.fotos}>
              {d.fotos.map((f, i) => (
                <View key={i} style={s.foto} wrap={false}>
                  {/* eslint-disable-next-line jsx-a11y/alt-text */}
                  <Image src={f} style={s.img} />
                  <Text style={{ fontSize: 8.5, marginTop: 3 }}>
                    Foto {i + 1}. {c?.observaciones_fotos.find((o) => o.foto === i + 1)?.descripcion ?? ""}
                  </Text>
                </View>
              ))}
            </View>
          </>
        ) : null}

        <View style={s.pie} fixed>
          <Text>Licen · licen.ar</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export function generarPdf(d: DatosPdf) {
  return renderToBuffer(<InformePdf d={d} />);
}
