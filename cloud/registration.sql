create schema if not exists dragon_private;
revoke all on schema dragon_private from public, anon, authenticated;
create table dragon_private.registration_windows (
  slot text primary key, window_start timestamptz not null, attempts int not null
);
create function public.dragon_allow_registration(p_slot text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
 k text;
 hits integer;
begin
 if p_slot is null or p_slot !~ '^[0-9a-f]{64}$' then return false; end if;
 foreach k in array array['global',p_slot] loop
   insert into dragon_private.registration_windows as w values(k,now(),1)
   on conflict(slot) do update set
   attempts=case when w.window_start < now()-interval '15 minutes' then 1 else w.attempts+1 end,
   window_start=case when w.window_start < now()-interval '15 minutes' then now() else w.window_start end
   returning attempts into hits;
   if hits > (case when k='global' then 120 else 8 end) then return false; end if;
 end loop;
 delete from dragon_private.registration_windows where window_start < now()-interval '1 day';
 return true;
end $$;
revoke all on function public.dragon_allow_registration(text) from public,anon,authenticated;
grant execute on function public.dragon_allow_registration(text) to service_role;