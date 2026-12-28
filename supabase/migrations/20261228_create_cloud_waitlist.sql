CREATE TABLE IF NOT EXISTS public.cloud_waitlist (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL UNIQUE,
    features TEXT[] NOT NULL DEFAULT ARRAY['manim', 'latex', 'ai'],
    plan_interest TEXT NOT NULL DEFAULT 'paid' CHECK (plan_interest IN ('free', 'paid')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cloud_waitlist ENABLE ROW LEVEL SECURITY;

-- Public cannot read waitlist emails; writes go through FastAPI using service_role.
DROP POLICY IF EXISTS "No public read on cloud_waitlist" ON public.cloud_waitlist;
CREATE POLICY "No public read on cloud_waitlist"
    ON public.cloud_waitlist
    FOR SELECT
    TO anon, authenticated
    USING (false);
