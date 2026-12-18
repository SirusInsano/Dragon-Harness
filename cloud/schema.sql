-- Dragon Harness • dedicated Supabase project
begin;
create table if not exists public.dragon_chats (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(title) between 1 and 150),
  revision integer not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now(),
  unique(owner_id,id)
);
create index if not exists dragon_recent on public.dragon_chats(owner_id,updated_at desc,id);
create table if not exists public.dragon_messages (
  owner_id uuid not null,
  chat_id uuid not null,
  seq integer not null check (seq > 0),
  message_id uuid not null,
  role text not null check (role in ('user','assistant')),
  body text not null check (octet_length(body) between 1 and 524288),
  created_at timestamptz not null default now(),
  primary key (chat_id,seq),
  unique (chat_id,message_id),
  foreign key (owner_id,chat_id) references public.dragon_chats(owner_id,id) on delete cascade
);
alter table public.dragon_chats enable row level security;
alter table public.dragon_messages enable row level security;
revoke all on public.dragon_chats, public.dragon_messages from public, anon, authenticated;
grant select on public.dragon_chats, public.dragon_messages to authenticated;
drop policy if exists own_chats on public.dragon_chats;
drop policy if exists own_messages on public.dragon_messages;
create policy own_chats on public.dragon_chats for select to authenticated using (owner_id=(select auth.uid()));
create policy own_messages on public.dragon_messages for select to authenticated using (owner_id=(select auth.uid()));

-- Writes are serialized per owner. No user-supplied owner, no silent overwrites.
create or replace function public.dragon_append(p_chat uuid,p_title text,p_revision integer,p_items jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  rev integer;
  n integer := jsonb_array_length(p_items);
begin
  if u is null or p_chat is null or p_revision is null or p_revision<0 or n is null or n not between 1 and 500
    or octet_length(p_items::text)>2097152 then raise exception 'invalid_request'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,0));
  select revision into rev from public.dragon_chats where id=p_chat and owner_id=u for update;
  if not found then
    if p_revision<>0 then raise exception 'reload_chat'; end if;
    if (select count(*) from public.dragon_chats where owner_id=u)>=1000 then raise exception 'chat_limit'; end if;
    insert into public.dragon_chats(id,owner_id,title) values(p_chat,u,left(trim(p_title),150));
    rev:=0;
  end if;
  if rev<>p_revision then
    if rev>=p_revision+n and not exists(
      select 1 from jsonb_array_elements(p_items) with ordinality a(x,i)
      where not exists(select 1 from public.dragon_messages m where m.owner_id=u and m.chat_id=p_chat
        and m.seq=p_revision+i and m.message_id=(x->>'id')::uuid and m.body=x->>'body' and m.role=x->>'role')
    ) then return p_revision+n; end if;
    raise exception 'reload_chat';
  end if;
  if rev+n>100000 then raise exception 'message_limit'; end if;
  insert into public.dragon_messages(owner_id,chat_id,seq,message_id,role,body)
    select u,p_chat,rev+i,(x->>'id')::uuid,x->>'role',x->>'body'
    from jsonb_array_elements(p_items) with ordinality a(x,i);
  update public.dragon_chats set revision=rev+n,updated_at=now() where id=p_chat and owner_id=u;
  return rev+n;
end $$;
revoke all on function public.dragon_append(uuid,text,integer,jsonb) from public,anon;
grant execute on function public.dragon_append(uuid,text,integer,jsonb) to authenticated;
commit;
