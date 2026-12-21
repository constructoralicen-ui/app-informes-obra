const PISOS = [0, 1, 2, 3, 4, 5];
const COLUMNAS = [0, 1, 2, 3, 4];
/** Ventanas con luz (piso-vano); el resto queda apagado. */
const CON_LUZ = new Set(["0-1", "0-3", "1-0", "2-2", "2-3", "3-1"]);

/** Dibujo de la portada: un edificio en obra con su grúa, en los colores de Licen. */
export function IlustracionObra({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 300" className={className} aria-hidden preserveAspectRatio="xMaxYMax meet">
      {/* Edificios del fondo */}
      <g fill="#35507a">
        <path d="M0 300V214h46v86zM52 300V176h40v124zM440 300V150h52v150zM498 300V196h22v104z" />
      </g>
      <g fill="#304970">
        <path d="M98 300v-92h54v92zM400 300v-76h46v76z" />
      </g>

      {/* Edificio en obra: cuatro pisos cerrados y dos con la estructura a la vista */}
      <rect x="204" y="156" width="176" height="144" fill="#1c2a42" />
      {PISOS.map((p) => (
        <g key={p}>
          {COLUMNAS.map((c) => (
            <rect key={c} x={204 + c * 42} y={300 - (p + 1) * 36} width="8" height="36" fill="#9fb2d0" />
          ))}
          {p < 4 &&
            COLUMNAS.slice(0, 4).map((c) => (
              <rect key={c} x={218 + c * 42} y={273 - p * 36} width="22" height="18" rx="1.5" fill={CON_LUZ.has(`${p}-${c}`) ? "#8fe3f0" : "#35507a"} />
            ))}
          <rect x="198" y={300 - (p + 1) * 36 - 3} width="188" height="7" rx="1" fill="#dbe4f2" />
        </g>
      ))}
      {/* Hierros en espera */}
      <path d="M206 81V68M210 81V68M248 81V68M252 81V68M290 81V68M294 81V68M332 81V68M336 81V68M374 81V68M378 81V68" stroke="#ef4d36" strokeWidth="1.6" />

      {/* Grúa */}
      <g stroke="#ef4d36" fill="none" strokeLinejoin="round">
        <path d="M150 300V52M166 300V52" strokeWidth="3.5" />
        <path d={`M150 300${Array.from({ length: 15 }, (_, i) => `L${i % 2 ? 150 : 166} ${284 - i * 16}`).join("")}`} strokeWidth="1.8" />
        <path d="M84 52H430M166 38H414L430 52" strokeWidth="3.5" />
        <path d={`M166 52${Array.from({ length: 31 }, (_, i) => `L${174 + i * 8} ${i % 2 ? 52 : 38}`).join("")}`} strokeWidth="1.6" />
        <path d="M150 52l8-40 8 40M158 12L92 50M158 12L330 38" strokeWidth="2" />
      </g>
      <rect x="84" y="52" width="34" height="24" rx="2" fill="#dbe4f2" />
      <rect x="168" y="54" width="20" height="22" rx="3" fill="#ef4d36" />
      <rect x="173" y="58" width="11" height="9" rx="1" fill="#8fe3f0" />
      {/* Carga colgada */}
      <path d="M312 54v34M312 88l-24 14M312 88l24 14" stroke="#dbe4f2" strokeWidth="1.6" fill="none" transform="translate(106 0)" />
      <rect x="392" y="102" width="52" height="8" rx="1" fill="#1ab6ce" />
    </svg>
  );
}
