ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS stripe_price_key_yearly text NULL;

UPDATE public.plans SET price_monthly=49, price_yearly=490, monthly_credits=300, stripe_price_key_yearly='immolia_solo_yearly', currency='CHF', updated_at=now() WHERE key='solo';
UPDATE public.plans SET price_monthly=149, price_yearly=1490, monthly_credits=1500, stripe_price_key_yearly='immolia_team_yearly', currency='CHF', updated_at=now() WHERE key='team';
UPDATE public.plans SET price_monthly=349, price_yearly=3490, monthly_credits=5000, stripe_price_key_yearly='immolia_business_yearly', currency='CHF', updated_at=now() WHERE key='business';
UPDATE public.plans SET price_monthly=790, currency='CHF', updated_at=now() WHERE key='enterprise';

UPDATE public.plan_limits l SET limit_value = v.gb, updated_at=now()
FROM (VALUES ('solo',10),('team',50),('business',200)) v(k,gb), public.plans p
WHERE p.key=v.k AND l.plan_id=p.id AND l.limit_key='storage_gb';

UPDATE public.credit_packages c SET price_amount=v.amt, updated_at=now()
FROM (VALUES ('credits-500',19),('credits-2000',59),('credits-5000',129),('credits-20000',399)) v(k,amt)
WHERE c.key=v.k;

CREATE OR REPLACE FUNCTION public.stripe_sync_subscription(_agency_id uuid, _user_id uuid, _stripe_subscription_id text, _stripe_customer_id text, _product_id text, _price_key text, _status text, _period_start timestamp with time zone, _period_end timestamp with time zone, _cancel_at_period_end boolean, _environment text)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE pid uuid; sid uuid; uid uuid; bp text := 'monthly';
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  SELECT id INTO pid FROM plans WHERE stripe_price_key = _price_key;
  IF pid IS NULL THEN
    SELECT id INTO pid FROM plans WHERE stripe_price_key_yearly = _price_key;
    IF pid IS NOT NULL THEN bp := 'yearly'; END IF;
  END IF;
  uid := _user_id;
  IF uid IS NULL THEN SELECT user_id INTO uid FROM subscriptions WHERE stripe_subscription_id=_stripe_subscription_id; END IF;
  IF uid IS NULL THEN SELECT user_id INTO uid FROM agency_memberships WHERE agency_id=_agency_id AND is_active AND role='owner' ORDER BY created_at LIMIT 1; END IF;
  IF uid IS NULL THEN SELECT user_id INTO uid FROM platform_admins WHERE is_system_owner ORDER BY created_at LIMIT 1; END IF;
  INSERT INTO subscriptions(user_id, agency_id, stripe_subscription_id, stripe_customer_id, product_id, price_id, status,
    current_period_start, current_period_end, cancel_at_period_end, environment, plan_id, billing_period, source, billing_source, past_due_since, trial_end, updated_at)
  VALUES (uid, _agency_id, _stripe_subscription_id, _stripe_customer_id, COALESCE(_product_id,''), COALESCE(_price_key,''), _status,
    _period_start, _period_end, COALESCE(_cancel_at_period_end,false), _environment, pid, bp, 'stripe', 'stripe',
    CASE WHEN _status='past_due' THEN now() END, CASE WHEN _status='trialing' THEN _period_end END, now())
  ON CONFLICT (stripe_subscription_id) DO UPDATE SET
    status = EXCLUDED.status, product_id = EXCLUDED.product_id, price_id = EXCLUDED.price_id,
    plan_id = COALESCE(EXCLUDED.plan_id, subscriptions.plan_id),
    billing_period = CASE WHEN EXCLUDED.plan_id IS NOT NULL THEN EXCLUDED.billing_period ELSE subscriptions.billing_period END,
    current_period_start = EXCLUDED.current_period_start, current_period_end = EXCLUDED.current_period_end,
    cancel_at_period_end = EXCLUDED.cancel_at_period_end,
    agency_id = COALESCE(subscriptions.agency_id, EXCLUDED.agency_id),
    billing_source = 'stripe',
    past_due_since = CASE WHEN EXCLUDED.status='past_due' THEN COALESCE(subscriptions.past_due_since, now()) ELSE NULL END,
    trial_end = CASE WHEN EXCLUDED.status='trialing' THEN EXCLUDED.current_period_end ELSE subscriptions.trial_end END,
    updated_at = now()
  RETURNING id INTO sid;
  IF _status = 'active' THEN PERFORM public._commercial_grant_period_credits(sid); END IF;
  RETURN sid;
END $function$;

CREATE OR REPLACE FUNCTION public.commercial_advance_due_periods()
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r record; res jsonb := '[]'::jsonb; op uuid;
BEGIN
  IF NOT (auth.role() = 'service_role' OR session_user = 'postgres') THEN PERFORM public.platform_assert_admin(); END IF;
  FOR r IN SELECT id FROM subscriptions WHERE source='internal' AND status IN ('active','past_due') LOOP
    res := res || jsonb_build_array(jsonb_build_object('subscription_id',r.id) || public.commercial_advance_period(r.id));
  END LOOP;
  -- Stripe-Jahresabos: monatliche Credits innerhalb der laufenden Periode (idempotent je Credit-Monat)
  FOR r IN SELECT id FROM subscriptions WHERE source='stripe' AND billing_period='yearly' AND status='active' AND current_period_end > now() LOOP
    op := public._commercial_grant_period_credits(r.id);
    res := res || jsonb_build_array(jsonb_build_object('subscription_id',r.id,'credit_operation_id',op));
  END LOOP;
  RETURN res;
END $function$;