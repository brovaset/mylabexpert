
-- Create lab_uploads table
CREATE TABLE public.lab_uploads (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_path TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.lab_uploads ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own uploads"
  ON public.lab_uploads FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own uploads"
  ON public.lab_uploads FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own uploads"
  ON public.lab_uploads FOR DELETE
  USING (auth.uid() = user_id);

-- Create lab_results table
CREATE TABLE public.lab_results (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  upload_id UUID NOT NULL REFERENCES public.lab_uploads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  test_name TEXT NOT NULL,
  value TEXT NOT NULL,
  unit TEXT NOT NULL,
  normal_range TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('normal', 'borderline', 'abnormal')),
  explanation TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.lab_results ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own results"
  ON public.lab_results FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own results"
  ON public.lab_results FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete their own results"
  ON public.lab_results FOR DELETE
  USING (auth.uid() = user_id);

-- Create indexes
CREATE INDEX idx_lab_uploads_user_id ON public.lab_uploads(user_id);
CREATE INDEX idx_lab_results_user_id ON public.lab_results(user_id);
CREATE INDEX idx_lab_results_upload_id ON public.lab_results(upload_id);
CREATE INDEX idx_lab_results_test_name ON public.lab_results(test_name, user_id);

-- Storage bucket for lab files
INSERT INTO storage.buckets (id, name, public) VALUES ('lab-files', 'lab-files', false);

CREATE POLICY "Users can view their own lab files"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'lab-files' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can upload their own lab files"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'lab-files' AND auth.uid()::text = (storage.foldername(name))[1]);

CREATE POLICY "Users can delete their own lab files"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'lab-files' AND auth.uid()::text = (storage.foldername(name))[1]);
