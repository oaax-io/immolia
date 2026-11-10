-- Gleichwertige Umformulierung: current_agency_id() wird einmal pro Abfrage statt pro Zeile ausgewertet.
-- Semantik identisch zu is_agency_member(agency_id) (agency_id NOT NULL AND = current_agency_id()).
ALTER POLICY leads_tenant_select ON public.leads
  USING (agency_id IS NOT NULL AND agency_id = (SELECT public.current_agency_id()));
ALTER POLICY properties_tenant_select ON public.properties
  USING (agency_id IS NOT NULL AND agency_id = (SELECT public.current_agency_id()));
ALTER POLICY tenant_select ON public.property_media
  USING (agency_id IS NOT NULL AND agency_id = (SELECT public.current_agency_id()));
ALTER POLICY clients_tenant_select ON public.clients
  USING (agency_id IS NOT NULL AND agency_id = (SELECT public.current_agency_id()));

-- Dashboard-Zähler: läuft mit den Rechten des Aufrufers (RLS gilt vollständig).
CREATE OR REPLACE FUNCTION public.dashboard_status_counts()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $$
  SELECT jsonb_build_object(
    'leads', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status::text, count(*) n FROM public.leads GROUP BY 1) s), '{}'::jsonb),
    'properties', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT status::text, count(*) n FROM public.properties GROUP BY 1) s), '{}'::jsonb),
    'clients', COALESCE((SELECT jsonb_object_agg(status, n) FROM (SELECT coalesce(status::text,'null') status, count(*) n FROM public.clients WHERE is_archived = false GROUP BY 1) s), '{}'::jsonb),
    'media_property_ids', COALESCE((SELECT jsonb_agg(DISTINCT property_id) FROM public.property_media WHERE property_id IS NOT NULL), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.dashboard_status_counts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_status_counts() TO authenticated;