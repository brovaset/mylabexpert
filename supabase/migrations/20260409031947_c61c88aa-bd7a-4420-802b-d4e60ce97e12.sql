
ALTER TABLE public.profiles
  ADD COLUMN blood_pressure_systolic integer,
  ADD COLUMN blood_pressure_diastolic integer,
  ADD COLUMN smoking_status text,
  ADD COLUMN diabetic_status text,
  ADD COLUMN chronic_medications text;
