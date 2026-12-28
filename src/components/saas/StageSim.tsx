"use client";

import { useState } from "react";
import s from "./saas.module.css";

// Desalineación inicial de cada pieza: [desplazamiento vertical px, giro en grados].
const OFFS: [number, number][] = [[-10, 14], [8, -16], [-6, 20], [12, -8], [-12, 10], [6, -22], [-8, 16], [10, -12]];

/** Mini simulación: al mover la etapa, las piezas se alinean sobre el arco. Datos ilustrativos. */
export default function StageSim() {
  const [stage, setStage] = useState(3);
  const k = (10 - stage) / 9;
  return (
    <div className={s.sim}>
      <svg viewBox="0 0 400 170" className={s.simArt} role="img" aria-label={`Simulación de alineación en la etapa ${stage} de 10`}>
        <path d="M20 40 Q200 210 380 40" fill="none" stroke="#B8C7C1" strokeWidth="3" strokeDasharray="5 7" />
        {OFFS.map(([dy, r], i) => {
          const t = (i + 0.5) / OFFS.length;
          const x = (1 - t) * (1 - t) * 20 + 2 * (1 - t) * t * 200 + t * t * 380;
          const y = (1 - t) * (1 - t) * 40 + 2 * (1 - t) * t * 210 + t * t * 40;
          const ang = Math.atan2(2 * (1 - t) * 170 + 2 * t * -170, 2 * (1 - t) * 180 + 2 * t * 180) * (180 / Math.PI);
          return (
            <g key={i} className={s.simTooth} style={{ transform: `translate(${x}px, ${y + dy * k}px) rotate(${ang + r * k}deg)` }}>
              <rect x="-17" y="-26" width="34" height="46" rx="13" fill="#fff" stroke="#00704A" strokeWidth="3" />
              <rect x="-6" y="-8" width="12" height="12" rx="3" fill={i === 3 || i === 4 ? "#04261B" : "#1FD99A"} />
            </g>
          );
        })}
      </svg>
      <div className={s.simCtl}>
        <label htmlFor="etapa"><b>Etapa {stage} de 10</b><span>{stage === 10 ? "¡Sonrisa alineada!" : `Faltan ${10 - stage} etapas`}</span></label>
        <input id="etapa" type="range" min={1} max={10} value={stage} onChange={(e) => setStage(Number(e.target.value))} />
      </div>
    </div>
  );
}
