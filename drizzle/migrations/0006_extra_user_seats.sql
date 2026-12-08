ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS extra_seats integer NULL;

UPDATE public.plans SET monthly_credits = 2500 WHERE key = 'business';

UPDATE public.plan_limits pl SET policy = 'hard_limit', overage_credit_cost = NULL
  FROM public.plans p WHERE p.id = pl.plan_id AND pl.limit_key = 'users' AND p.key IN ('solo','team','business');

CREATE OR REPLACE FUNCTION public.agency_extra_seats(_agency_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT COALESCE(MAX(s.extra_seats), 0)::int FROM public.subscriptions s
   WHERE s.agency_id = _agency_id AND s.source = 'stripe' AND s.status IN ('active','trialing','past_due');
$$;
REVOKE EXECUTE ON FUNCTION public.agency_extra_seats(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.agency_extra_seats(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.agency_effective_limit(_agency_id uuid, _key text)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE pl record; add_sum bigint := 0; add_unl boolean := false; m record; pol text;
BEGIN
  IF NOT public.commercial_can_read(_agency_id) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT * INTO m FROM usage_meters WHERE key=_key;
  IF m.kind = 'core_unlimited' THEN
    RETURN jsonb_build_object('key',_key,'defined',true,'unlimited',true,'value',NULL,'policy','unlimited','core',true);
  END IF;
  SELECT limit_value, is_unlimited, policy, period, overage_credit_cost, unit INTO pl FROM public.plan_limits
   WHERE plan_id = public.agency_active_plan_id(_agency_id) AND limit_key = _key;
  SELECT COALESCE(SUM(i.increment_per_unit * aa.quantity), 0), COALESCE(bool_or(i.is_unlimited), false)
    INTO add_sum, add_unl
    FROM public.agency_addons aa
    JOIN public.addons a ON a.id = aa.addon_id AND a.status <> 'draft'
    JOIN public.addon_limit_increments i ON i.addon_id = aa.addon_id AND i.limit_key = _key
   WHERE aa.agency_id = _agency_id AND aa.status = 'active' AND aa.starts_at <= now() AND (aa.ends_at IS NULL OR aa.ends_at > now());
  -- Zusatzbenutzer kommen nur aus dem Stripe-Abo (subscriptions.extra_seats)
  IF _key = 'users' THEN add_sum := add_sum + public.agency_extra_seats(_agency_id); END IF;
  IF pl IS NULL AND NOT add_unl AND add_sum = 0 THEN
    RETURN jsonb_build_object('key', _key, 'defined', false, 'unlimited', false, 'value', NULL, 'policy', NULL);
  END IF;
  IF COALESCE(pl.is_unlimited, false) OR add_unl THEN
    RETURN jsonb_build_object('key', _key, 'defined', true, 'unlimited', true, 'value', NULL, 'policy', 'unlimited');
  END IF;
  pol := COALESCE(pl.policy, 'included');
  RETURN jsonb_build_object('key', _key, 'defined', true, 'unlimited', false,
    'value', COALESCE(pl.limit_value, 0) + add_sum, 'plan_value', pl.limit_value, 'addon_value', add_sum,
    'policy', pol, 'period', COALESCE(pl.period, m.default_period, 'none'),
    'overage_credit_cost', pl.overage_credit_cost, 'unit', COALESCE(pl.unit, m.unit));
END $function$;

CREATE OR REPLACE FUNCTION public.stripe_set_extra_seats(_stripe_subscription_id text, _extra_seats integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  UPDATE public.subscriptions SET extra_seats = GREATEST(COALESCE(_extra_seats,0),0), updated_at = now()
   WHERE stripe_subscription_id = _stripe_subscription_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.stripe_set_extra_seats(text, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.stripe_set_extra_seats(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.invitation_create_tenant_member(_email text, _role text, _first_name text DEFAULT NULL::text, _last_name text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE ag uuid := public.current_agency_id(); r public.app_role; em text := lower(btrim(coalesce(_email,''))); res record; lim jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE='42501'; END IF;
  IF ag IS NULL THEN RAISE EXCEPTION 'no_workspace' USING ERRCODE='42501'; END IF;
  IF NOT public.is_agency_owner_or_admin(ag) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  IF _role NOT IN ('owner','admin','manager','agent','assistant','employee') THEN RAISE EXCEPTION 'invalid_role' USING ERRCODE='22023'; END IF;
  r := _role::public.app_role;
  IF r = 'owner' AND NOT public.has_agency_role(ag, ARRAY['owner']::public.app_role[]) THEN
    RAISE EXCEPTION 'forbidden_owner' USING ERRCODE='42501';
  END IF;
  IF EXISTS (SELECT 1 FROM agency_memberships m JOIN auth.users u ON u.id = m.user_id
             WHERE m.agency_id = ag AND m.is_active AND lower(u.email) = em) THEN
    RAISE EXCEPTION 'already_member' USING ERRCODE='23505';
  END IF;
  -- Benutzerlimit: kein Credit-Mehrverbrauch, sondern Zusatzbenutzer buchen
  lim := public.agency_effective_limit(ag, 'users');
  IF (lim->>'defined')::boolean AND NOT (lim->>'unlimited')::boolean AND lim->>'policy' = 'hard_limit'
     AND public.commercial_usage_current(ag, 'users', 'none') >= (lim->>'value')::bigint THEN
    RAISE EXCEPTION 'user_limit_reached' USING ERRCODE='P0001';
  END IF;
  SELECT * INTO res FROM public._invitation_issue('tenant_member', em, ag, r, NULL, _first_name, _last_name);
  INSERT INTO activity_logs (actor_id, action, related_type, related_id, metadata, agency_id)
  VALUES (auth.uid(), 'invitation_created', 'invitation', res.invitation_id,
    jsonb_build_object('invitation_id', res.invitation_id, 'type','tenant_member','target_email',em,'role',r,'agency_id',ag), ag);
  RETURN jsonb_build_object('invitation_id', res.invitation_id, 'token', res.token, 'email_delivery_status', 'not_configured');
END $function$;