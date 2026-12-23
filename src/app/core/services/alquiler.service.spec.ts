import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AlquilerService } from './alquiler.service';
import { SupabaseService } from './supabase.service';
import { UserContextService } from './user-context.service';
import { CatalogService } from '../sync/catalog.service';
import { SyncService } from '../sync/sync.service';
import { AlquilerReporteForm } from '../models/alquiler.model';

type Handler = (p: Record<string, unknown>, fotos: Record<string, string>) => Promise<void>;

function montar() {
  const handlers = new Map<string, Handler>();
  const enqueue = vi.fn().mockResolvedValue(undefined);
  const rpc = vi.fn().mockResolvedValue({ data: null, error: null });
  TestBed.configureTestingModule({
    providers: [
      { provide: SupabaseService, useValue: { client: { rpc } } },
      { provide: CatalogService, useValue: { invalidate: vi.fn(), read: vi.fn(), refreshDetailed: vi.fn() } },
      { provide: UserContextService, useValue: { profile: () => ({ id: 'u1' }), esAdmin: () => false, hasModulo: () => false, esAlquilerExterno: () => true, marcarAlquilerAsignado: vi.fn() } },
      { provide: SyncService, useValue: { register: (t: string, h: Handler) => handlers.set(t, h), enqueue } },
    ],
  });
  return { svc: TestBed.inject(AlquilerService), handlers, enqueue, rpc };
}

const form: AlquilerReporteForm = {
  contratoId: 'c1', fecha: '2026-12-22', horaInicio: '07:00', horaFin: '16:30', almuerzoMin: 60,
  horometroInicio: 100, horometroFin: 107.5, queHizo: ' Excavación ', talonarioNumero: ' 123 ', galones: 20, motivoExceso: '',
};

describe('AlquilerService (EM10)', () => {
  it('registra tipo_op únicos al construirse', () => {
    const { handlers } = montar();
    expect([...handlers.keys()].sort()).toEqual(['alquiler_combustible', 'alquiler_confirmar', 'alquiler_lectura', 'alquiler_reporte']);
  });

  it('el reporte se encola con client UUID y la foto en la ruta del bucket alquiler', async () => {
    const { svc, enqueue } = montar();
    const id = await svc.enviarReporte(form, new Blob(['x'], { type: 'image/jpeg' }));
    const op = enqueue.mock.calls[0][0];
    expect(op.id).toBe(id);
    expect(op.tipo_op).toBe('alquiler_reporte');
    expect(op.payload.client_uuid).toBe(id);
    expect(op.payload.que_hizo).toBe('Excavación');
    expect(op.payload.talonario_numero).toBe('123');
    expect(op.fotos).toHaveLength(1);
    expect(op.fotos[0].bucket).toBe('alquiler');
    expect(op.fotos[0].path).toMatch(/^c1\/2026-12-22\/talonario-[0-9a-f-]{36}\.jpg$/);
    expect(op.fotos[0].slot).toBe('talonario');
  });

  it('sin foto el reporte sale igual (queda «falta foto»)', async () => {
    const { svc, enqueue } = montar();
    await svc.enviarReporte(form, null);
    expect(enqueue.mock.calls[0][0].fotos).toEqual([]);
  });

  it('el handler llama alquiler_reporte_guardar con la ruta de la foto subida', async () => {
    const { svc, handlers, enqueue, rpc } = montar();
    await svc.enviarReporte(form, new Blob(['x']));
    const payload = enqueue.mock.calls[0][0].payload;
    await handlers.get('alquiler_reporte')!(payload, { talonario: 'c1/2026-12-22/talonario-abc.jpg' });
    expect(rpc).toHaveBeenCalledWith('alquiler_reporte_guardar', expect.objectContaining({
      p_client_uuid: payload.client_uuid, p_contrato: 'c1', p_fecha: '2026-12-22', p_hora_inicio: '07:00', p_hora_fin: '16:30',
      p_almuerzo_min: 60, p_horometro_inicio: 100, p_horometro_fin: 107.5, p_talonario_foto_path: 'c1/2026-12-22/talonario-abc.jpg', p_galones: 20,
    }));
    await handlers.get('alquiler_reporte')!(payload, {});
    expect(rpc).toHaveBeenLastCalledWith('alquiler_reporte_guardar', expect.objectContaining({ p_talonario_foto_path: null }));
  });

  it('combustible y confirmación usan sus RPC', async () => {
    const { svc, handlers, enqueue, rpc } = montar();
    await svc.enviarCombustible({ contratoId: 'c1', fecha: '2026-12-22', galones: 12.5, pagadoPor: 'csd', nota: '' });
    await handlers.get('alquiler_combustible')!(enqueue.mock.calls[0][0].payload, {});
    expect(rpc).toHaveBeenLastCalledWith('alquiler_combustible_registrar', expect.objectContaining({ p_contrato: 'c1', p_galones: 12.5, p_pagado_por: 'csd' }));
    await svc.confirmar('r1', 'c1', '2026-12-22');
    await handlers.get('alquiler_confirmar')!(enqueue.mock.calls[1][0].payload, {});
    expect(rpc).toHaveBeenLastCalledWith('alquiler_reporte_confirmar', { p_id: 'r1' });
  });

  it('un error del servidor se propaga al outbox (reintento/categoría)', async () => {
    const { svc, handlers, enqueue, rpc } = montar();
    await svc.enviarReporte(form, null);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Más de 16 horas', code: '22023' } });
    await expect(handlers.get('alquiler_reporte')!(enqueue.mock.calls[0][0].payload, {})).rejects.toBeTruthy();
  });

  describe('reportes (alquiler_mis_reportes con degradación)', () => {
    const contrato = { id: 'c1', reportes: [{ id: 'r0', fecha: '2026-12-21', estado: 'por_revisar', horas: 7 }] } as never;

    it('con la RPC: devuelve el detalle completo', async () => {
      const { svc, rpc } = montar();
      rpc.mockResolvedValueOnce({ data: [{ id: 'r1', fecha: '2026-12-22', estado: 'por_revisar', horas: 8, hora_inicio: '07:00' }], error: null });
      const r = await svc.reportes(contrato);
      expect(rpc).toHaveBeenCalledWith('alquiler_mis_reportes', { p_contrato: 'c1', p_dias: 14 });
      expect(r.completo).toBe(true);
      expect(r.dias[0].id).toBe('r1');
    });
    it.each([['PGRST202'], ['42883'], ['404']])('RPC inexistente (%s): cae al resumen de alquiler_mis_contratos', async (code) => {
      const { svc, rpc } = montar();
      rpc.mockResolvedValueOnce({ data: null, error: { code, message: 'no existe' } });
      const r = await svc.reportes(contrato);
      expect(r.completo).toBe(false);
      expect(r.dias[0].id).toBe('r0');
    });
    it('sin señal (la llamada lanza): degrada sin romper', async () => {
      const { svc, rpc } = montar();
      rpc.mockRejectedValueOnce(new Error('Failed to fetch'));
      const r = await svc.reportes(contrato);
      expect(r.completo).toBe(false);
      expect(r.dias).toHaveLength(1);
    });
  });
});
