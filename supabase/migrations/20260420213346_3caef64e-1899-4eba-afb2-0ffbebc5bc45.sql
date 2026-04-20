CREATE TABLE IF NOT EXISTS public.rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (key, endpoint, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup
  ON public.rate_limits (key, endpoint, window_start DESC);

ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- No client-side access. Only service role (used by edge functions) can read/write.
-- Intentionally no policies = denied for all authenticated/anon roles.

-- Cleanup function: remove windows older than 1 day
CREATE OR REPLACE FUNCTION public.cleanup_old_rate_limits()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.rate_limits
  WHERE window_start < now() - INTERVAL '1 day';
$$;

-- Atomic increment function for rate limiting
CREATE OR REPLACE FUNCTION public.check_and_increment_rate_limit(
  _key TEXT,
  _endpoint TEXT,
  _max_requests INTEGER,
  _window_seconds INTEGER
)
RETURNS TABLE (allowed BOOLEAN, current_count INTEGER, retry_after_seconds INTEGER)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _bucket TIMESTAMPTZ;
  _count INTEGER;
BEGIN
  -- Bucket the current time into windows of _window_seconds
  _bucket := to_timestamp(floor(extract(epoch FROM now()) / _window_seconds) * _window_seconds);

  INSERT INTO public.rate_limits (key, endpoint, window_start, count)
  VALUES (_key, _endpoint, _bucket, 1)
  ON CONFLICT (key, endpoint, window_start)
  DO UPDATE SET count = rate_limits.count + 1
  RETURNING count INTO _count;

  IF _count > _max_requests THEN
    RETURN QUERY SELECT
      FALSE,
      _count,
      GREATEST(1, _window_seconds - CAST(extract(epoch FROM (now() - _bucket)) AS INTEGER));
  ELSE
    RETURN QUERY SELECT TRUE, _count, 0;
  END IF;
END;
$$;