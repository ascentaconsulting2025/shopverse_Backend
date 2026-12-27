-- Up to eight tall posters for the marketplace home page, managed by super admins.
-- Run after 037. Adds one table; no existing table or row is changed.
begin;
create table public.home_posters (
 id uuid primary key default gen_random_uuid(),
 position smallint not null check (position between 1 and 8),
 image_url text not null check (length(image_url) between 1 and 1000),
 image_public_id text,
 title text not null default '' check (length(title) <= 60),
 subtitle text not null default '' check (length(subtitle) <= 90),
 alt_text text not null default '' check (length(alt_text) <= 160),
 link_url text not null default '' check (length(link_url) <= 500 and (link_url = '' or link_url ~ '^(/([^/\\]|$)|https://)')),
 is_ad boolean not null default false,
 is_active boolean not null default true,
 starts_at timestamptz,
 ends_at timestamptz,
 updated_by uuid,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint home_posters_position_key unique (position) deferrable initially immediate,
 constraint home_posters_dates_valid check (ends_at is null or starts_at is null or ends_at > starts_at)
);
alter table public.home_posters enable row level security;
revoke all on public.home_posters from public, anon, authenticated;
grant all on public.home_posters to service_role;

-- Track poster images like every other upload, so replaced ones are cleaned up.
create trigger cloudinary_lifecycle before insert or update or delete on public.home_posters
 for each row execute function public.track_cloudinary_changes();

-- Same function as migration 016 with home_posters added to the tables it checks.
-- Without this the cleanup worker would treat poster images as unused and delete them.
create or replace function public.claim_cloudinary_cleanup() returns setof public.cloudinary_assets
language plpgsql security definer set search_path = public as $$
declare asset public.cloudinary_assets; tab text; used boolean; found_ref boolean;
begin
 perform pg_advisory_xact_lock(716016);
 for asset in select * from public.cloudinary_assets
 where state <> 'deleted' and cleanup_after <= now()
 order by cleanup_after limit 10 for update loop
   found_ref := false;
   foreach tab in array array['businesses','business_people','products','services','events','offers','gallery_photos','business_categories','home_posters'] loop
     execute format('select exists(select 1 from public.%I r where to_jsonb(r)->>''deleted_at'' is null and public.cloudinary_row_uses(to_jsonb(r), $1))', tab)
       into used using asset;
     if used then found_ref := true; exit; end if;
   end loop;
   if found_ref then
     update public.cloudinary_assets set cleanup_after = now() + interval '24 hours' where public_id = asset.public_id;
   else
     update public.cloudinary_assets set state = 'deleting', attempts = attempts + 1,
       cleanup_after = now() + interval '5 minutes' where public_id = asset.public_id
       returning * into asset;
     return next asset;
   end if;
 end loop;
end $$;

-- Saves a complete new order in one statement, so two posters never share a place.
create function public.reorder_home_posters(p_ids uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
 lock table public.home_posters in share row exclusive mode;
 if (select count(*) from public.home_posters) <> coalesce(array_length(p_ids, 1), 0)
   or exists (select 1 from public.home_posters where id <> all (p_ids)) then
   raise exception 'Posters changed' using errcode = 'P0001';
 end if;
 update public.home_posters p set position = o.place, updated_at = now()
 from unnest(p_ids) with ordinality as o(id, place) where o.id = p.id;
end $$;
revoke all on function public.reorder_home_posters(uuid[]) from public, anon, authenticated;
grant execute on function public.reorder_home_posters(uuid[]) to service_role;
revoke all on function public.claim_cloudinary_cleanup() from public, anon, authenticated;
grant execute on function public.claim_cloudinary_cleanup() to service_role;
commit;
