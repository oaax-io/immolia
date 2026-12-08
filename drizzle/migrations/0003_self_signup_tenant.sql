CREATE OR REPLACE FUNCTION public._immolia_check_subdomain(_slug text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE s text := lower(btrim(coalesce(_slug,'')));
BEGIN
  IF length(s) < 2 OR length(s) > 40 OR s !~ '^[a-z0-9]([a-z0-9-]*[a-z0-9])?$' THEN RETURN 'invalid'; END IF;
  IF EXISTS (SELECT 1 FROM reserved_subdomains r WHERE r.name = s) THEN RETURN 'reserved'; END IF;
  IF EXISTS (SELECT 1 FROM agencies a WHERE a.slug = s) OR NOT public.tenant_subdomain_available(s) THEN RETURN 'taken'; END IF;
  RETURN 'available';
END $$;
REVOKE EXECUTE ON FUNCTION public._immolia_check_subdomain(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._immolia_check_subdomain(text) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_check_subdomain(_slug text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.platform_assert_admin();
  RETURN public._immolia_check_subdomain(_slug);
END $$;

-- Gemeinsamer Provisioning-Kern (identisch zum bisherigen platform_create_tenant-Rumpf).
CREATE OR REPLACE FUNCTION public._immolia_create_tenant_core(_name text, _slug text, _owner_first_name text, _owner_last_name text, _owner_email text, _modules text[], _actor uuid, _audit_action text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  nm text := btrim(coalesce(_name,''));
  s text := lower(btrim(coalesce(_slug,'')));
  fn text := btrim(coalesce(_owner_first_name,''));
  ln text := btrim(coalesce(_owner_last_name,''));
  em text := lower(btrim(coalesce(_owner_email,'')));
  all_modules text[] := public.platform_module_keys();
  mods text[];
  defaults jsonb;
  inv_id uuid; inv_token text; chk text; ag uuid; dom text; owner_id uuid; owner_status text; m text; r app_role;
BEGIN
  IF nm = '' OR length(nm) > 120 THEN RAISE EXCEPTION 'invalid_name' USING ERRCODE='22023'; END IF;
  IF fn = '' OR ln = '' OR length(fn) > 80 OR length(ln) > 80 THEN RAISE EXCEPTION 'invalid_owner' USING ERRCODE='22023'; END IF;
  IF em !~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' OR length(em) > 254 THEN RAISE EXCEPTION 'invalid_email' USING ERRCODE='22023'; END IF;
  chk := public._immolia_check_subdomain(s);
  IF chk <> 'available' THEN RAISE EXCEPTION 'slug_%', chk USING ERRCODE='22023'; END IF;
  IF coalesce(array_length(_modules,1),0) = 0 THEN
    mods := public.platform_default_module_keys();
  ELSE
    SELECT coalesce(array_agg(DISTINCT x), '{}') INTO mods FROM unnest(_modules) x WHERE x = ANY(all_modules);
  END IF;
  mods := (SELECT array_agg(DISTINCT x) FROM unnest(mods || public.platform_core_module_keys()) x);

  INSERT INTO agencies (name, slug, status) VALUES (nm, s, 'active') RETURNING id INTO ag;
  dom := s || '.' || public.tenant_subdomain_root();
  INSERT INTO tenant_domains (agency_id, domain, domain_type, is_primary, verification_status, verified_at)
  VALUES (ag, dom, 'subdomain', true, 'verified', now());
  INSERT INTO company (agency_id, name, country) VALUES (ag, nm, 'CH');
  INSERT INTO brand_settings (agency_id, company_name) VALUES (ag, nm);

  FOREACH m IN ARRAY all_modules LOOP
    INSERT INTO agency_modules (agency_id, module, is_entitled, is_enabled)
    VALUES (ag, m, m = ANY(mods), m = ANY(mods))
    ON CONFLICT (agency_id, module) DO NOTHING;
    FOREACH r IN ARRAY ARRAY['admin','manager','agent','assistant','employee']::app_role[] LOOP
      INSERT INTO module_permissions (agency_id, module, role, can_view, can_create, can_edit_own, can_edit_all, can_delete)
      VALUES (ag, m, r, true,
        r IN ('admin','manager','agent','assistant'),
        r IN ('admin','manager','agent','assistant'),
        r IN ('admin','manager'),
        r = 'admin');
    END LOOP;
  END LOOP;

  defaults := public._immolia_provision_defaults(ag);

  SELECT u.id INTO owner_id FROM auth.users u WHERE lower(u.email) = em LIMIT 1;
  IF owner_id IS NOT NULL THEN
    INSERT INTO agency_memberships (agency_id, user_id, role, is_active) VALUES (ag, owner_id, 'owner', true);
    owner_status := 'active';
  ELSE
    SELECT i.invitation_id, i.token INTO inv_id, inv_token
      FROM public._invitation_issue('tenant_owner', em, ag, 'owner'::app_role, NULL, fn, ln) i;
    owner_status := 'pending_invitation';
  END IF;

  INSERT INTO platform_audit_logs (actor_user_id, action, target_type, target_id, target_label, metadata)
  VALUES (_actor, _audit_action, 'agency', ag, nm, jsonb_build_object(
    'subdomain', dom, 'modules_count', coalesce(array_length(mods,1),0),
    'owner_user_exists', owner_id IS NOT NULL, 'owner_status', owner_status, 'invitation_id', inv_id,
    'core_defaults', defaults));

  RETURN jsonb_build_object('agency_id', ag, 'name', nm, 'domain', dom, 'owner_status', owner_status,
    'owner_user_exists', owner_id IS NOT NULL, 'modules', to_jsonb(mods), 'invitation_token', inv_token,
    'core_defaults', defaults);
END $$;
REVOKE EXECUTE ON FUNCTION public._immolia_create_tenant_core(text,text,text,text,text,text[],uuid,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._immolia_create_tenant_core(text,text,text,text,text,text[],uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.platform_create_tenant(_name text, _slug text, _owner_first_name text, _owner_last_name text, _owner_email text, _modules text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.platform_assert_admin();
  RETURN public._immolia_create_tenant_core(_name, _slug, _owner_first_name, _owner_last_name, _owner_email, _modules, auth.uid(), 'tenant_created');
END $$;

-- Missbrauchsschutz: Registrierungsversuche (nur Server).
CREATE TABLE public.self_signup_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('account','tenant')),
  ip_hash text NULL,
  email text NULL,
  outcome text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX self_signup_attempts_ip_idx ON public.self_signup_attempts (ip_hash, created_at);
CREATE INDEX self_signup_attempts_email_idx ON public.self_signup_attempts (email, created_at);
GRANT ALL ON public.self_signup_attempts TO service_role;
ALTER TABLE public.self_signup_attempts ENABLE ROW LEVEL SECURITY;

-- Selbst-Registrierung: nur service_role (Serverfunktion prüft Sitzung), nur bestätigte Konten ohne Mitgliedschaft.
CREATE OR REPLACE FUNCTION public.self_signup_create_tenant(_user_id uuid, _company text, _slug text, _first_name text, _last_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE em text; confirmed timestamptz; res jsonb; ag uuid; team record; tr record; op uuid;
BEGIN
  SELECT lower(u.email), u.email_confirmed_at INTO em, confirmed FROM auth.users u WHERE u.id = _user_id;
  IF em IS NULL THEN RAISE EXCEPTION 'user_not_found' USING ERRCODE='22023'; END IF;
  IF confirmed IS NULL THEN RAISE EXCEPTION 'email_not_confirmed' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('self_signup:' || _user_id::text));
  IF EXISTS (SELECT 1 FROM agency_memberships m WHERE m.user_id = _user_id) THEN
    RAISE EXCEPTION 'already_member' USING ERRCODE='22023';
  END IF;

  res := public._immolia_create_tenant_core(_company, _slug, _first_name, _last_name, em, NULL, _user_id, 'tenant_self_registered');
  ag := (res->>'agency_id')::uuid;
  IF res->>'owner_status' <> 'active' THEN RAISE EXCEPTION 'owner_not_linked' USING ERRCODE='22023'; END IF;

  -- Test-Plan «Team» + Start-Credits = monthly_credits des Plans (nur diese neue Firma).
  SELECT id, monthly_credits, trial_days INTO team FROM plans WHERE key = 'team' AND status = 'active';
  SELECT * INTO tr FROM agency_trials WHERE agency_id = ag;
  IF team.id IS NOT NULL AND tr.agency_id IS NOT NULL THEN
    IF team.trial_days IS NOT NULL THEN
      UPDATE agency_trials SET trial_end = trial_start + make_interval(days => team.trial_days),
        original_trial_end = trial_start + make_interval(days => team.trial_days) WHERE agency_id = ag
      RETURNING * INTO tr;
    END IF;
    UPDATE subscriptions SET plan_id = team.id, user_id = _user_id, trial_end = tr.trial_end, current_period_end = tr.trial_end
      WHERE id = tr.subscription_id;
    IF coalesce(tr.credits_granted,0) = 0 AND coalesce(team.monthly_credits,0) > 0 THEN
      op := public._credit_insert_grant(ag,'promotional','promotion',team.monthly_credits,tr.trial_end,'trial_credits','trial:'||ag,'grant','trial',ag::text,_user_id);
      UPDATE agency_trials SET credits_granted = team.monthly_credits, credit_operation_id = op WHERE agency_id = ag;
    END IF;
  END IF;
  RETURN res || jsonb_build_object('trial_end', tr.trial_end, 'trial_credits', team.monthly_credits);
END $$;
REVOKE EXECUTE ON FUNCTION public.self_signup_create_tenant(uuid,text,text,text,text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.self_signup_create_tenant(uuid,text,text,text,text) TO service_role;