-- PROPUESTA (NO APLICADA) — ronda EJ, app 2.83.0. La aplica el PADRE (SGC) con su ledger, --env dev primero (regla 18/19).
-- Hallazgo: el bucket privado `plantillas-docx` solo lo leen admin / módulo `plantillas` / módulo `legal`
-- (policy "plantillas-docx: leer", sql/2026-10-02-cf7-plantillas-word-config-legal.sql:30). Un ingeniero de obra que SÍ gestiona
-- el personal de su obra no puede bajar el Word de las 4 plantillas legales, así que «Generar» desde el expediente falla para él
-- (en la web igual). La app ya muestra un mensaje claro; esto es lo que lo desbloquea.
-- Alcance mínimo: SOLO los .docx de las 4 categorías legales de personal, y SOLO para quien gestiona personal de alguna obra.
-- Verificar antes: que `plantillas_documento` también se pueda LEER (RLS de la tabla) para ese rol, y los nombres reales de las funciones.
begin;
drop policy if exists "plantillas-docx: leer legales de personal" on storage.objects;
create policy "plantillas-docx: leer legales de personal" on storage.objects for select to authenticated
  using (
    bucket_id = 'plantillas-docx'
    and exists (
      select 1 from sgc.plantillas_documento p
       where p.docx_path = storage.objects.name
         and p.activo
         and p.categoria in ('contrato_obra', 'descargo_csd', 'descargo_maestro', 'carta_renuncia')
    )
    and exists (select 1 from sgc.proyectos pr where sgc.puede_gestionar_personal_obra(pr.id))
  );
notify pgrst, 'reload schema';
commit;
-- Reversa: drop policy if exists "plantillas-docx: leer legales de personal" on storage.objects;
