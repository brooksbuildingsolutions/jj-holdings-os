-- Ensure acquisition-stage reads honor the signed-in user's RLS policies.
alter view public.v_acquisition_signal_stage set (security_invoker = true);
