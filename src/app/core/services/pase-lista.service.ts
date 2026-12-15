import { inject, Injectable, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { NetworkService } from './network.service';
import { PersonalObraService } from './personal-obra.service';
import { CatalogService } from '../sync/catalog.service';
import { SyncService, throwSyncError } from '../sync/sync.service';
import { ErrorReportService } from './error-report.service';

/** EI3 — resultado de verificar un carnet contra una obra. */
export type ResultadoPase = 'de_esta_obra' | 'otra_obra' | 'vetado' | 'inactivo' | 'no_existe';

export interface PasePersona {
  id: string;
  carnet: string;
  nombre: string;
  apellido: string;
  cargo: string | null;
  documento: string | null;
  estado: string;
  proyecto_id: string;
  proyecto_nombre: string | null;
  vetado: boolean;
  motivo_veto: string | null;
  /** Miniatura (data URL) guardada para uso sin señal. */
  foto: string | null;
}

export interface PaseVerificacion {
  resultado: ResultadoPase;
  carnet: string;
  persona: PasePersona | null;
  /** Foto del registro (grande) y foto del documento: URLs listas para mostrar. */
  fotoUrl: string | null;
  docUrl: string | null;
  /** ISO de la marca de hoy, si ya se marcó. */
  yaMarcadoAt: string | null;
  /** Resuelto solo con la lista descargada (sin consultar al servidor). */
  local: boolean;
}

interface Snapshot {
  at: number;
  personas: PasePersona[];
}
type Marcas = Record<string, string>;

const fechaHoy = (): string => new Date().toLocaleDateString('en-CA');
const faltaFuncion = (e: { code?: string; message?: string }): boolean =>
  /^(PGRST202|42883)/.test(String(e.code ?? '')) || /could not find the function|schema cache/i.test(e.message ?? '');

/**
 * EI3 — Pase de lista con carnet. Descarga la lista de la obra (personal activo + carnet +
 * miniatura) para resolver SIN señal, y encola el marcado en el outbox (el servidor decide).
 * Contrato SGC-170: `personal_obra_verificar_carnet`, `personal_obra_pase_lista_marcar`,
 * `personal_obra_pase_lista_no_coincide`. Si el servidor aún no los tiene, cae al
 * levantamiento de hoy (`levantamiento_marcar`) y a consultas directas.
 */
@Injectable({ providedIn: 'root' })
export class PaseListaService {
  private supabase = inject(SupabaseService);
  private network = inject(NetworkService);
  private personal = inject(PersonalObraService);
  private catalog = inject(CatalogService);
  private sync = inject(SyncService);
  private errorReport = inject(ErrorReportService);

  private _lista = signal<PasePersona[]>([]);
  readonly lista = this._lista.asReadonly();
  private _marcas = signal<Marcas>({});
  readonly marcas = this._marcas.asReadonly();
  /** Cuándo se descargó la lista (para avisar si está vieja). */
  readonly descargadoAt = signal<number | null>(null);

  constructor() {
    this.registerHandlers();
  }

  private get client() {
    return this.supabase.client;
  }
  private kSnap = (obra: string) => `pase_lista_${obra}`;
  private kMarcas = (obra: string) => `pase_marcas_${obra}_${fechaHoy()}`;

  /** Presentes hoy / total activos de la obra. */
  conteo(obra: string): { presentes: number; total: number } {
    const act = this._lista().filter((p) => p.proyecto_id === obra && p.estado === 'activo' && !p.vetado);
    const m = this._marcas();
    return { presentes: act.filter((p) => !!m[p.id]).length, total: act.length };
  }

  /** Carga lo guardado (sin red) y, si hay señal, refresca la lista de la obra. */
  async abrir(obra: string): Promise<void> {
    const snap = await this.catalog.read<Snapshot>(this.kSnap(obra));
    if (snap) {
      this._lista.set(snap.personas);
      this.descargadoAt.set(snap.at);
    }
    this._marcas.set((await this.catalog.read<Marcas>(this.kMarcas(obra))) ?? {});
    if (this.network.online()) await this.descargar(obra).catch(() => undefined);
  }

  /** Descarga la lista de la obra + miniaturas (las fotos se completan en segundo plano). */
  async descargar(obra: string): Promise<void> {
    const [todos] = await Promise.all([this.personal.listar(), this.personal.cargarVetados(null)]);
    const base: PasePersona[] = todos
      .filter((p) => p.proyecto_id === obra && !!p.carnet_numero)
      .map((p) => {
        const v = this.personal.vetadoDe(p.id);
        return {
          id: p.id,
          carnet: p.carnet_numero as string,
          nombre: p.nombre,
          apellido: p.apellido ?? '',
          cargo: p.cargo?.nombre ?? null,
          documento: p.documento_numero ?? null,
          estado: p.estado,
          proyecto_id: p.proyecto_id,
          proyecto_nombre: p.proyecto?.nombre ?? null,
          vetado: !!v,
          motivo_veto: v?.motivo ?? null,
          foto: this._lista().find((x) => x.id === p.id)?.foto ?? null,
        };
      });
    const snap: Snapshot = { at: Date.now(), personas: base };
    this._lista.set(base);
    this.descargadoAt.set(snap.at);
    await this.catalog.optimisticUpdate<Snapshot>(this.kSnap(obra), () => snap);
    void this.seedMarcasServidor(obra);
    void this.descargarMiniaturas(obra, snap);
  }

  /** Marcas ya hechas hoy en el servidor (levantamiento), para que el contador sea real. */
  private async seedMarcasServidor(obra: string): Promise<void> {
    try {
      const lev = await this.personal.levantamientoDeHoy(obra);
      const m: Marcas = { ...this._marcas() };
      for (const p of lev.personal) if (p.presente && !m[p.personal_id]) m[p.personal_id] = new Date().toISOString();
      await this.guardarMarcas(obra, m);
    } catch {
      /* sin levantamiento: el contador usa solo las marcas locales */
    }
  }

  private async descargarMiniaturas(obra: string, snap: Snapshot): Promise<void> {
    try {
      const ids = snap.personas.filter((p) => !p.foto).map((p) => p.id).slice(0, 300);
      if (!ids.length) return;
      const { data } = await this.client.from('personal_obra_fotos').select('personal_id,foto_path').eq('tipo', 'persona').in('personal_id', ids);
      const rows = (data ?? []) as { personal_id: string; foto_path: string }[];
      let i = 0;
      const worker = async (): Promise<void> => {
        while (i < rows.length) {
          const r = rows[i++];
          const url = await this.personal.fotoUrl(r.foto_path, true);
          const dataUrl = url ? await this.aDataUrl(url) : null;
          if (dataUrl) {
            const p = snap.personas.find((x) => x.id === r.personal_id);
            if (p) p.foto = dataUrl;
          }
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      this._lista.set([...snap.personas]);
      await this.catalog.optimisticUpdate<Snapshot>(this.kSnap(obra), () => snap);
    } catch {
      /* las miniaturas son un extra: sin ellas igual se resuelve */
    }
  }

  private async aDataUrl(url: string): Promise<string | null> {
    try {
      const blob = await (await fetch(url)).blob();
      return await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onerror = () => rej(new Error('read'));
        r.onload = () => res(String(r.result));
        r.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }

  private async guardarMarcas(obra: string, m: Marcas): Promise<void> {
    this._marcas.set(m);
    await this.catalog.optimisticUpdate<Marcas>(this.kMarcas(obra), () => m);
  }

  /** Resuelve un carnet: primero con la lista descargada; si no está y hay señal, pregunta al servidor. */
  async verificar(carnet: string, obra: string): Promise<PaseVerificacion> {
    const marcaDe = (id: string): string | null => this._marcas()[id] ?? null;
    const local = this._lista().find((p) => p.carnet.toUpperCase() === carnet.toUpperCase());
    if (local) {
      const resultado: ResultadoPase = local.vetado
        ? 'vetado'
        : local.proyecto_id !== obra
          ? 'otra_obra'
          : local.estado !== 'activo'
            ? 'inactivo'
            : 'de_esta_obra';
      const fotos = this.network.online() ? await this.fotosDe(local.id) : { fotoUrl: null, docUrl: null };
      return { resultado, carnet, persona: local, fotoUrl: fotos.fotoUrl ?? local.foto, docUrl: fotos.docUrl, yaMarcadoAt: marcaDe(local.id), local: !this.network.online() };
    }
    if (!this.network.online()) {
      return { resultado: 'no_existe', carnet, persona: null, fotoUrl: null, docUrl: null, yaMarcadoAt: null, local: true };
    }
    return this.verificarServidor(carnet, obra);
  }

  private async verificarServidor(carnet: string, obra: string): Promise<PaseVerificacion> {
    const vacio: PaseVerificacion = { resultado: 'no_existe', carnet, persona: null, fotoUrl: null, docUrl: null, yaMarcadoAt: null, local: false };
    try {
      const { data, error } = await this.client.rpc('personal_obra_verificar_carnet', { p_carnet: carnet, p_proyecto_id: obra });
      if (!error && data) {
        const d = data as Record<string, unknown>;
        const id = (d['personal_id'] as string) ?? null;
        if (!id) return { ...vacio, resultado: (d['resultado'] as ResultadoPase) ?? 'no_existe' };
        const persona: PasePersona = {
          id,
          carnet,
          nombre: String(d['nombre'] ?? ''),
          apellido: String(d['apellido'] ?? ''),
          cargo: (d['cargo'] as string) ?? null,
          documento: (d['documento_numero'] as string) ?? null,
          estado: String(d['estado'] ?? 'activo'),
          proyecto_id: String(d['proyecto_id'] ?? ''),
          proyecto_nombre: (d['proyecto_nombre'] as string) ?? null,
          vetado: d['resultado'] === 'vetado' || !!d['vetado'],
          motivo_veto: (d['motivo_veto'] as string) ?? null,
          foto: null,
        };
        const f = await this.fotosDe(id);
        return {
          resultado: (d['resultado'] as ResultadoPase) ?? 'no_existe',
          carnet,
          persona,
          fotoUrl: f.fotoUrl,
          docUrl: f.docUrl,
          yaMarcadoAt: (d['ya_marcado_at'] as string) ?? null,
          local: false,
        };
      }
      if (error && !faltaFuncion(error)) return vacio;
      // Respaldo: servidor sin el contrato 170 → consulta directa (la RLS acota lo visible).
      const r = await this.client
        .from('personal_obra')
        // Sin embeds: personal_obra↔proyectos tiene más de una relación y PostgREST rechaza el embed.
        .select('id,nombre,apellido,estado,proyecto_id,documento_numero,carnet_numero,cargo_id')
        .eq('carnet_numero', carnet)
        .maybeSingle();
      const row = r.data as unknown as {
        id: string; nombre: string; apellido: string | null; estado: string; proyecto_id: string;
        documento_numero: string | null; cargo_id: string | null;
      } | null;
      if (!row) return vacio;
      const v = this.personal.vetadoDe(row.id);
      const [obras, cargos] = await Promise.all([this.personal.getObras().catch(() => []), this.personal.getCargos().catch(() => [])]);
      // La obra del carnet puede no estar en el directorio del usuario: pide el nombre directo (best-effort).
      let obraNombre = obras.find((o) => o.id === row.proyecto_id)?.nombre ?? null;
      if (!obraNombre) {
        const po = await this.client.from('proyectos').select('nombre').eq('id', row.proyecto_id).maybeSingle();
        obraNombre = (po.data as { nombre?: string } | null)?.nombre ?? null;
      }
      const persona: PasePersona = {
        id: row.id, carnet, nombre: row.nombre, apellido: row.apellido ?? '',
        cargo: cargos.find((c) => c.id === row.cargo_id)?.nombre ?? null,
        documento: row.documento_numero, estado: row.estado, proyecto_id: row.proyecto_id,
        proyecto_nombre: obraNombre, vetado: !!v, motivo_veto: v?.motivo ?? null, foto: null,
      };
      const resultado: ResultadoPase = v ? 'vetado' : row.proyecto_id !== obra ? 'otra_obra' : row.estado !== 'activo' ? 'inactivo' : 'de_esta_obra';
      const f = await this.fotosDe(row.id);
      return { resultado, carnet, persona, fotoUrl: f.fotoUrl, docUrl: f.docUrl, yaMarcadoAt: this._marcas()[row.id] ?? null, local: false };
    } catch {
      return vacio;
    }
  }

  private async fotosDe(personalId: string): Promise<{ fotoUrl: string | null; docUrl: string | null }> {
    try {
      const fotos = await this.personal.getFotos(personalId);
      const pick = async (t: string): Promise<string | null> => {
        const f = fotos.find((x) => x.tipo === t);
        return f ? this.personal.fotoUrl(f.foto_path) : null;
      };
      const [fotoUrl, docUrl] = await Promise.all([pick('persona'), pick('documento')]);
      return { fotoUrl, docUrl };
    } catch {
      return { fotoUrl: null, docUrl: null };
    }
  }

  /** Marca presente: se refleja al instante y viaja por el outbox (idempotente por UUID). */
  async marcar(personaId: string, obra: string): Promise<void> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    await this.sync.enqueue({
      id,
      tipo_op: 'pase_lista_marcar',
      capturado_en,
      payload: { personal_id: personaId, proyecto_id: obra, fecha: fechaHoy(), capturado_en, client_id: id },
      resumen: { tipo: 'pase_lista_marcar', personal_id: personaId, capturado_en },
    });
    await this.guardarMarcas(obra, { ...this._marcas(), [personaId]: capturado_en });
  }

  /** "No es la persona de la foto": se reporta para revisión (no marca presente). */
  async noCoincide(personaId: string, obra: string): Promise<void> {
    const id = crypto.randomUUID();
    const capturado_en = new Date().toISOString();
    await this.sync.enqueue({
      id,
      tipo_op: 'pase_lista_no_coincide',
      capturado_en,
      payload: { personal_id: personaId, proyecto_id: obra, fecha: fechaHoy(), capturado_en, client_id: id },
      resumen: { tipo: 'pase_lista_no_coincide', personal_id: personaId, capturado_en },
    });
  }

  private registerHandlers(): void {
    this.sync.register('pase_lista_marcar', async (payload) => {
      const obra = payload['proyecto_id'] as string;
      const pid = payload['personal_id'] as string;
      const { error } = await this.client.rpc('personal_obra_pase_lista_marcar', {
        p_personal_id: pid,
        p_proyecto_id: obra,
        p_fecha: payload['fecha'],
        p_client_id: payload['client_id'],
      });
      if (!error) return;
      if (!faltaFuncion(error)) throwSyncError(error);
      // Respaldo: levantamiento de hoy (mismo efecto: presente hoy).
      const lev = await this.client.rpc('levantamiento_de_hoy', { p_proyecto_id: obra });
      if (lev.error) throwSyncError(lev.error);
      const m = await this.client.rpc('levantamiento_marcar', { p_personal_id: pid, p_presente: true });
      if (m.error) throwSyncError(m.error);
    });
    this.sync.register('pase_lista_no_coincide', async (payload) => {
      const { error } = await this.client.rpc('personal_obra_pase_lista_no_coincide', {
        p_personal_id: payload['personal_id'],
        p_proyecto_id: payload['proyecto_id'],
        p_client_id: payload['client_id'],
      });
      if (!error) return;
      if (!faltaFuncion(error)) throwSyncError(error);
      // Respaldo: el servidor aún no tiene el contrato SGC-170 → el aviso llega como reporte de error
      // de la app (Tecnología lo ve) en vez de quedarse atascado en el outbox.
      void this.errorReport.report('error', 'pase_lista_no_coincide: la persona no coincide con la foto del carnet', {
        personal_id: payload['personal_id'], proyecto_id: payload['proyecto_id'], fecha: payload['fecha'],
      });
    });
  }
}
