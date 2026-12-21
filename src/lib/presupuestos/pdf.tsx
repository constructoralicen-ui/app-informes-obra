import path from "node:path";
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_TRAZOS, LOGO_VIEWBOX } from "@/lib/pdf-logo";
import type { DatosExportacion } from "./exportar";

const AZUL = "#2b4164";
const CELESTE_OSC = "#0f7f91";
const TEXTO = "#1f2a3a";
const GRIS = "#6b7686";
const LINEA = "#e6eaf0";
const FONDO = "#f4f6f9";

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

const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (n: number | null) => (n == null ? "" : n.toLocaleString("es-AR", { maximumFractionDigits: 3 }));

const s = StyleSheet.create({
  page: { paddingTop: 26, paddingBottom: 44, paddingHorizontal: 30, fontSize: 8.5, fontFamily: "Roboto", color: TEXTO },
  pie: {
    position: "absolute", bottom: 16, left: 30, right: 30, fontSize: 7.5, color: GRIS,
    borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 6, flexDirection: "row", justifyContent: "space-between",
  },
  h: { fontFamily: "Kargen", color: AZUL, fontSize: 16 },
  sub: { fontSize: 9, color: GRIS, marginTop: 2 },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINEA, paddingVertical: 3.5 },
  cab: { flexDirection: "row", backgroundColor: AZUL, color: "white", fontWeight: 700, fontSize: 7, paddingVertical: 4 },
  rubro: { flexDirection: "row", backgroundColor: FONDO, paddingVertical: 4, marginTop: 6, fontWeight: 700 },
  der: { textAlign: "right" },
});

export async function presupuestoPdf(d: DatosExportacion) {
  const verMat = d.vista !== "mano_obra";
  const verMo = d.vista !== "material";
  // Anchos de columna (en %)
  const col = {
    item: "7%",
    ubic: "11%",
    unid: "6%",
    cant: "7%",
    pu: "10%",
    total: "11%",
  };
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
    <Document title={`Presupuesto ${d.titulo}`} author="Licen">
      <Page size="A4" orientation="landscape" style={s.page}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
          <View>
            <Text style={s.h}>Presupuesto · {d.titulo}</Text>
            <Text style={s.sub}>Obra: {d.obra ?? "—"}   ·   {d.fecha}   ·   {d.nombreVista}</Text>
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
              <Text style={{ width: "8%", color: GRIS, fontWeight: 400 }}>{(g.incidencia * 100).toLocaleString("es-AR", { maximumFractionDigits: 1 })} %</Text>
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

        <View style={{ marginTop: 12, marginLeft: "auto", width: 230 }} wrap={false}>
          {d.vista === "ambos" && (
            <>
              <View style={[s.fila, { color: GRIS }]}><Text style={{ flex: 1 }}>Materiales</Text><Text>{pesos(d.totales.material)}</Text></View>
              <View style={[s.fila, { color: GRIS }]}><Text style={{ flex: 1 }}>Mano de obra</Text><Text>{pesos(d.totales.manoObra)}</Text></View>
            </>
          )}
          <View style={s.fila}><Text style={{ flex: 1, fontWeight: 700 }}>Subtotal</Text><Text style={{ fontWeight: 700 }}>{pesos(d.totales.neto)}</Text></View>
          <View style={s.fila}><Text style={{ flex: 1 }}>IVA {(d.iva * 100).toLocaleString("es-AR")} %</Text><Text>{pesos(d.totales.iva)}</Text></View>
          <View style={[s.fila, { borderBottomWidth: 0, paddingTop: 6 }]}>
            <Text style={{ flex: 1, fontFamily: "Kargen", color: AZUL, fontSize: 11 }}>Total + IVA</Text>
            <Text style={{ fontFamily: "Kargen", color: AZUL, fontSize: 11 }}>{pesos(d.totales.total)}</Text>
          </View>
        </View>

        {d.notas ? (
          <View style={{ marginTop: 14 }} wrap={false}>
            <Text style={{ fontWeight: 700, marginBottom: 3 }}>Notas</Text>
            <Text>{d.notas}</Text>
          </View>
        ) : null}

        {d.materiales.length > 0 && (
          <View break>
            <Text style={[s.h, { fontSize: 13, marginBottom: 8 }]}>Listado de materiales</Text>
            <View style={s.cab}>
              <Text style={{ width: "55%", paddingLeft: 4 }}>MATERIAL</Text>
              <Text style={{ width: "15%" }}>UNIDAD</Text>
              <Text style={[{ width: "15%" }, s.der]}>CALCULADA</Text>
              <Text style={[{ width: "15%", paddingRight: 4 }, s.der]}>A COMPRAR</Text>
            </View>
            {d.materiales.map((m) => (
              <View key={`${m.material}|${m.unidad}`} style={s.fila} wrap={false}>
                <Text style={{ width: "55%", paddingLeft: 4 }}>{m.material}</Text>
                <Text style={{ width: "15%" }}>{m.unidad}</Text>
                <Text style={[{ width: "15%", color: GRIS }, s.der]}>{num(m.calculada)}</Text>
                <Text style={[{ width: "15%", paddingRight: 4, fontWeight: 700 }, s.der]}>{num(m.comprar)}</Text>
              </View>
            ))}
          </View>
        )}

        <View style={s.pie} fixed>
          <Text>Licen · licen.ar · Precios sin IVA salvo indicación</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
  return renderToBuffer(doc);
}
