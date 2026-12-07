-- Supabase linter: pin the trigger function's search_path.
alter function public.set_updated_at() set search_path = '';
