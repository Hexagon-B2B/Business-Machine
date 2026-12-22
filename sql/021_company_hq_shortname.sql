-- 021: company HQ and short name columns
-- The form saves HQ as hq_location (the column that exists). short_name is optional.
-- Run in Supabase SQL editor if company edit still reports a missing column.
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS hq_location text;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS short_name text;
ALTER TABLE public.companies ADD COLUMN IF NOT EXISTS pincode text;
COMMENT ON COLUMN public.companies.hq_location IS 'Headquarters / HQ city';
COMMENT ON COLUMN public.companies.short_name IS 'Short display name; name is the primary label';
