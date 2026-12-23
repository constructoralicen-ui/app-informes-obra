import path from "node:path";
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { LOGO_TRAZOS, LOGO_VIEWBOX } from "@/lib/pdf-logo";
import { COSTO_FINAL, FILAS_CONDICIONES, porcentaje, precioTotal, textoCondicion } from "./calculo";
import type { DatosExportacion } from "./exportar";

const AZUL = "#2b4164";
const TEXTO = "#1f2a3a";
const GRIS = "#6b7686";
const LINEA = "#dfe4eb";
const FONDO = "#eef1f5";
const GANADOR = "#d9f2e3";

const fuentes = path.join(process.cwd(), "src/lib/pdf-fuentes");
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
  page: { paddingTop: 24, paddingBottom: 42, paddingHorizontal: 22, fontFamily: "Narrow", color: TEXTO },
  fila: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: LINEA },
  celda: { paddingVertical: 3, paddingHorizontal: 3 },
  der: { textAlign: "right" },
  negrita: { fontWeight: 700 },
  pie: {
    position: "absolute", bottom: 16, left: 22, right: 22, fontSize: 9, color: GRIS,
    borderTopWidth: 0.5, borderTopColor: LINEA, paddingTop: 6, flexDirection: "row", justifyContent: "space-between",
  },
});

export async function comparativaPdf(d: DatosExportacion) {
  const n = d.proveedores.length;
  // Con muchos proveedores no entran en A4: se agranda la hoja en lugar de achicar la letra hasta que no se lea
  const hoja = n <= 4 ? "A4" : n <= 7 ? "A3" : "A2";
  const letra = n <= 3 ? 11 : 9.5;
  const anchoUnidad = 34;
  const anchoCantidad = 46;
  const anchoPrecio = n <= 3 ? 88 : 72;
  const fondoDe = (p: DatosExportacion["proveedores"][number]) => (p.ganador ? { backgroundColor: GANADOR, color: TEXTO } : {});
  const borde = { borderLeftWidth: 0.5, borderLeftColor: LINEA };

  /** Fila de abajo de la tabla: un texto y un valor por proveedor. */
  const filaPie = (texto: string, valor: (p: DatosExportacion["proveedores"][number]) => string, destacada = false) => (
    <View key={texto} style={[s.fila, destacada ? { backgroundColor: FONDO, fontWeight: 700 } : {}]} wrap={false}>
      <Text style={[s.celda, { flex: 1 }]}>{texto}</Text>
      {d.proveedores.map((p) => (
        <Text key={p.id} style={[s.celda, s.der, borde, { width: anchoPrecio * 2 }, destacada ? fondoDe(p) : {}]}>{valor(p)}</Text>
      ))}
    </View>
  );

  return renderToBuffer(
    <Document title={d.nombre} author="Licen">
      <Page size={hoja} orientation="landscape" style={[s.page, { fontSize: letra }]}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
          <View style={{ flex: 1, paddingRight: 12 }}>
            <Text style={{ fontWeight: 700, color: AZUL, fontSize: 14 }}>{d.nombre}</Text>
            <Text style={{ fontSize: 12, color: GRIS, marginTop: 2 }}>Obra: {d.obra ?? "—"}   ·   Fecha: {d.fecha}   ·   Precios unitarios y totales por tarea sin IVA</Text>
            {(d.rubro || d.subobra) && <Text style={{ fontSize: 12, color: GRIS, marginTop: 2 }}>{[d.rubro && `Rubro: ${d.rubro}`, d.subobra && `SubObra: ${d.subobra}`].filter(Boolean).join("   ·   ")}</Text>}
          </View>
          <Svg viewBox={LOGO_VIEWBOX} style={{ height: 26, width: (26 * 477.2) / 189.14 }}>
            {LOGO_TRAZOS.map((t, i) => <Path key={i} d={t} fill={AZUL} />)}
          </Svg>
        </View>

        <View fixed>
          <View style={[s.fila, s.negrita]}>
            <Text style={[s.celda, { flex: 1 }]} />
            {d.proveedores.map((p) => (
              <Text key={p.id} style={[s.celda, borde, { width: anchoPrecio * 2, textAlign: "center" }, fondoDe(p)]}>{p.titulo}{p.ganador ? " · GANADOR" : ""}</Text>
            ))}
          </View>
          <View style={[s.negrita, { flexDirection: "row", backgroundColor: AZUL, color: "white", fontSize: letra - 1 }]}>
            <Text style={[s.celda, { flex: 1 }]}>TAREAS</Text>
            <Text style={[s.celda, { width: anchoUnidad }]}>U</Text>
            <Text style={[s.celda, s.der, { width: anchoCantidad }]}>CANT.</Text>
            {d.proveedores.map((p) => (
              <View key={p.id} style={{ flexDirection: "row", width: anchoPrecio * 2 }}>
                <Text style={[s.celda, s.der, { width: anchoPrecio }]}>P. UNITARIO</Text>
                <Text style={[s.celda, s.der, { width: anchoPrecio }]}>P. TOTAL</Text>
              </View>
            ))}
          </View>
        </View>
        {d.tareas.map((t) => (
          <View key={t.id} style={s.fila} wrap={false}>
            <Text style={[s.celda, { flex: 1 }]}>{t.nombre}</Text>
            <Text style={[s.celda, { width: anchoUnidad }]}>{t.unidad}</Text>
            <Text style={[s.celda, s.der, { width: anchoCantidad }]}>{num(t.cantidad)}</Text>
            {d.proveedores.map((p) => {
              const precio = t.precios[p.id];
              return (
                <View key={p.id} style={[borde, { flexDirection: "row", width: anchoPrecio * 2 }]}>
                  <Text style={[s.celda, s.der, { width: anchoPrecio, color: GRIS }]}>{precio ? pesos(precio) : "—"}</Text>
                  <Text style={[s.celda, s.der, { width: anchoPrecio }]}>{precio ? pesos(precioTotal(t, p.id)) : "—"}</Text>
                </View>
              );
            })}
          </View>
        ))}

        <View style={{ marginTop: 10 }}>
          {filaPie("IVA", (p) => porcentaje(p.iva * 100))}
          {FILAS_CONDICIONES.filter((c) => d.proveedores.some((p) => p[c.clave])).map((c) => filaPie(c.texto, (p) => textoCondicion(p, c.clave) || "—"))}
          {filaPie("TOTAL SIN IMPUESTOS", (p) => pesos(p.totales.neto), true)}
          {filaPie(d.textoTotal, (p) => pesos(p.totales.total) + (p.totales.faltan ? `\nFalta el precio de ${p.totales.faltan} ${p.totales.faltan === 1 ? "tarea" : "tareas"}` : ""), true)}
          {filaPie("PROVEEDOR GANADOR", (p) => (p.ganador ? "GANADOR" : ""), true)}
          {filaPie(COSTO_FINAL, (p) => (p.licen ? "" : p.costo_final == null ? "—" : pesos(p.costo_final)), true)}
        </View>

        {d.observaciones && (
          <View style={{ marginTop: 14 }}>
            <Text style={{ fontWeight: 700 }}>Observaciones</Text>
            <Text style={{ marginTop: 2 }}>{d.observaciones}</Text>
          </View>
        )}
        <View style={s.pie} fixed>
          <Text>Licen · licen.ar</Text>
          <Text render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
        </View>
      </Page>
    </Document>,
  );
}
