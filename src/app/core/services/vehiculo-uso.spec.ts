import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { ChoferEstadoService } from './chofer-estado.service';
import { SupabaseService } from './supabase.service';
import { VehiculoUsoService } from './vehiculo-uso.service';

// EC13 — tomar un vehículo saca al chofer de «Inactivo» (que apaga el GPS a propósito) y no toca otros estados.
function montar(estadoActual: string, rpc: { data: unknown; error: unknown }) {
  const set = vi.fn().mockResolvedValue(undefined);
  TestBed.configureTestingModule({
    providers: [
      { provide: SupabaseService, useValue: { client: { rpc: vi.fn().mockResolvedValue(rpc) } } },
      { provide: ChoferEstadoService, useValue: { estado: () => estadoActual, set } },
    ],
  });
  return { svc: TestBed.inject(VehiculoUsoService), set };
}
const ENTRADA = { vehiculoId: 'v1', km: 100, nivel: 'F' as const };

describe('VehiculoUsoService.iniciarUso (EC13)', () => {
  it('Inactivo → Disponible al tomar el vehículo', async () => {
    const { svc, set } = montar('inactivo', { data: { ok: true, estado: 'iniciado' }, error: null });
    await svc.iniciarUso(ENTRADA);
    expect(set).toHaveBeenCalledWith('disponible');
  });
  it('no cambia otros estados (descanso, en ruta...)', async () => {
    const { svc, set } = montar('descanso', { data: { ok: true, estado: 'iniciado' }, error: null });
    await svc.iniciarUso(ENTRADA);
    expect(set).not.toHaveBeenCalled();
  });
  it('si el servidor rechaza, no cambia el estado', async () => {
    const { svc, set } = montar('inactivo', { data: null, error: { message: 'x' } });
    await expect(svc.iniciarUso(ENTRADA)).rejects.toThrow();
    expect(set).not.toHaveBeenCalled();
  });
});
