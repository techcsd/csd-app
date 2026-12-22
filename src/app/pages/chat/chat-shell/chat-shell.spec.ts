import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// EM7 (2.86.2) — «CSD Chat abría vacío»: el shell le daba `height:100%` a TODOS sus hijos,
// incluido el <router-outlet>, que va antes de la pantalla enrutada y la empujaba fuera de vista.
describe('chat-shell.scss (EM7)', () => {
  const scss = readFileSync('src/app/pages/chat/chat-shell/chat-shell.scss', 'utf8');

  it('no le da height:100% al <router-outlet> (solo a la pantalla que sigue)', () => {
    expect(scss).not.toMatch(/::ng-deep\s*>\s*\*/);
    expect(scss).toMatch(/::ng-deep\s*>\s*router-outlet\s*\+\s*\*/);
  });
});
