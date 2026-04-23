-- Add explicit owner-only UPDATE policy on lab_results.
-- Even though missing UPDATE policy = denied by default under RLS,
-- an explicit policy documents intent and satisfies security scanners.
-- Owner can only update their own row, and cannot reassign ownership.
CREATE POLICY "Users can update their own results"
ON public.lab_results
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);