-- Avisos en el móvil (F14): el programador, dentro de Supabase.
--
-- Se ejecuta a mano desde el SQL Editor, con el usuario `postgres`, después de
-- 20261002_avisos_push.sql. Es idempotente: se puede volver a lanzar.
--
-- Los mandaba un workflow de GitHub programado cada 15 minutos, pero GitHub
-- retrasa los programados: en diciembre de 2026 corría cada 7 horas de
-- mediana, y casi ningún evento caía en su hora de aviso. Ahora pg_cron llama
-- cada 15 minutos a la Edge Function `avisos` (supabase/functions/avisos).
--
-- Para ver si va (contesta con lo que ha mandado):
--   select created, status_code, content, error_msg
--     from net._http_response order by created desc limit 5;
--
-- Para pararlo:
--   select cron.unschedule('avisos');

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- La clave con la que la función sabe que la llama este programador. Se
-- inventa aquí y no sale de la base de datos: nadie tiene que copiarla.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'avisos_cron') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'avisos_cron',
      'La manda pg_cron a la Edge Function avisos'
    );
  end if;
end
$$;

/** ¿Es esta la clave del programador? Solo puede preguntarlo la función. */
create or replace function public.avisos_clave_valida(p_clave text) returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from vault.decrypted_secrets
     where name = 'avisos_cron' and decrypted_secret = p_clave
  );
$$;

revoke all on function public.avisos_clave_valida(text) from public, anon, authenticated;
grant execute on function public.avisos_clave_valida(text) to service_role;

-- Lo que toca la función. Sin delete: no borra nada.
grant usage on schema public to service_role;
grant select on public.game_data to service_role;
grant select, update on public.push_subscriptions to service_role;
grant select, insert on public.push_enviados to service_role;

-- A las horas en punto, y cuarto, y media y menos cuarto: un evento de las
-- 18:00 se avisa a las 17:00. Con el mismo nombre, se sustituye el que haya.
select cron.schedule(
  'avisos',
  '*/15 * * * *',
  $cron$
  select net.http_post(
    url := 'https://stqoijcmpnqysoptlhpt.supabase.co/functions/v1/avisos',
    body := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-avisos-clave',
      (select decrypted_secret from vault.decrypted_secrets where name = 'avisos_cron')
    ),
    timeout_milliseconds := 120000
  );
  $cron$
);
