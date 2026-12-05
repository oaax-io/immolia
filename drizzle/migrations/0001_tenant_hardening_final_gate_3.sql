ALTER TABLE public.appointments ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.bank_accounts ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.brand_settings ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.checklist_templates ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.checklists ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.clients ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.commission_record_splits ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.commission_records ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.commission_targets ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.direct_messages ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.document_templates ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.documents ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.financing_dossiers ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.financing_links ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.generated_documents ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.hypo_calculations ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.leads ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.livekit_settings ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.mandate_commission_splits ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.mandates ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.master_list_values ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.matches ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.module_permissions ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.nda_agreements ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.properties ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.property_feature_options ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.property_market_analyses ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.property_media ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.property_ownerships ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.reservations ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.subscriptions ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.tasks ALTER COLUMN agency_id SET NOT NULL;
ALTER TABLE public.trash_items ALTER COLUMN agency_id SET NOT NULL;

CREATE POLICY fg3_tenant_domains_select ON public.tenant_domains AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.is_agency_member(agency_id));
CREATE POLICY fg3_tenant_domains_no_insert ON public.tenant_domains AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (false);
CREATE POLICY fg3_tenant_domains_no_update ON public.tenant_domains AS RESTRICTIVE FOR UPDATE TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY fg3_tenant_domains_no_delete ON public.tenant_domains AS RESTRICTIVE FOR DELETE TO authenticated USING (false);

CREATE POLICY fg3_storage_object_tenants_select ON public.storage_object_tenants AS RESTRICTIVE FOR SELECT TO authenticated
  USING (agency_id = (SELECT public.current_agency_id()));

CREATE POLICY fg3_memberships_select ON public.agency_memberships AS RESTRICTIVE FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR agency_id = (SELECT public.current_agency_id()));

CREATE OR REPLACE FUNCTION public.trash_restore(_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  _item public.trash_items%ROWTYPE;
  _allowed text[] := ARRAY['properties','clients','leads','tasks','appointments','documents','mandates','reservations','checklists','nda_agreements','financing_dossiers','property_media','generated_documents','client_financial_items','matches'];
  _payload jsonb;
BEGIN
  SELECT * INTO _item FROM public.trash_items WHERE id = _id;
  IF _item.id IS NULL THEN RAISE EXCEPTION 'Eintrag nicht gefunden'; END IF;
  IF _item.agency_id IS DISTINCT FROM public.current_agency_id() THEN RAISE EXCEPTION 'Keine Berechtigung'; END IF;
  IF NOT (_item.table_name = ANY(_allowed)) THEN RAISE EXCEPTION 'Wiederherstellung für % nicht unterstützt', _item.table_name; END IF;
  _payload := _item.payload;
  IF NULLIF(_payload->>'agency_id','') IS NOT NULL AND (_payload->>'agency_id')::uuid IS DISTINCT FROM _item.agency_id THEN
    RAISE EXCEPTION 'Keine Berechtigung' USING ERRCODE = '42501';
  END IF;
  IF _payload ? 'agency_id' THEN _payload := jsonb_set(_payload, '{agency_id}', to_jsonb(_item.agency_id)); END IF;
  EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_record(NULL::public.%I, $1) ON CONFLICT (id) DO NOTHING', _item.table_name, _item.table_name) USING _payload;
  DELETE FROM public.trash_items WHERE id = _id;
END
$function$;