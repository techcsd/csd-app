import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  VARIANTES_CABECERA, VARIANTE_POR_SEGMENTO, llevaAnimacion, tieneVarianteExplicita, varianteParaRuta,
} from './cabecera-animada';

/** Primer segmento de cada `path:` de app.routes.ts. */
function segmentosDeRutas(): string[] {
  const src = readFileSync(join(process.cwd(), 'src/app/app.routes.ts'), 'utf8');
  const segs = [...src.matchAll(/^\s*path:\s*'([^']*)'/gm)].map((m) => m[1].split('/')[0]);
  return [...new Set(segs.filter((s) => !s.startsWith(':') && !s.startsWith('*')))];
}

describe('cabecera-animada app (EC5)', () => {
  it('encuentra las rutas (sanidad)', () => {
    expect(segmentosDeRutas().length).toBeGreaterThan(25);
  });

  it('TODA ruta de primer nivel tiene variante explícita o está excluida (un módulo sin variante rompe esta prueba)', () => {
    const sin = segmentosDeRutas().filter((s) => !tieneVarianteExplicita('/' + s));
    expect(sin).toEqual([]);
  });

  it('toda variante del mapa existe en la lista cerrada (mismos ids que la web)', () => {
    for (const v of Object.values(VARIANTE_POR_SEGMENTO)) expect(VARIANTES_CABECERA).toContain(v);
  });

  it('variante por módulo según el mock aprobado', () => {
    const casos: Record<string, string> = {
      '/transporte/conduces': 'flota', '/inventario/recibir': 'inventario', '/compras/requisiciones': 'compras',
      '/bitacora/nueva': 'bitacora', '/rrhh': 'rrhh', '/proyectos': 'proyectos', '/obra/mi-proyecto': 'proyectos',
      '/documentos': 'documentos', '/legal': 'legal', '/ingenieria': 'ingenieria', '/tareas': 'tareas', '/notas': 'tareas',
      '/reuniones': 'reuniones', '/tecnologia/inventario': 'tecnologia', '/tecnologia/dev-notes': 'developer',
      '/admin/usuarios': 'sistema', '/compa': 'compa', '/mensajes': 'mensajes', '/perfil': 'grua',
    };
    for (const [ruta, v] of Object.entries(casos)) expect(varianteParaRuta(ruta), ruta).toBe(v);
  });

  it('acceso/bloqueos/home no llevan animación; el resto sí', () => {
    for (const r of ['/home', '/auth/login', '/403', '/actualizar', '/']) expect(llevaAnimacion(r), r).toBe(false);
    for (const r of ['/transporte', '/perfil', '/notas']) expect(llevaAnimacion(r), r).toBe(true);
  });
});
