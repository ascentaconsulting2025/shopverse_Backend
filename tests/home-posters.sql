-- Run on a disposable database after migrations 016 and 038. Everything rolls back.
begin;
do $$ declare a uuid; b uuid; c uuid; n integer; stored text; begin
 insert into cloudinary_assets(public_id,secure_url,owner_id,cleanup_after) values
  ('shopverse/other/p1','https://res.cloudinary.com/x/image/upload/v1/shopverse/other/p1.jpg',gen_random_uuid(),now()-interval '1 day'),
  ('shopverse/other/unused','https://res.cloudinary.com/x/image/upload/v1/shopverse/other/unused.jpg',gen_random_uuid(),now()-interval '1 day');
 insert into home_posters(position,image_url,link_url) values (1,'https://res.cloudinary.com/x/image/upload/v1/shopverse/other/p1.jpg','/vijaya-vitran') returning id,image_public_id into a,stored;
 assert stored='shopverse/other/p1', 'image id is filled from the upload record';
 insert into home_posters(position,image_url,link_url) values (2,'https://res.cloudinary.com/x/b.jpg','https://example.com') returning id into b;
 insert into home_posters(position,image_url) values (3,'https://res.cloudinary.com/x/c.jpg') returning id into c;

 perform claim_cloudinary_cleanup();
 assert (select state from cloudinary_assets where public_id='shopverse/other/p1')='ready', 'an image used by a poster must be kept';
 assert (select state from cloudinary_assets where public_id='shopverse/other/unused')='deleting', 'an unused image is still cleaned up';

 perform reorder_home_posters(array[c,a,b]);
 assert (select array_agg(id order by position) from home_posters)=array[c,a,b], 'new order is saved';
 begin perform reorder_home_posters(array[c,a]); assert false; exception when raise_exception then null; end;
 begin perform reorder_home_posters(array[c,a,a]); assert false; exception when raise_exception then null; end;

 for n in 1..5 loop
  begin insert into home_posters(position,image_url,link_url) values (4,'https://res.cloudinary.com/x/d.jpg',(array['//evil.test','javascript:alert(1)','http://plain.test','/\evil.test','evil'])[n]); assert false, 'unsafe link accepted'; exception when check_violation then null; end;
 end loop;
 begin insert into home_posters(position,image_url) values (9,'x'); assert false; exception when check_violation then null; end;
 begin insert into home_posters(position,image_url) values (1,'x'); assert false; exception when unique_violation then null; end;
 begin insert into home_posters(position,image_url,starts_at,ends_at) values (4,'x',now(),now()-interval '1 day'); assert false; exception when check_violation then null; end;

 delete from home_posters where id=a;
 assert (select cleanup_after<=now() from cloudinary_assets where public_id='shopverse/other/p1'), 'a removed poster releases its image';
 assert not has_table_privilege('anon','home_posters','select') and not has_function_privilege('anon','reorder_home_posters(uuid[])','execute'), 'browsers cannot reach the table directly';
end $$;
rollback;
