-- Match the checkout normalization for Indian mobile numbers with a trunk prefix.
begin;
create or replace function public.place_saved_address_request(p_customer uuid,p_store uuid,p_key uuid,p_address_id uuid,p_expected jsonb) returns jsonb language plpgsql security definer set search_path=public as $$
declare a customer_addresses%rowtype; result jsonb; address_text text; prior uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_customer::text || ':' || p_key::text,0));
 select id into prior from marketplace_orders where customer_id=p_customer and request_key=p_key;
 if prior is not null then
   select id into prior from marketplace_store_orders where order_id=prior and business_id=p_store;
   if prior is null then raise exception 'Request key already used'; end if;
   return jsonb_build_object('store_order_id',prior,'replayed',true);
 end if;
 select * into a from customer_addresses where user_id=p_customer and id=p_address_id for share;
 if not found then raise exception 'Address unavailable'; end if;
 address_text := concat_ws(', ',a.address_line_1,a.address_line_2,nullif(a.landmark,''),a.city,a.state,a.postal_code,a.country);
 result := place_whatsapp_store_request(p_customer,p_store,p_key,a.full_name,case when regexp_replace(a.phone_number,'[^0-9]','','g') ~ '^0[6-9][0-9]{9}$' then '91' || substr(regexp_replace(a.phone_number,'[^0-9]','','g'),2) when regexp_replace(a.phone_number,'[^0-9]','','g') ~ '^[6-9][0-9]{9}$' then '91' || regexp_replace(a.phone_number,'[^0-9]','','g') else regexp_replace(a.phone_number,'[^0-9]','','g') end,address_text,p_expected);
 update marketplace_orders set delivery_address_snapshot=to_jsonb(a)-'user_id'-'created_at'-'updated_at'-'is_default' where id=(select order_id from marketplace_store_orders where id=(result->>'store_order_id')::uuid);
 return result;
end $$;
commit;
