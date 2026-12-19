create table public.dragon_model_vault (
 owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
 revision integer not null check(revision>0),
 payload text not null check(octet_length(payload) between 64 and 262144)
);
alter table public.dragon_model_vault enable row level security;
revoke all on public.dragon_model_vault from public, anon, authenticated;
grant select,insert(revision,payload),update(revision,payload),delete on public.dragon_model_vault to authenticated;
create policy own_vault on public.dragon_model_vault for all to authenticated
 using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create function public.dragon_vault_save(p_base integer,p_payload text)
 returns integer language plpgsql security invoker set search_path='' as $$
declare next_revision integer;
begin
 if p_base=0 then
  insert into public.dragon_model_vault(revision,payload) values(1,p_payload)
    on conflict do nothing returning revision into next_revision;
 elsif p_payload is null then
  delete from public.dragon_model_vault where owner_id=auth.uid() and revision=p_base returning 0 into next_revision;
 else
  update public.dragon_model_vault set revision=revision+1,payload=p_payload
   where owner_id=auth.uid() and revision=p_base returning revision into next_revision;
 end if;
 return coalesce(next_revision,-1);
end;
$$;
revoke all on function public.dragon_vault_save(integer,text) from public,anon,authenticated;
grant execute on function public.dragon_vault_save(integer,text) to authenticated;
