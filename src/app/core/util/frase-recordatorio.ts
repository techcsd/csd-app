// EK1g — «Recuérdame mañana a las 8 llamar a Juan» → { texto, cuando }.
// Intérprete DETERMINISTA y local (sin IA, sin red): sirve para que el recordatorio quede
// agendado —y suene— aunque no haya señal. Si la frase no se entiende devuelve null y la
// app la manda a Compa (herramienta `crear_recordatorio`) cuando vuelva la conexión.

export interface FraseRecordatorio {
  texto: string;
  cuando: Date;
  repetir: { tipo: 'diaria' | 'semanal'; dias?: number[] } | null;
}

const DIAS: Record<string, number> = {
  domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6,
};

// Conserva la LONGITUD (1 carácter → 1 carácter) para poder recortar el original por posición.
const sinAcentos = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[áàä]/g, 'a')
    .replace(/[éèë]/g, 'e')
    .replace(/[íìï]/g, 'i')
    .replace(/[óòö]/g, 'o')
    .replace(/[úùü]/g, 'u')
    .replace(/ñ/g, 'n');

function cap(s: string): string {
  const t = s.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/** Hora por defecto cuando dicen solo el día («mañana», «el lunes»). */
const HORA_DEFECTO = 8;

export function interpretarFrase(entrada: string, ahora: Date = new Date()): FraseRecordatorio | null {
  let resto = ` ${entrada.trim()} `;
  // Trabajamos en una copia sin acentos para detectar, pero recortamos del original por posición.
  const quitar = (re: RegExp): RegExpExecArray | null => {
    const plano = sinAcentos(resto);
    const m = re.exec(plano);
    if (!m) return null;
    resto = resto.slice(0, m.index) + ' ' + resto.slice(m.index + m[0].length);
    return m;
  };

  // Prefijo «recuérdame (que)».
  quitar(/\b(recuerdame|recuerdeme|recordarme|acuerdame|avisame|recuerda me)\b( que)?/);

  let repetir: FraseRecordatorio['repetir'] = null;
  if (quitar(/\b(todos los dias|cada dia|diariamente)\b/)) repetir = { tipo: 'diaria' };
  const cadaDia = quitar(/\b(cada|todos los) (lunes|martes|miercoles|jueves|viernes|sabado|domingo)s?\b/);
  if (cadaDia) repetir = { tipo: 'semanal', dias: [DIAS[cadaDia[2]]] };

  const base = new Date(ahora);
  let fecha: Date | null = null; // día elegido (hora aún sin fijar)
  let horaFijada: { h: number; m: number } | null = null;

  const enN = quitar(/\ben (\d{1,3}|una|un|media) ?(minutos?|min|horas?|hrs?|h)\b/);
  if (enN) {
    const n = enN[1] === 'una' || enN[1] === 'un' ? 1 : enN[1] === 'media' ? 0.5 : Number(enN[1]);
    const ms = /^(h|hr|hrs|hora)/.test(enN[2]) ? n * 3_600_000 : n * 60_000;
    return { texto: cap(resto.replace(/\s+/g, ' ')), cuando: new Date(ahora.getTime() + ms), repetir };
  }

  if (quitar(/\bpasado manana\b/)) {
    fecha = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 2);
  } else if (quitar(/\bmanana\b/)) {
    fecha = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);
  } else if (quitar(/\bhoy\b/)) {
    fecha = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  } else {
    const dia = quitar(/\b(?:el |este |proximo )?(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
    if (dia) {
      const objetivo = DIAS[dia[1]];
      let delta = (objetivo - base.getDay() + 7) % 7;
      if (delta === 0) delta = 7;
      fecha = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
    }
  }

  const hora = quitar(/\ba las? (\d{1,2})(?::(\d{2}))? ?(am|pm|a\.m\.|p\.m\.|de la manana|de la tarde|de la noche|del mediodia)?/);
  if (hora) {
    let h = Number(hora[1]);
    const m = hora[2] ? Number(hora[2]) : 0;
    const suf = hora[3] ?? '';
    if (/pm|p\.m\.|tarde|noche/.test(suf) && h < 12) h += 12;
    else if (/am|a\.m\.|manana/.test(suf) && h === 12) h = 0;
    else if (!suf && h >= 1 && h <= 6 && !fecha) h += 12; // «a las 3» sin sufijo: se asume tarde
    if (h > 23 || m > 59) return null;
    horaFijada = { h, m };
  } else if (quitar(/\bal mediodia\b/)) {
    horaFijada = { h: 12, m: 0 };
  } else if (quitar(/\ba la una\b/)) {
    horaFijada = { h: 13, m: 0 };
  }

  if (!fecha && !horaFijada && !repetir) return null;

  const cuando = fecha ? new Date(fecha) : new Date(base.getFullYear(), base.getMonth(), base.getDate());
  cuando.setHours(horaFijada?.h ?? HORA_DEFECTO, horaFijada?.m ?? 0, 0, 0);
  // Solo hora («a las 8»): si ya pasó hoy, es mañana.
  if (!fecha && cuando.getTime() <= ahora.getTime()) cuando.setDate(cuando.getDate() + 1);
  if (fecha && cuando.getTime() <= ahora.getTime()) return null; // «hoy a las 7» ya pasada: que decida Compa/la persona

  const texto = cap(resto.replace(/\s+/g, ' ').replace(/^(de|que|a|para)\s+/i, ''));
  if (!texto) return null;
  return { texto, cuando, repetir };
}
