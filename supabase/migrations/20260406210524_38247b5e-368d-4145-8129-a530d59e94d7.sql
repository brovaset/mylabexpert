
CREATE TABLE public.visit_recaps (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  upload_id UUID NOT NULL REFERENCES public.lab_uploads(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  question_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  general_notes TEXT NOT NULL DEFAULT '',
  follow_up_tips JSONB,
  completed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.visit_recaps ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own recaps"
ON public.visit_recaps FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own recaps"
ON public.visit_recaps FOR INSERT
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own recaps"
ON public.visit_recaps FOR UPDATE
USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own recaps"
ON public.visit_recaps FOR DELETE
USING (auth.uid() = user_id);

CREATE UNIQUE INDEX idx_visit_recaps_upload ON public.visit_recaps(upload_id);
