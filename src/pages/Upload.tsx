import { useState, useCallback, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Upload as UploadIcon, FileImage, X, Loader2, ArrowLeft, Save, Check, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import LabResultCard from "@/components/LabResultCard";
import DoctorQuestionsCard from "@/components/DoctorQuestionsCard";
import BottomNav from "@/components/BottomNav";
import type { Session } from "@supabase/supabase-js";

export interface LabResult {
  testName: string;
  value: string;
  unit: string;
  normalRange: string;
  status: "normal" | "borderline" | "abnormal";
  explanation: string;
  confidence?: "high" | "medium" | "low";
}

const UploadPage = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [doctorQuestions, setDoctorQuestions] = useState<string[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [savedUploadId, setSavedUploadId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, session) => setSession(session));
    return () => subscription.unsubscribe();
  }, []);

  const handleFile = useCallback((f: File) => {
    const imageTypes = [
      "image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp",
      "image/tiff", "image/svg+xml", "image/heic", "image/heif", "image/avif",
    ];
    const docTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "text/plain", "text/csv",
    ];
    const allValid = [...imageTypes, ...docTypes];
    if (!allValid.includes(f.type) && !f.name.match(/\.(heic|heif|jfif|tif|tiff|bmp|avif|doc|docx|xls|xlsx|csv|txt)$/i)) {
      toast({ title: "Unsupported file", description: "Please upload an image, PDF, Word, Excel, or text file.", variant: "destructive" });
      return;
    }
    if (f.size > 20 * 1024 * 1024) {
      toast({ title: "File too large", description: "Please upload a file smaller than 20MB.", variant: "destructive" });
      return;
    }
    setFile(f);
    setResults(null);
    setIsSaved(false);
    setDoctorQuestions([]);
  }, [toast]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]);
    },
    [handleFile]
  );

  const handleAnalyze = async () => {
    if (!file) return;
    setIsAnalyzing(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      // Fetch demographic + biometric data if user is logged in
      if (session) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("date_of_birth, sex, ethnicity, height_cm, weight_kg, daily_water_liters, blood_pressure_systolic, blood_pressure_diastolic, smoking_status, diabetic_status, chronic_medications, allergies")
          .eq("user_id", session.user.id)
          .maybeSingle();

        if (profile) {
          if (profile.date_of_birth) {
            const age = Math.floor(
              (Date.now() - new Date(profile.date_of_birth).getTime()) / (365.25 * 24 * 60 * 60 * 1000)
            );
            formData.append("age", String(age));
          }
          if (profile.sex) formData.append("sex", profile.sex);
          if (profile.ethnicity) formData.append("ethnicity", profile.ethnicity);
          if (profile.height_cm) formData.append("height_cm", String(profile.height_cm));
          if (profile.weight_kg) formData.append("weight_kg", String(profile.weight_kg));
          if (profile.daily_water_liters) formData.append("daily_water_liters", String(profile.daily_water_liters));
          if ((profile as any).blood_pressure_systolic) formData.append("blood_pressure", `${(profile as any).blood_pressure_systolic}/${(profile as any).blood_pressure_diastolic}`);
          if ((profile as any).smoking_status) formData.append("smoking_status", (profile as any).smoking_status);
          if ((profile as any).diabetic_status) formData.append("diabetic_status", (profile as any).diabetic_status);
          if ((profile as any).chronic_medications) formData.append("chronic_medications", (profile as any).chronic_medications);
          if ((profile as any).allergies) formData.append("allergies", (profile as any).allergies);
        }
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/analyze-lab`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
          },
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to analyze lab results");
      }

      if (!data.results || data.results.length === 0) {
        toast({
          title: "No results found",
          description: "We couldn't extract any lab values. Please try a clearer image or PDF.",
          variant: "destructive",
        });
        setIsAnalyzing(false);
        return;
      }

      const mapped: LabResult[] = data.results.map((r: any) => ({
        testName: r.test_name,
        value: r.value,
        unit: r.unit,
        normalRange: r.normal_range,
        status: r.status,
        explanation: r.explanation,
        confidence: r.confidence || "high",
      }));

      setResults(mapped);
      setDoctorQuestions(data.doctor_questions || []);

      // Auto-save for logged-in users
      if (session) {
        try {
          const { data: upload, error: uploadError } = await supabase
            .from("lab_uploads")
            .insert({
              user_id: session.user.id,
              file_name: file.name,
              doctor_questions: data.doctor_questions || [],
            } as any)
            .select()
            .single();

          if (!uploadError && upload) {
            const resultRows = mapped.map((r) => ({
              upload_id: upload.id,
              user_id: session.user.id,
              test_name: r.testName,
              value: r.value,
              unit: r.unit,
              normal_range: r.normalRange,
              status: r.status,
              explanation: r.explanation,
            }));

            await supabase.from("lab_results").insert(resultRows);
            setSavedUploadId(upload.id);
            setIsSaved(true);
          }
        } catch {
          // Silent fail for auto-save; user can still manually save
        }
      }
    } catch (error: any) {
      toast({
        title: "Analysis failed",
        description: error.message || "Something went wrong. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleSave = async () => {
    if (!results || !file) return;

    if (!session) {
      toast({
        title: "Sign in to save",
        description: "Create an account to save and track your results over time.",
      });
      navigate("/auth");
      return;
    }

    setIsSaving(true);
    try {
      const { data: upload, error: uploadError } = await supabase
        .from("lab_uploads")
        .insert({
          user_id: session.user.id,
          file_name: file.name,
          doctor_questions: doctorQuestions,
        } as any)
        .select()
        .single();

      if (uploadError) throw uploadError;

      const resultRows = results.map((r) => ({
        upload_id: upload.id,
        user_id: session.user.id,
        test_name: r.testName,
        value: r.value,
        unit: r.unit,
        normal_range: r.normalRange,
        status: r.status,
        explanation: r.explanation,
      }));

      const { error: resultsError } = await supabase.from("lab_results").insert(resultRows);
      if (resultsError) throw resultsError;

      setSavedUploadId(upload.id);
      setIsSaved(true);
      toast({ title: "Saved!", description: "Your results have been saved to your history." });
    } catch (error: any) {
      toast({ title: "Error saving", description: error.message, variant: "destructive" });
    } finally {
      setIsSaving(false);
    }
  };

  const resetUpload = () => {
    setFile(null);
    setResults(null);
    setIsSaved(false);
    setSavedUploadId(null);
  };

  return (
    <div className="min-h-screen flex flex-col pb-20">
      <header className="px-5 sm:px-8 py-5 flex items-center justify-between max-w-6xl mx-auto w-full">
        <button onClick={() => navigate("/")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-xl font-bold text-primary font-heading">MyLEx</span>
        </button>
      </header>

      <main className="flex-1 px-5 sm:px-8 py-8 max-w-3xl mx-auto w-full">
        <motion.h1
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-3xl md:text-4xl font-bold font-heading mb-3"
        >
          Upload Your Lab Results
        </motion.h1>
        <p className="text-base sm:text-lg text-muted-foreground mb-8 leading-relaxed">
          Upload a photo or PDF of your lab report and we'll explain it for you.
        </p>

        {/* Analyzing skeleton */}
        {isAnalyzing && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="space-y-6"
          >
            <div className="flex flex-col items-center text-center mb-8">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                <Loader2 className="w-8 h-8 text-primary animate-spin" />
              </div>
              <h2 className="text-xl font-bold font-heading mb-1">Analyzing your lab report</h2>
              <p className="text-base text-muted-foreground">
                Our AI is reading and interpreting your results…
              </p>
              <Progress value={undefined} className="w-48 mt-4 h-2 [&>div]:animate-pulse" />
            </div>

            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-card rounded-2xl border p-5 shadow-sm space-y-3">
                <div className="flex items-start justify-between">
                  <div className="space-y-2 flex-1">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </div>
                  <Skeleton className="h-6 w-24 rounded-full" />
                </div>
                <Skeleton className="h-8 w-20" />
                <div className="space-y-1.5">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
            ))}
          </motion.div>
        )}

        {!results && !isAnalyzing && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={`relative border-2 border-dashed rounded-2xl p-12 text-center transition-colors cursor-pointer ${
                isDragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
              }`}
              onClick={() => document.getElementById("file-input")?.click()}
            >
              <input
                id="file-input"
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tiff,.tif,.heic,.heif,.avif,.doc,.docx,.xls,.xlsx,.csv,.txt"
                className="hidden"
                onChange={(e) => { if (e.target.files?.[0]) handleFile(e.target.files[0]); }}
              />
              {file ? (
                <div className="flex items-center justify-center gap-3">
                  <FileImage className="w-8 h-8 text-primary" />
                  <div className="text-left">
                    <p className="font-semibold text-foreground">{file.name}</p>
                    <p className="text-sm text-muted-foreground">{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); resetUpload(); }} className="ml-4 p-1 rounded-full hover:bg-muted">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <>
                  <UploadIcon className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
                  <p className="font-semibold text-lg text-foreground mb-1">Drag & drop your file here</p>
                  <p className="text-base text-muted-foreground">or click to browse · Images, PDF, Word, Excel, CSV</p>
                </>
              )}
            </div>

            {file && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-6 flex justify-center">
                <Button size="lg" className="rounded-full px-10 py-6 text-base" onClick={handleAnalyze}>
                  Analyze My Results
                </Button>
              </motion.div>
            )}
          </motion.div>
        )}

        <AnimatePresence>
          {results && (
            <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <div className="flex items-center justify-between mb-6 gap-3 flex-wrap sticky top-0 z-10 bg-background/95 backdrop-blur-sm py-3 -mx-6 px-6">
                <h2 className="text-2xl font-bold font-heading">Your Results</h2>
                <div className="flex items-center gap-2">
                  {isSaved ? (
                    <span className="flex items-center gap-1 text-sm text-success font-medium px-3 py-1.5 rounded-full bg-success/10">
                      <Check className="w-4 h-4" /> Auto-saved
                    </span>
                  ) : (
                    <Button
                      variant="default"
                      size="sm"
                      className="rounded-full"
                      onClick={handleSave}
                      disabled={isSaving}
                    >
                      {isSaving ? (
                        <><Loader2 className="w-4 h-4 animate-spin" />Saving...</>
                      ) : (
                        <><Save className="w-4 h-4" />Sign in to Save</>
                      )}
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={resetUpload}>
                    Upload Another
                  </Button>
                </div>
              </div>

              {results.map((result, i) => (
                <motion.div key={result.testName} initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}>
                  <LabResultCard result={result} />
                </motion.div>
              ))}

              {doctorQuestions.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: results.length * 0.1 }}>
                  <DoctorQuestionsCard questions={doctorQuestions} />
                </motion.div>
               )}

              {isSaved && savedUploadId && (
                <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="mt-4">
                  <Button
                    variant="secondary"
                    className="w-full rounded-full gap-2"
                    onClick={() => navigate(`/visit-recap/${savedUploadId}`)}
                  >
                    <Stethoscope className="w-4 h-4" />
                    Record Visit Recap & Get Follow-Up Tips
                  </Button>
                </motion.div>
              )}

              <div className="mt-8 p-5 rounded-2xl bg-secondary/50 border">
                <p className="text-sm text-muted-foreground leading-relaxed">
                  ⚕️ <strong>Disclaimer:</strong> These explanations are AI-generated for educational purposes only. Always consult a qualified healthcare provider for medical advice.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      {session && <BottomNav />}
    </div>
  );
};

export default UploadPage;
