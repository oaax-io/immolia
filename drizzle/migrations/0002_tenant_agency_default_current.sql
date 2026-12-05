DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['appointments','bank_accounts','brand_settings','checklist_templates','checklists','clients','commission_record_splits','commission_records','commission_targets','direct_messages','document_templates','documents','financing_dossiers','financing_links','generated_documents','hypo_calculations','leads','livekit_settings','mandate_commission_splits','mandates','master_list_values','matches','module_permissions','nda_agreements','properties','property_feature_options','property_market_analyses','property_media','property_ownerships','reservations','subscriptions','tasks','trash_items'] LOOP
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN agency_id SET DEFAULT public.current_agency_id()', t);
  END LOOP;
END $$;