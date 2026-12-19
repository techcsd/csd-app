-- OBSOLETO (19-dic-2026): el padre aplicó su propio contrato 174 (firmas distintas: recordatorio_crear sin p_id, posponer p_minutos, entrega_marcar_manual, push_registrar_producto(p_tipo,p_clave,p_producto)). La app ya se alineó; NO aplicar este archivo.
-- EK (PROMPT-175) — contrato que la APP consume de los agentes personales + calendario + push por producto.
-- PROPUESTA para el PADRE (SGC): la app NO aplica DDL (regla 18/19). Las tablas son las de PROMPT-174 F1/F5
-- (`agente_recordatorios`, `agente_entregas`, `agente_solicitudes`, `agente_personal`, `calendario_*`,
-- `device_tokens`, `push_suscripciones_web`). Esto es SOLO la capa de RPC fina que la app llama y que 174
-- no nombra con esa firma. Validar nombres/columnas contra la migración real de 174 antes de aplicar
-- (marcado «VERIFICAR»). Backward-compatible: solo agrega funciones; ningún cambio de tablas existentes.
-- Aplicar: dev primero (regla 18), luego prod con OK.
--
-- ── Lo que la app lee (formas JSON que normaliza `mi-agente.model.ts` / `calendario.model.ts`) ─────────────
-- agente_mi_panel() → jsonb {
--   activo bool, es_jefe bool,
--   ahora {titulo, detalle, recordatorio_id, entrega_id} | null,
--   hoy [{id, titulo, inicio, capa 'google'|'sgc'|'agente', ruta}],
--   para_ok [{id, titulo, tipo, ruta}],                       -- borradores /borrador/:id
--   entregables [{id (entrega), nombre, estado, limite, entregado_at, manual bool, frecuencia}],
--   solicitudes [{id, de_nombre, para_nombre, direccion 'entrante'|'saliente', pregunta, respuesta, estado, created_at}],
--   recordatorios [{id, texto, cuando, repetir {tipo, dias}, origen, estado}],
--   informes [{id, tipo 'dia'|'semana'|'equipo'|'manana', periodo, contenido_md, pdf_path, enviado_at}],
--   ajustes {pausado, silencio_desde, silencio_hasta, silencio_domingo, hora_reportes,
--            avisos_mensajes_en 'chat'|'app'|'ambas', canales {push, correo}, recordar_eventos_min }
-- }
-- agente_mi_equipo() → jsonb {miembros [{usuario_id, nombre, entregadas, pendientes, atrasadas}], preguntas_sin_respuesta int}
-- calendario_mis_eventos(p_desde timestamptz, p_hasta timestamptz) → jsonb
--   {eventos [{id, capa, titulo, inicio, fin, todo_dia, lugar, meet_url, ruta, privado, asistentes, organizador}],
--    cuenta {estado 'conectado'|'no_empresa'|'sin_permiso'|'error', ultimo_sync}}   (también se acepta un arreglo plano)
-- agente_conversacion_mia() → uuid (id de la conversación tipo 'agente'; la crea si no existe)
-- Storage: bucket privado `sgc-agente` — evidencias de entregas (`entregas/<entrega_id>/…`) y PDFs de reportes
--   (`agente_informes_personales.pdf_path`). Policies: INSERT/UPDATE del dueño por carpeta; lectura del dueño.
-- Edge `calendario-sync` invocable por la persona autenticada con {ahora:true} (sincroniza SOLO su cuenta).
-- Realtime: publicar sgc.calendario_eventos (la app se suscribe para ver cambios de Google en < 1 min).

begin;

-- 1) Ajustes del agente (merge parcial, solo el dueño).  VERIFICAR: agente_personal.ajustes jsonb
create or replace function sgc.agente_ajustes_guardar(p_ajustes jsonb)
returns jsonb language plpgsql security definer set search_path = sgc, public as $$
declare v_uid uuid := auth.uid(); v_res jsonb;
begin
  if v_uid is null then raise exception 'no autenticado' using errcode = '28000'; end if;
  update agente_personal
     set ajustes = coalesce(ajustes, '{}'::jsonb) || coalesce(p_ajustes, '{}'::jsonb) - 'pausado',
         pausado = coalesce((p_ajustes->>'pausado')::boolean, pausado)
   where usuario_id = v_uid
   returning ajustes || jsonb_build_object('pausado', pausado) into v_res;
  if v_res is null then raise exception 'sin agente personal' using errcode = 'P0002'; end if;
  return v_res;
end $$;

-- 2) Posponer recordatorio (la app manda la nueva fecha ya calculada).
create or replace function sgc.agente_recordatorio_posponer(p_id uuid, p_cuando timestamptz)
returns void language sql security definer set search_path = sgc, public as $$
  update agente_recordatorios set cuando = p_cuando, estado = 'pospuesto'
   where id = p_id and usuario_id = auth.uid() and estado in ('pendiente','enviado','pospuesto');
$$;

-- 3) «Ya lo entregué» (detector `manual`) con evidencia opcional.  VERIFICAR: agente_entregas.evidencia_*
create or replace function sgc.agente_entrega_manual(p_entrega_id uuid, p_evidencia_path text default null)
returns void language plpgsql security definer set search_path = sgc, public as $$
begin
  update agente_entregas
     set estado = 'entregado', entregado_at = now(), detectado_por = 'manual',
         evidencia_tabla = case when p_evidencia_path is null then evidencia_tabla else 'storage:sgc-agente' end
   where id = p_entrega_id and usuario_id = auth.uid() and estado in ('pendiente','atrasado');
end $$;

-- 4) Recordatorio con id de cliente (idempotente) — la app lo crea sin red y lo sube después.
--    Si 174 ya trae `agente_recordatorio_crear(p_texto, p_cuando, p_repetir)` sin p_id, la app cae sola a esa firma.
create or replace function sgc.agente_recordatorio_crear(p_texto text, p_cuando timestamptz, p_repetir jsonb default null, p_id uuid default null)
returns uuid language plpgsql security definer set search_path = sgc, public as $$
declare v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  insert into agente_recordatorios (id, usuario_id, texto, cuando, repetir, origen, estado, canal)
  values (v_id, auth.uid(), p_texto, p_cuando, p_repetir, 'usuario', 'pendiente', 'push')
  on conflict (id) do nothing;
  return v_id;
end $$;

-- 5) Push por producto.  VERIFICAR: device_tokens.producto / push_suscripciones_web.producto (174 F1.6)
--    p_token = token FCM (nativo) o endpoint (web push).
create or replace function sgc.push_registrar_producto(p_token text, p_producto text)
returns void language plpgsql security definer set search_path = sgc, public as $$
begin
  if p_producto not in ('csd_app','csd_chat','sgc_web') then raise exception 'producto inválido' using errcode = '22023'; end if;
  update device_tokens set producto = p_producto where token = p_token and usuario_id = auth.uid();
  update push_suscripciones_web set producto = p_producto where endpoint = p_token and usuario_id = auth.uid();
end $$;

-- Grants (regla 3): authenticated ejecuta; nada de anon.
revoke all on function sgc.agente_ajustes_guardar(jsonb) from public, anon;
revoke all on function sgc.agente_recordatorio_posponer(uuid, timestamptz) from public, anon;
revoke all on function sgc.agente_entrega_manual(uuid, text) from public, anon;
revoke all on function sgc.agente_recordatorio_crear(text, timestamptz, jsonb, uuid) from public, anon;
revoke all on function sgc.push_registrar_producto(text, text) from public, anon;
grant execute on function sgc.agente_ajustes_guardar(jsonb) to authenticated;
grant execute on function sgc.agente_recordatorio_posponer(uuid, timestamptz) to authenticated;
grant execute on function sgc.agente_entrega_manual(uuid, text) to authenticated;
grant execute on function sgc.agente_recordatorio_crear(text, timestamptz, jsonb, uuid) to authenticated;
grant execute on function sgc.push_registrar_producto(text, text) to authenticated;

commit;
