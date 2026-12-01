import { PermanentSyncError, throwSyncError } from './sync.service';

describe('throwSyncError — ED4 persona_vetada', () => {
  it('P0001 persona_vetada con motivo → permanente, mensaje "Rechazada: persona vetada — motivo" (no se reintenta)', () => {
    let err: unknown;
    try {
      throwSyncError({ message: 'persona_vetada', code: 'P0001', status: 400, details: 'Robo de material' });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(PermanentSyncError);
    const p = err as PermanentSyncError;
    expect(p.message).toBe('Rechazada: persona vetada — Robo de material');
    expect(p.motivo).toBe('Robo de material');
    expect(p.kind).toBe('validacion');
  });

  it('sin motivo → mensaje base, sigue siendo permanente', () => {
    expect(() => throwSyncError({ message: 'persona_vetada', code: 'P0001' })).toThrowError(
      'Rechazada: persona vetada',
    );
  });

  it('un error transitorio cualquiera NO se confunde con veto', () => {
    let err: unknown;
    try {
      throwSyncError({ message: 'Failed to fetch', status: 503 });
    } catch (e) {
      err = e;
    }
    expect(err).not.toBeInstanceOf(PermanentSyncError);
  });
});
