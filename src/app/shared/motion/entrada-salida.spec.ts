import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// EM6 — los componentes compartidos que aparecen/desaparecen declaran entrada Y salida.
const COMPONENTES = [
  'src/app/shared/ui/bottom-sheet/bottom-sheet.html',
  'src/app/shared/ui/confirm-dialog/confirm-dialog.html',
  'src/app/shared/ui/big-confirm/big-confirm.html',
  'src/app/shared/ui/empty-state/empty-state.html',
  'src/app/shared/components/toast-host/toast-host.html',
];

describe('EM6 entrada/salida en componentes compartidos', () => {
  for (const f of COMPONENTES) {
    it(`${f.split('/').pop()} declara animate.enter y animate.leave`, () => {
      const t = readFileSync(f, 'utf8');
      expect(t).toContain('animate.enter');
      expect(t).toContain('animate.leave');
    });
  }
  it('las clases mv-* existen en styles.scss', () => {
    const css = readFileSync('src/styles.scss', 'utf8');
    for (const c of ['mv-fade-in', 'mv-fade-out', 'mv-sheet-in', 'mv-sheet-out', 'mv-pop-in', 'mv-pop-out', 'mv-toast-in']) {
      expect(css).toContain(`.${c}`);
    }
  });
});
