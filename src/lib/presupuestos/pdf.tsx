import path from "node:path";
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_TRAZOS, LOGO_VIEWBOX } from "@/lib/pdf-logo";
import type { DatosExportacion } from "./exportar";
import { costoMateriales } from "./calculo";

const AZUL = "#2b4164";
const CELESTE_OSC = "#0f7f91";
const TEXTO = "#1f2a3a";
const GRIS = "#6b7686";
const LINEA = "#e6eaf0";
const FONDO = "#f4f6f9";

const fuentes = path.join(process.cwd(), "src/lib/pdf-fuentes");
// Liberation Sans Narrow: mismas medidas que Arial Narrow (que no se puede incluir en la app)
Font.register({
  family: "Narrow",
  fonts: [
    { src: path.join(fuentes, "LiberationSansNarrow-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fuentes, "LiberationSansNarrow-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((palabra) => [palabra]);

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number | null) => (n == null ? "" : n.toLocaleString("es-AR", { maximumFractionDigits: 3 }));

const s = StyleSheet.create({
  page: { paddingTop: 26, paddingBottom: 44, paddingHorizontal: 26, fontSize: 13, fontFamily: "Narrow", color: TEXTO },
  pie: {
    position: "absolute", bottom: 16, left: 26, right: 26, fontSize: 9, color: GRIS,
    borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 6, flexDirection: "row", justifyContent: "space-between",
  },
  h: { fontWeight: 700, color: AZUL, fontSize: 14 },
  sub: { fontSize: 13, color: GRIS, marginTop: 2 },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINEA, paddingVertical: 3.5 },
  cab: { flexDirection: "row", backgroundColor: AZUL, color: "white", fontWeight: 700, fontSize: 14, paddingVertical: 4 },
  rubro: { flexDirection: "row", backgroundColor: FONDO, paddingVertical: 4, marginTop: 6, fontWeight: 700, fontSize: 14 },
  der: { textAlign: "right" },
});

export async function presupuestoPdf(d: DatosExportacion) {
  const verMat = d.vista !== "mano_obra";
  const verMo = d.vista !== "material";
  // Anchos de columna (en %)
  // Anchos fijos en puntos (A4 apaisada: ~790 pt útiles); la tarea ocupa el resto
  const col = { item: 46, ubic: 82, unid: 40, cant: 52, pu: 92, total: 104 };
  const celdas = (v: { item: string; ubic: string; tarea: string; unid: string; cant: string; mat?: string; mo?: string; total: string }, negrita = false) => (
    <>
      <Text style={{ width: col.item, paddingLeft: 4 }}>{v.item}</Text>
      <Text style={{ width: col.ubic }}>{v.ubic}</Text>
      <Text style={{ flex: 1, paddingRight: 4 }}>{v.tarea}</Text>
      <Text style={{ width: col.unid }}>{v.unid}</Text>
      <Text style={[{ width: col.cant }, s.der]}>{v.cant}</Text>
      {verMat && <Text style={[{ width: col.pu }, s.der]}>{v.mat ?? ""}</Text>}
      {verMo && <Text style={[{ width: col.pu }, s.der]}>{v.mo ?? ""}</Text>}
      <Text style={[{ width: col.total, paddingRight: 4, fontWeight: negrita ? 700 : 400 }, s.der]}>{v.total}</Text>
    </>
  );

  const doc = (
    <Document title={`${d.soloMateriales ? "Materiales" : "Presupuesto"} ${d.titulo}`} author="Licen">
      {!d.soloMateriales && <Page size="A4" orientation="landscape" style={s.page}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
          <View>
            <Text style={s.h}>Presupuesto · {d.titulo}</Text>
            <Text style={s.sub}>Obra: {d.obra ?? "—"}   ·   {d.fecha}   ·   {d.nombreVista}   ·   Precios sin IVA</Text>
          </View>
          <Svg viewBox={LOGO_VIEWBOX} style={{ height: 26, width: (26 * 477.2) / 189.14 }}>
            {LOGO_TRAZOS.map((t, i) => <Path key={i} d={t} fill={AZUL} />)}
          </Svg>
        </View>

        <View style={s.cab} fixed>
          {celdas({ item: "ÍTEM", ubic: "UBICACIÓN", tarea: "TAREA", unid: "UNID.", cant: "CANT.", mat: "P.U. MAT.", mo: "P.U. M.O.", total: "TOTAL" })}
        </View>
        {d.grupos.map((g) => (
          <View key={g.clave}>
            <View style={s.rubro} wrap={false} minPresenceAhead={20}>
              <Text style={{ width: col.item, paddingLeft: 4, color: CELESTE_OSC }}>{g.codigo}</Text>
              <Text style={{ flex: 1 }}>{g.nombre}</Text>
              <Text style={{ width: 56, color: GRIS, fontWeight: 400, fontSize: 13 }}>{(g.incidencia * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %</Text>
              <Text style={[{ width: col.total, paddingRight: 4 }, s.der]}>{pesos(g.subtotal)}</Text>
            </View>
            {g.items.map((it) => (
              <View key={it.key} style={s.fila} wrap={false}>
                {celdas({
                  item: it.codigo,
                  ubic: it.ubicacion || "",
                  tarea: it.nombre,
                  unid: it.unidad,
                  cant: num(it.cantidad),
                  mat: pesos(it.precio_material),
                  mo: pesos(it.precio_mano_obra),
                  total: pesos(
                    Number(it.cantidad ?? 0) *
                      (d.vista === "material" ? it.precio_material : d.vista === "mano_obra" ? it.precio_mano_obra : it.precio_material + it.precio_mano_obra),
                  ),
                })}
              </View>
            ))}
          </View>
        ))}

        <View style={{ marginTop: 12, marginLeft: "auto", width: 300 }} wrap={false}>
          {d.vista === "ambos" && (
            <>
              <View style={[s.fila, { color: GRIS }]}><Text style={{ flex: 1 }}>Materiales</Text><Text>{pesos(d.totales.material)}</Text></View>
              <View style={[s.fila, { color: GRIS }]}><Text style={{ flex: 1 }}>Mano de obra</Text><Text>{pesos(d.totales.manoObra)}</Text></View>
            </>
          )}
          <View style={s.fila}><Text style={{ flex: 1, fontWeight: 700 }}>Subtotal sin IVA</Text><Text style={{ fontWeight: 700 }}>{pesos(d.totales.neto)}</Text></View>
          <View style={s.fila}><Text style={{ flex: 1 }}>IVA {(d.iva * 100).toLocaleString("es-AR")} %</Text><Text>{pesos(d.totales.iva)}</Text></View>
          <View style={[s.fila, { borderBottomWidth: 0, paddingTop: 6 }]}>
            <Text style={{ flex: 1, fontWeight: 700, color: AZUL, fontSize: 14 }}>Total + IVA</Text>
            <Text style={{ fontWeight: 700, color: AZUL, fontSize: 14 }}>{pesos(d.totales.total)}</Text>
          </View>
        </View>

        {d.notas ? (
          <View style={{ marginTop: 14 }} wrap={false}>
            <Text style={{ fontWeight: 700, fontSize: 14, marginBottom: 3 }}>Notas</Text>
            <Text>{d.notas}</Text>
          </View>
        ) : null}

        <View style={s.pie} fixed>
          <Text>Licen · licen.ar · Precios sin IVA salvo indicación</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>}
        {(d.soloMateriales || d.materiales.length > 0) && (
          <Page size="A4" orientation="landscape" style={s.page}>
            <Text style={[s.h, { marginBottom: 8 }]}>Listado de materiales{d.soloMateriales ? ` · ${d.titulo}` : ""}</Text>
            {d.soloMateriales && <Text style={[s.sub, { marginTop: 0, marginBottom: 8 }]}>Obra: {d.obra ?? "—"}   ·   {d.fecha}</Text>}
            <View style={s.cab}>
              <Text style={{ flex: 1, paddingLeft: 4 }}>MATERIAL</Text>
              <Text style={{ width: 60 }}>UNIDAD</Text>
              <Text style={[{ width: 90 }, s.der]}>CALCULADA</Text>
              <Text style={[{ width: 90 }, s.der]}>A COMPRAR</Text>
              <Text style={[{ width: 110 }, s.der]}>P.U. SIN IVA</Text>
              <Text style={[{ width: 120, paddingRight: 4 }, s.der]}>SUBT. SIN IVA</Text>
            </View>
            {d.materiales.map((m) => (
              <View key={`${m.material}|${m.unidad}`} style={s.fila} wrap={false}>
                <Text style={{ flex: 1, paddingLeft: 4 }}>{m.material}</Text>
                <Text style={{ width: 60 }}>{m.unidad}</Text>
                <Text style={[{ width: 90, color: GRIS }, s.der]}>{num(m.calculada)}</Text>
                <Text style={[{ width: 90, fontWeight: 700 }, s.der]}>{num(m.comprar)}</Text>
                <Text style={[{ width: 110, color: GRIS }, s.der]}>{m.precio == null ? "—" : pesos(m.precio)}</Text>
                <Text style={[{ width: 120, paddingRight: 4 }, s.der]}>{m.subtotal == null ? "—" : pesos(m.subtotal)}</Text>
              </View>
            ))}
            <View style={[s.fila, { borderBottomWidth: 0, paddingTop: 6 }]} wrap={false}>
              <Text style={{ flex: 1, paddingLeft: 4, fontWeight: 700, fontSize: 14 }}>Costo estimado de materiales (sin IVA)</Text>
              <Text style={[{ width: 120, paddingRight: 4, fontWeight: 700, fontSize: 14, color: AZUL }, s.der]}>{pesos(costoMateriales(d.materiales).total)}</Text>
            </View>
        <View style={s.pie} fixed>
          <Text>Licen · licen.ar · Precios sin IVA salvo indicación</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
          </Page>
        )}
    </Document>
  );
  return renderToBuffer(doc);
}
