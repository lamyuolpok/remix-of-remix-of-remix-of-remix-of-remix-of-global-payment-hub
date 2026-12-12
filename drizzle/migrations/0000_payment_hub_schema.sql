
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text, business_name text, country text, phone text,
  logo_url text, website text, support_email text,
  verification_status text NOT NULL DEFAULT 'unverified',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, business_name, country, logo_url, website, support_email) ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own profile read" ON public.profiles FOR SELECT TO authenticated USING (id = (select auth.uid()));
CREATE POLICY "own profile update" ON public.profiles FOR UPDATE TO authenticated USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, business_name, country, phone)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'business_name', NEW.raw_user_meta_data->>'country', NEW.raw_user_meta_data->>'phone')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE FUNCTION public.submit_verification() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  UPDATE public.profiles SET verification_status = 'pending' WHERE id = auth.uid() AND verification_status = 'unverified';
END $$;
REVOKE EXECUTE ON FUNCTION public.submit_verification() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_verification() TO authenticated, service_role;

CREATE FUNCTION public.is_verified(uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = uid AND verification_status = 'verified')
$$;
REVOKE EXECUTE ON FUNCTION public.is_verified(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_verified(uuid) TO authenticated, service_role;

CREATE TABLE public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  currency text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, currency)
);
GRANT SELECT, DELETE ON public.wallets TO authenticated;
GRANT INSERT (currency) ON public.wallets TO authenticated;
GRANT ALL ON public.wallets TO service_role;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own wallets read" ON public.wallets FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own wallets insert" ON public.wallets FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own wallets delete" ON public.wallets FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.virtual_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  label text NOT NULL CHECK (length(label) <= 60),
  holder_name text, phone text, email text, billing_country text, billing_city text, billing_address text, postal_code text,
  number text NOT NULL DEFAULT ('4' || lpad((floor(random()*1e15))::bigint::text, 15, '0')),
  last4 text NOT NULL DEFAULT '',
  expiry text NOT NULL DEFAULT to_char(now() + interval '3 years', 'MM/YY'),
  spend_limit numeric NOT NULL DEFAULT 1000 CHECK (spend_limit >= 0),
  currency text NOT NULL DEFAULT 'USD',
  frozen boolean NOT NULL DEFAULT false,
  template text NOT NULL DEFAULT 'indigo',
  color text, bg_image text, logo_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX virtual_cards_user_idx ON public.virtual_cards (user_id, created_at);
CREATE FUNCTION public.set_card_last4() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.last4 := right(NEW.number, 4); RETURN NEW; END $$;
CREATE TRIGGER virtual_cards_last4 BEFORE INSERT OR UPDATE OF number ON public.virtual_cards FOR EACH ROW EXECUTE FUNCTION public.set_card_last4();
GRANT SELECT, DELETE ON public.virtual_cards TO authenticated;
GRANT INSERT (label, holder_name, phone, email, billing_country, billing_city, billing_address, postal_code, spend_limit, currency, template, color, bg_image, logo_url),
  UPDATE (label, holder_name, phone, email, billing_country, billing_city, billing_address, postal_code, spend_limit, frozen, template, color, bg_image, logo_url) ON public.virtual_cards TO authenticated;
GRANT ALL ON public.virtual_cards TO service_role;
ALTER TABLE public.virtual_cards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own cards read" ON public.virtual_cards FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own cards insert" ON public.virtual_cards FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own cards update" ON public.virtual_cards FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own cards delete" ON public.virtual_cards FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  kind text NOT NULL CHECK (kind IN ('payin', 'payout', 'withdraw')),
  method text NOT NULL CHECK (length(method) <= 80),
  amount numeric NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'USD',
  counterparty text CHECK (length(counterparty) <= 300),
  status text NOT NULL DEFAULT 'successful',
  reference text NOT NULL DEFAULT ('TX' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  card_id uuid REFERENCES public.virtual_cards(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX transactions_user_idx ON public.transactions (user_id, created_at DESC);
CREATE INDEX transactions_card_idx ON public.transactions (card_id);
CREATE FUNCTION public.set_transaction_status() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.kind = 'payin' OR NEW.method = ANY (ARRAY['M-Pesa','Airtel Money','Tigo Pesa','HaloPesa','MTN MoMo','Vodafone Cash','AirtelTigo Money','Zamtel Kwacha','Opay','Paybill','Till number']) THEN
    NEW.status := 'successful';
  ELSE
    NEW.status := 'with bank';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transactions_status BEFORE INSERT ON public.transactions FOR EACH ROW EXECUTE FUNCTION public.set_transaction_status();
GRANT SELECT ON public.transactions TO authenticated;
GRANT INSERT (kind, method, amount, currency, counterparty, card_id) ON public.transactions TO authenticated;
GRANT ALL ON public.transactions TO service_role;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own tx read" ON public.transactions FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own tx insert" ON public.transactions FOR INSERT TO authenticated WITH CHECK (
  user_id = (select auth.uid())
  AND (kind = 'payin' OR (select public.is_verified((select auth.uid()))))
  AND (card_id IS NULL OR card_id IN (SELECT id FROM public.virtual_cards WHERE user_id = (select auth.uid())))
);

CREATE TABLE public.card_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  card_id uuid NOT NULL REFERENCES public.virtual_cards(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('topup', 'pullout')),
  amount numeric NOT NULL CHECK (amount > 0),
  currency text NOT NULL,
  reference text NOT NULL DEFAULT ('CT' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX card_transfers_user_idx ON public.card_transfers (user_id, created_at DESC);
CREATE INDEX card_transfers_card_idx ON public.card_transfers (card_id);
GRANT SELECT ON public.card_transfers TO authenticated;
GRANT ALL ON public.card_transfers TO service_role;
ALTER TABLE public.card_transfers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own transfers read" ON public.card_transfers FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

CREATE FUNCTION public.transfer_card_funds(p_card_id uuid, p_direction text, p_amount numeric) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  c public.virtual_cards;
  wallet numeric;
  card numeric;
  ref text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF p_direction NOT IN ('topup', 'pullout') THEN RAISE EXCEPTION 'Invalid direction'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Enter an amount above zero'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(uid::text));
  SELECT * INTO c FROM public.virtual_cards WHERE id = p_card_id AND user_id = uid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Card not found'; END IF;
  IF NOT public.is_verified(uid) THEN RAISE EXCEPTION 'Verify your account before transferring card funds'; END IF;
  IF c.frozen THEN RAISE EXCEPTION 'Unfreeze this card before transferring funds'; END IF;
  SELECT COALESCE(SUM(CASE WHEN kind = 'payin' THEN amount ELSE -amount END), 0) INTO wallet
    FROM public.transactions WHERE user_id = uid AND currency = c.currency AND card_id IS NULL;
  SELECT wallet - COALESCE(SUM(CASE WHEN direction = 'topup' THEN amount ELSE -amount END), 0) INTO wallet
    FROM public.card_transfers WHERE user_id = uid AND currency = c.currency;
  SELECT COALESCE((SELECT SUM(CASE WHEN direction = 'topup' THEN amount ELSE -amount END) FROM public.card_transfers WHERE card_id = c.id AND currency = c.currency), 0)
       - COALESCE((SELECT SUM(CASE WHEN kind = 'payin' THEN -amount ELSE amount END) FROM public.transactions WHERE card_id = c.id AND currency = c.currency), 0) INTO card;
  IF p_direction = 'topup' AND p_amount > wallet THEN RAISE EXCEPTION 'Not enough funds in your % wallet', c.currency; END IF;
  IF p_direction = 'pullout' AND p_amount > card THEN RAISE EXCEPTION 'Not enough funds on this card'; END IF;
  INSERT INTO public.card_transfers (user_id, card_id, direction, amount, currency) VALUES (uid, c.id, p_direction, p_amount, c.currency) RETURNING reference INTO ref;
  RETURN ref;
END $$;
REVOKE EXECUTE ON FUNCTION public.transfer_card_funds(uuid, text, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.transfer_card_funds(uuid, text, numeric) TO authenticated, service_role;

CREATE TABLE public.bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL CHECK (length(name) <= 80),
  category text NOT NULL, country text NOT NULL, currency text NOT NULL,
  amount numeric CHECK (amount IS NULL OR amount > 0),
  account_ref text CHECK (length(account_ref) <= 80),
  description text CHECK (length(description) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bills_user_idx ON public.bills (user_id, created_at DESC);
GRANT SELECT, DELETE ON public.bills TO authenticated;
GRANT INSERT (name, category, country, currency, amount, account_ref, description), UPDATE (name, category, country, currency, amount, account_ref, description) ON public.bills TO authenticated;
GRANT ALL ON public.bills TO service_role;
ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own bills read" ON public.bills FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own bills insert" ON public.bills FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own bills update" ON public.bills FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own bills delete" ON public.bills FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.airtime_prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  utility_type text NOT NULL DEFAULT 'Airtime',
  network text NOT NULL, country text NOT NULL, currency text NOT NULL,
  face_value numeric NOT NULL CHECK (face_value > 0),
  price numeric NOT NULL CHECK (price > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX airtime_prices_user_idx ON public.airtime_prices (user_id, country);
GRANT SELECT, DELETE ON public.airtime_prices TO authenticated;
GRANT INSERT (utility_type, network, country, currency, face_value, price), UPDATE (price) ON public.airtime_prices TO authenticated;
GRANT ALL ON public.airtime_prices TO service_role;
ALTER TABLE public.airtime_prices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own prices read" ON public.airtime_prices FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own prices insert" ON public.airtime_prices FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own prices update" ON public.airtime_prices FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own prices delete" ON public.airtime_prices FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.content_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  parent_id uuid REFERENCES public.content_items(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('file', 'folder')),
  name text NOT NULL CHECK (length(name) <= 200),
  storage_path text, mime text, size bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX content_items_user_idx ON public.content_items (user_id);
CREATE INDEX content_items_parent_idx ON public.content_items (parent_id);
GRANT SELECT, DELETE ON public.content_items TO authenticated;
GRANT INSERT (parent_id, kind, name, storage_path, mime, size), UPDATE (name, parent_id) ON public.content_items TO authenticated;
GRANT ALL ON public.content_items TO service_role;
ALTER TABLE public.content_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own content read" ON public.content_items FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own content insert" ON public.content_items FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND (storage_path IS NULL OR storage_path LIKE (select auth.uid())::text || '/%'));
CREATE POLICY "own content update" ON public.content_items FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own content delete" ON public.content_items FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.payment_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  slug text NOT NULL UNIQUE DEFAULT substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  title text NOT NULL CHECK (length(title) <= 120),
  description text CHECK (length(description) <= 500),
  amount numeric NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'USD',
  methods text[] NOT NULL DEFAULT '{}',
  content_id uuid REFERENCES public.content_items(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_links_user_idx ON public.payment_links (user_id, created_at DESC);
CREATE INDEX payment_links_content_idx ON public.payment_links (content_id);
GRANT SELECT, DELETE ON public.payment_links TO authenticated;
GRANT INSERT (title, description, amount, currency, methods, content_id), UPDATE (title, description, amount, currency, methods, content_id, active) ON public.payment_links TO authenticated;
GRANT ALL ON public.payment_links TO service_role;
ALTER TABLE public.payment_links ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own links read" ON public.payment_links FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "own links insert" ON public.payment_links FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND (content_id IS NULL OR content_id IN (SELECT id FROM public.content_items WHERE user_id = (select auth.uid()))));
CREATE POLICY "own links update" ON public.payment_links FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "own links delete" ON public.payment_links FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

CREATE TABLE public.api_keys (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  publishable_key text NOT NULL,
  secret_hash text NOT NULL,
  secret_hint text NOT NULL,
  rotated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT (user_id, publishable_key, secret_hint, rotated_at, created_at) ON public.api_keys TO authenticated;
GRANT ALL ON public.api_keys TO service_role;
ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own api key read" ON public.api_keys FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE FUNCTION public.issue_api_key(p_rotate boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  uid uuid := auth.uid();
  secret text;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF NOT p_rotate AND EXISTS (SELECT 1 FROM public.api_keys WHERE user_id = uid) THEN RETURN NULL; END IF;
  secret := 'sk_live_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  INSERT INTO public.api_keys (user_id, publishable_key, secret_hash, secret_hint)
  VALUES (uid, 'pk_live_' || replace(gen_random_uuid()::text, '-', ''), encode(sha256(convert_to(secret, 'UTF8')), 'hex'), right(secret, 4))
  ON CONFLICT (user_id) DO UPDATE SET secret_hash = EXCLUDED.secret_hash, secret_hint = EXCLUDED.secret_hint, rotated_at = now();
  RETURN secret;
END $$;
REVOKE EXECUTE ON FUNCTION public.issue_api_key(boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.issue_api_key(boolean) TO authenticated, service_role;

CREATE TABLE public.webhook_endpoints (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  url text NOT NULL CHECK (url ~ '^https://[^\s]+$' AND length(url) <= 500),
  events text[] NOT NULL DEFAULT '{}',
  secret text NOT NULL DEFAULT ('whsec_' || replace(gen_random_uuid()::text, '-', '')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX webhook_endpoints_user_idx ON public.webhook_endpoints (user_id, created_at DESC);
GRANT SELECT, DELETE ON public.webhook_endpoints TO authenticated;
GRANT INSERT (url, events), UPDATE (url, events, active) ON public.webhook_endpoints TO authenticated;
GRANT ALL ON public.webhook_endpoints TO service_role;
ALTER TABLE public.webhook_endpoints ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own webhooks read" ON public.webhook_endpoints FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY "own webhooks insert" ON public.webhook_endpoints FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "own webhooks update" ON public.webhook_endpoints FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY "own webhooks delete" ON public.webhook_endpoints FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));

CREATE TABLE public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  email text NOT NULL CHECK (length(email) <= 160),
  full_name text NOT NULL CHECK (length(full_name) <= 80),
  role text NOT NULL CHECK (role IN ('Admin', 'Finance', 'Developer', 'Support', 'Viewer')),
  access text[] NOT NULL DEFAULT '{}',
  status text NOT NULL DEFAULT 'invited',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX team_members_owner_email_idx ON public.team_members (owner_id, lower(email));
GRANT SELECT, DELETE ON public.team_members TO authenticated;
GRANT INSERT (email, full_name, role, access), UPDATE (full_name, role, access) ON public.team_members TO authenticated;
GRANT ALL ON public.team_members TO service_role;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "owner team read" ON public.team_members FOR SELECT TO authenticated USING (owner_id = (SELECT auth.uid()));
CREATE POLICY "owner team insert" ON public.team_members FOR INSERT TO authenticated WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "owner team update" ON public.team_members FOR UPDATE TO authenticated USING (owner_id = (SELECT auth.uid())) WITH CHECK (owner_id = (SELECT auth.uid()));
CREATE POLICY "owner team delete" ON public.team_members FOR DELETE TO authenticated USING (owner_id = (SELECT auth.uid()));

CREATE POLICY "own files read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id IN ('card-designs', 'content') AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "own files insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id IN ('card-designs', 'content') AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "own files update" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id IN ('card-designs', 'content') AND (storage.foldername(name))[1] = (select auth.uid())::text);
CREATE POLICY "own files delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id IN ('card-designs', 'content') AND (storage.foldername(name))[1] = (select auth.uid())::text);
