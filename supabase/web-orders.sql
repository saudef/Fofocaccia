-- FoFocaccia Tracker ← website hand-off.
-- Run once in Supabase → SQL editor, on the same project as supabase/schema.sql.
--
-- Lets the public website (anonymous visitors, using the Tracker's public key) ADD a web order and nothing else:
-- only rows whose path starts with "weborders/", only a small JSON object, no reading, no updating, no deleting.
-- Signed-in users keep full access through the existing policies, and realtime already covers the docs table,
-- so a web order shows up in every open dashboard the moment the customer taps "Send order on WhatsApp".

drop policy if exists "website may add a web order" on public.docs;
create policy "website may add a web order" on public.docs
  for insert to anon
  with check (
    path like 'weborders/FF-%'                       -- the website's reference, e.g. weborders/FF-1108-K7QD
    and length(path) <= 40
    and jsonb_typeof(data) = 'object'
    and data ? 'ref' and data ? 'items'
    and (data->>'source') = 'website'
    and pg_column_size(data) < 16000                 -- a real order is about 1–2 KB
  );

-- The table trigger stores auth.uid() in updated_by; for anonymous inserts that is null, which the column allows.
-- To switch the hand-off off: drop policy "website may add a web order" on public.docs;

-- Day-by-day availability. The Tracker's "Days" editor (Web orders tab) keeps one document, public/days:
--   {"days": {"2026-12-04": {"closed": true}, "2026-12-05": {"left": 3}}, "updated_at": "..."}
-- The website reads it with the public key to say "we're full that day" or "3 left" next to the date picker.
-- Only that one path is readable; everything else in the table stays private.
drop policy if exists "website may read the days" on public.docs;
create policy "website may read the days" on public.docs
  for select to anon
  using (path = 'public/days');

