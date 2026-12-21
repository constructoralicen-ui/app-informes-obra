import { claveTexto } from "./texto";

/** Unidades en las que se puede comprar un material. */
export const UNIDADES_MATERIAL = ["U", "M2", "ML", "M3", "KG", "L", "BOLSA"];

/** Unidades de tareas o servicios: un material no puede tenerlas. */
const NO_MATERIAL = new Set(["DIA", "DIAS", "HS", "H", "HORA", "HORAS", "%", "GL", "GLOBAL", "MES", "MESES"]);

export const unidadInvalida = (unidad: string) => NO_MATERIAL.has(claveTexto(unidad).toUpperCase());

export interface RubroMaterial {
  id: string;
  prefijo: string;
  nombre: string;
  orden: number;
}

/**
 * Palabras que ubican a un material en su rubro de compra (prefijo de pres_rubros_materiales).
 * Se prueban en orden y gana la primera: van antes las más específicas ("adhesivo para cerámicos" es de
 * pisos aunque diga "adhesivo"; "caja de luz" es eléctrica).
 */
const REGLAS: [prefijo: string, patron: RegExp][] = [
  ["HOR", /\bhormigon elaborado|\bbombeo/],
  ["COR", /\bmortero|\bvigueta|\bpara losa\b|\bhcca\b|\bbase coat|\bpegamento para ladrillo/],
  ["INC", /\bmatafuego|\bextintor|\bincendio|\bhidrante|\brociador|\bsprinkler|\bdetector|\bcascos?\b|\bguante|\barnes|\bseñal/],
  ["TEC", /\bchapa (acanalada|sinusoidal|trapezoidal|galvanizada|t-?101|c-?25|c-?27)|\bcumbrera|\bcanaleta|\bzingueria|\bbabeta|\bteja|\bsombrerete|\bconducto de chimenea|\bchimenea/],
  ["PIS", /\bpastina|\bporcelanato|\bceramic[oa]s?\b(?!.*\bcaldera)|\bmosaico|\bzocalo|\bpiso|\bflotante|\bvinilico|\bbaldosa|\brevestimiento|\bguardacanto|\bmarmol|\bgranito|\bmesada/],
  ["SEC", /\bdurlock|\bplaca (de yeso|cementicia|superboard)|\bsuperboard|\bmontante|\bsolera|\bperfil omega|\bcielorraso|\bcinta (de papel|tramada)|\bmasilla (para|de) (juntas|placa)|\btornillo t[1-4]\b|\bcantonera/],
  ["ELE", /\bcable|\bcinta aislad|\btermica|\bdisyuntor|\btablero|\bcaja (de luz|rectangular|octogonal|de paso)|\bcano corrugado|\bcorrugado|\btomacorriente|\btoma\b|\bllave de luz|\binterruptor|\bbastidor|\bluminaria|\blampara|\bspot|\bled\b|\bjabalina|\bbandeja portacable|\bcontactor|\butp\b|\belectric/],
  ["CAL", /\bcaldera|\bradiador|\bpiso radiante|\bcalefaccion|\bestufa|\bcolector|\btermostato|\baire acondicionado|\bsplit|\bconducto|\brejilla de (aire|ventilacion)|\bcobre\b|\brefrigerante/],
  ["SAN", /\binodoro|\bbidet|\blavatorio|\bbacha|\bpileta|\bgriferia|\bcanilla|\bducha|\bbanera|\bmochila|\bdeposito|\btermofusion|\bfusion|\bpvc\b|\bpolipropileno|\bcodo|\bcupla|\bramal|\btee\b|\bsifon|\bcamara|\btanque|\btermotanque|\bcalefon|\bbomba|\bllave de paso|\bvalvula|\bflexible|\bteflon|\bepoxi (para )?gas|\bcano|\bdesague|\brejilla/],
  ["PIN", /\blatex|\besmalte|\bpintura|\bbarniz|\bimprimacion|\bfijador|\benduido|\brodillo|\bpincel|\blija|\bconvertidor|\bantioxido|\baguarras|\bthinner|\bcinta de enmascarar/],
  ["IMP", /\bmembrana|\basfalt|\bimpermeabiliz|\blana de (vidrio|roca)|\bpoliestireno|\btelgopor|\beps\b|\baislante|\bbarrera de vapor|\bpolietileno|\bnylon|\bfilm\b|\bespuma/],
  ["MAD", /\bfenolico|\btirante|\btabla\b|\btablon|\bmadera|\bpino\b|\beucalipto|\bmachimbre|\bmdf\b|\bmelamina|\bosb\b|\blisto/],
  ["ABE", /\bpuerta|\bventana|\bpremarco|\bvidrio (float|laminado|templado|dvh)|\bdvh\b|\bespejo|\bcerradura|\bbisagra|\bpicaporte|\bherraje|\bcortina|\bpersiana/],
  ["COR", /\barena|\bcemento|\bcal\b|\bpiedra|\bgranza|\btosca|\bcascote|\bescombro|\btierra|\bladrillo|\btejuela|\bbloque|\bhierro (o|adn|\d)|\bhierro del|\balambre|\bmalla|\bmetal desplegado|\bmortero|\brevoque|\barcilla|\bhidrofugo|\byeso|\bcanto rodado|\bplastificante/],
  ["PER", /\bangulo|\bperfil|\bplanchuela|\bcano estructural|\btubo estructural|\bchapa|\bhierro|\belectrodo|\bacero/],
  ["FER", /\bclavo|\btornillo|\btarugo|\bbulon|\btuerca|\barandela|\bsellador|\bsilicona|\badhesivo|\bmasilla|\bfondo de junta|\bdesmoldante|\bdisco|\bmecha|\bbrida|\bprecinto|\bcinta|\bsoga|\bbroca|\banclaje/],
];

/** Rubro sugerido para un material según su nombre; null si no se reconoce. */
export function prefijoSugerido(nombre: string): string | null {
  const t = claveTexto(nombre).replace(/ø/g, "o");
  // Piezas de compra única que confunden a las palabras sueltas
  if (/^parrilla/.test(t)) return "VAR";
  if (/^cano estructural|^tubo estructural/.test(t)) return "PER";
  return REGLAS.find(([, patron]) => patron.test(t))?.[0] ?? null;
}
