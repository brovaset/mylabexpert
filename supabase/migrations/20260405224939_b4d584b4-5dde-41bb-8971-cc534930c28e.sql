
CREATE OR REPLACE FUNCTION public.validate_date_of_birth()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.date_of_birth IS NOT NULL THEN
    IF NEW.date_of_birth > CURRENT_DATE THEN
      RAISE EXCEPTION 'Date of birth cannot be in the future';
    END IF;
    IF NEW.date_of_birth < (CURRENT_DATE - INTERVAL '130 years') THEN
      RAISE EXCEPTION 'Date of birth is too far in the past';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER validate_profiles_dob
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.validate_date_of_birth();
