-- PROPUESTA (NO APLICADA) — ronda EK, tarea EK3 (producto Android "CSD Chat"). La aplica el PADRE (SGC) con su ledger, --env dev primero (regla 18/19).
--
-- Contexto: "CSD Chat" (com.constructorasd.csdchat) sale del MISMO bundle web que CSD App, con su propio APK/AAB, versiones y canal
-- de actualización. scripts/release-apk.mjs --producto chat registra y publica en sgc.app_versiones con
--   p_plataforma = 'movil_chat'   (csd sigue usando 'movil', SIN ningún cambio).
-- Decisión de diseño: una plataforma nueva en vez de una columna `producto`. Razón: cada consulta existente de csd
-- (registrar_version / version_publicada('movil') / `plataforma=eq.movil&version=eq.X` de los scripts, la UI de historial,
-- el trigger de push de versión) sigue intacta; con una columna `producto` y la misma versión (2.83.2) en ambos productos
-- chocaría la unicidad (plataforma, version) y habría que filtrar `producto` en cada consulta vieja (bomba de retrocompatibilidad,
-- regla "RPCs backward-compatible >= 2 versiones"). Si el padre prefiere columna `producto`, hay que cambiar el script (1 constante: PLATAFORMA).
--
-- Aditivo y retrocompatible: solo AMPLÍA el dominio permitido de `plataforma`. Ninguna fila existente cambia.
-- RLS / grants: no se crean tablas, funciones ni secuencias nuevas → no hay RLS/grants/sequence grants que añadir (las policies
-- de app_versiones ya filtran por rol, no por valor de plataforma — VERIFICAR abajo).
--
-- VERIFICAR antes de aplicar (no se pudo introspectar desde el hijo):
--   1) El nombre real del CHECK de sgc.app_versiones.plataforma (el bloque DO lo busca por definición, no por nombre).
--   2) Que registrar_version / version_publicada no tengan una lista cerrada ('web','movil') en su cuerpo
--      (el bloque DO final avisa con NOTICE; si la hay, hay que ampliarla con CREATE OR REPLACE conservando la firma actual).
--   3) Que la UI de historial (web) tolere una plataforma desconocida: mostrar 'movil_chat' como "CSD Chat" (paridad web — regla 5).
--   4) Triggers sobre app_versiones (p. ej. el de "version-push", ver memoria CF4): NO deben disparar el push de actualización de
--      CSD App cuando la plataforma sea 'movil_chat' (si filtran por plataforma='movil' ya es correcto; si no, ajustarlo).
begin;

do $$
declare
  c record;
begin
  -- 1) Ampliar el CHECK de plataforma (si existe uno que la restrinja) para aceptar 'movil_chat'.
  for c in
    select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
     where conrelid = 'sgc.app_versiones'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%plataforma%'
  loop
    if c.def not ilike '%movil_chat%' then
      execute format('alter table sgc.app_versiones drop constraint %I', c.conname);
      alter table sgc.app_versiones
        add constraint app_versiones_plataforma_check
        check (plataforma in ('web', 'movil', 'movil_chat'));
      raise notice 'CHECK % reemplazado: ahora acepta web | movil | movil_chat (antes: %)', c.conname, c.def;
    else
      raise notice 'CHECK % ya acepta movil_chat — sin cambios', c.conname;
    end if;
  end loop;
end $$;

-- 2) Aviso (no modifica nada): ¿las funciones de versión tienen una lista cerrada de plataformas?
do $$
declare
  f record;
begin
  for f in
    select p.proname, pg_get_functiondef(p.oid) as def
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'sgc'
       and p.proname in ('registrar_version', 'version_publicada', 'publicar_version')
  loop
    if f.def ~* $re$'web'\s*,\s*'movil'$re$ or f.def ~* $re$in\s*\(\s*'movil'\s*,\s*'web'\s*\)$re$ then
      raise notice 'ATENCIÓN: sgc.% parece validar una lista cerrada de plataformas — ampliar con CREATE OR REPLACE (misma firma) para incluir movil_chat', f.proname;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;

-- Reversa (solo si NO hay filas 'movil_chat'):
--   delete from sgc.app_versiones where plataforma = 'movil_chat';   -- si las hubiera
--   alter table sgc.app_versiones drop constraint app_versiones_plataforma_check;
--   alter table sgc.app_versiones add constraint app_versiones_plataforma_check check (plataforma in ('web','movil'));
