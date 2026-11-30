import { describe, expect, it } from 'vitest';
import { esSinPermiso } from './error-acceso';

describe('esSinPermiso', () => {
  it('detecta el código 42501 de Postgres', () => {
    expect(esSinPermiso({ code: '42501', message: 'x' })).toBe(true);
  });
  it('detecta el mensaje «No autorizado» de nuestros RPC', () => {
    expect(esSinPermiso(new Error('No autorizado'))).toBe(true);
  });
  it('detecta permission denied y RLS', () => {
    expect(esSinPermiso(new Error('permission denied for table x'))).toBe(true);
    expect(esSinPermiso(new Error('new row violates row-level security policy'))).toBe(true);
  });
  it('un fallo de red o un error cualquiera NO es de permiso', () => {
    expect(esSinPermiso(new TypeError('Failed to fetch'))).toBe(false);
    expect(esSinPermiso({ code: 'PGRST301', message: 'JWT expired' })).toBe(false);
    expect(esSinPermiso(null)).toBe(false);
    expect(esSinPermiso(undefined)).toBe(false);
  });
});
