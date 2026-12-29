import path from "node:path";
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_TRAZOS, LOGO_VIEWBOX } from "@/lib/pdf-logo";
import { lineasNovedades, tituloObras, type Extracto, type Planilla } from "./exportar";

const AZUL = "#2b4164";
const TEXTO = "#1f2a3a";
const GRIS = "#6b7686";
const LINEA = "#e6eaf0";
const FONDO = "#f4f6f9";

const fuentes = path.join(process.cwd(), "src/lib/pdf-fuentes");
Font.register({
  family: "Narrow",
  fonts: [
    { src: path.join(fuentes, "LiberationSansNarrow-Regular.ttf"), fontWeight: 400 },
    { src: path.join(fuentes, "LiberationSansNarrow-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((palabra) => [palabra]);

const entero = (n: number) => (n ? n.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }) : "");
const pesos = (n: number) => n.toLocaleString("es-AR", { style: "currency", currency: "ARS" });

const s = StyleSheet.create({
  page: { paddingTop: 26, paddingBottom: 40, paddingHorizontal: 26, fontSize: 8.5, fontFamily: "Narrow", color: TEXTO },
  pie: {
    position: "absolute", bottom: 16, left: 26, right: 26, fontSize: 8, color: GRIS,
    borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 5, flexDirection: "row", justifyContent: "space-between",
  },
  cab: { flexDirection: "row", backgroundColor: AZUL, color: "white", fontWeight: 700, paddingVertical: 4, alignItems: "center" },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINEA, paddingVertical: 3 },
  total: { flexDirection: "row", backgroundColor: FONDO, fontWeight: 700, paddingVertical: 4 },
  der: { textAlign: "right", paddingRight: 3 },
});

function Encabezado({ titulo, detalle }: { titulo: string; detalle: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 12 }}>
      <View>
        <Text style={{ fontWeight: 700, color: AZUL, fontSize: 16 }}>{titulo}</Text>
        <Text style={{ fontSize: 11, color: GRIS, marginTop: 3 }}>{detalle}</Text>
      </View>
      <Svg viewBox={LOGO_VIEWBOX} style={{ height: 26, width: (26 * 477.2) / 189.14 }}>
        {LOGO_TRAZOS.map((t, i) => <Path key={i} d={t} fill={AZUL} />)}
      </Svg>
    </View>
  );
}
const Pie = () => (
  <View style={s.pie} fixed>
    <Text>Licen</Text>
    <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
  </View>
);

/** Planilla del mes en A3 apaisada. Los importes van sin centavos para que entren todas las columnas. */
export function planillaPdf(p: Planilla) {
  const fila = (nombre: string, razones: string[], valores: string[]) => (
    <>
      <Text style={{ width: 200, paddingLeft: 4, paddingRight: 4 }}>{nombre}</Text>
      {razones.map((v, i) => <Text key={`r${i}`} style={[s.der, { width: 60, fontWeight: 700 }]}>{v}</Text>)}
      {valores.map((v, i) => <Text key={i} style={[s.der, { flex: 1 }]}>{v}</Text>)}
    </>
  );
  const vacias = p.razones.map(() => "");
  const totalRazon = p.razones.map((r) => entero(p.obras.reduce((a, o) => a + (o.razon[r] ?? 0), 0)));
  const general = p.totales.reduce((a, b) => a + b, 0);
  return renderToBuffer(
    <Document title={`Honorarios ${p.mes}`} author="Licen">
      <Page size="A3" orientation="landscape" style={s.page}>
        <Encabezado titulo={`Honorarios · ${p.mes}`} detalle={`Total ${pesos(general)}`} />
        <View style={s.cab} fixed>{fila("OBRA", p.razones, p.columnas.map((c) => c.nombre))}</View>
        {p.resumen.map((r) => <View key={r.nombre} style={s.fila} wrap={false}>{fila(r.nombre, vacias, r.valores.map(entero))}</View>)}
        <View style={s.fila} wrap={false}>{fila("Razón social", vacias, p.columnas.map((c) => p.razonDe[c.colaborador_id]))}</View>
        <View style={s.total} wrap={false}>{fila("Total por colaborador", vacias, p.totales.map(entero))}</View>
        {p.pago.map((r) => <View key={r.nombre} style={s.fila} wrap={false}>{fila(r.nombre, vacias, r.valores.map(entero))}</View>)}
        <View style={{ marginBottom: 8 }} />
        {p.obras.map((o) => (
          <View key={o.id} style={s.fila} wrap={false}>{fila(o.nombre, p.razones.map((r) => entero(o.razon[r] ?? 0)), o.importes.map(entero))}</View>
        ))}
        <View style={s.total} wrap={false}>{fila("Total", totalRazon, p.columnas.map((_, i) => entero(p.obras.reduce((a, o) => a + o.importes[i], 0))))}</View>
        <Pie />
      </Page>
    </Document>,
  );
}

export function extractoPdf(e: Extracto) {
  const fila = (nombre: string, detalle: string, importe: number, i: number) => (
    <View key={i} style={[s.fila, { paddingVertical: 5 }]} wrap={false}>
      <Text style={{ width: 170, paddingLeft: 4 }}>{nombre}</Text>
      <Text style={{ flex: 1, color: GRIS, paddingRight: 6 }}>{detalle}</Text>
      <Text style={[s.der, { width: 110 }]}>{pesos(importe)}</Text>
    </View>
  );
  return renderToBuffer(
    <Document title={`Honorarios ${e.mes} ${e.colaborador.nombre}`} author="Licen">
      <Page size="A4" style={[s.page, { fontSize: 11 }]}>
        <Encabezado titulo={e.colaborador.nombre} detalle={`Honorarios de ${e.mes.toLowerCase()}   ·   Factura a ${e.honorario.razon_social}`} />
        {fila("Honorario base", "", e.total.base, -1)}
        {lineasNovedades(e).map((l, i) => fila(l.nombre, l.detalle, l.importe, i))}
        {e.total.iva ? fila("IVA", "", e.total.iva, -2) : null}
        <View style={[s.total, { fontSize: 13, paddingVertical: 7 }]}>
          <Text style={{ flex: 1, paddingLeft: 4 }}>Total a facturar</Text>
          <Text style={s.der}>{pesos(e.total.neto + e.total.iva)}</Text>
        </View>
        {e.obras.length ? <Text style={{ fontWeight: 700, color: AZUL, fontSize: 13, marginTop: 18, marginBottom: 5 }}>{tituloObras(e)}</Text> : null}
        {e.obras.map((o, i) => (
          <View key={i} style={s.fila} wrap={false}>
            <Text style={{ flex: 1, paddingLeft: 4 }}>{o.nombre}</Text>
            <Text style={s.der}>{pesos(o.importe)}</Text>
          </View>
        ))}
        <Pie />
      </Page>
    </Document>,
  );
}
