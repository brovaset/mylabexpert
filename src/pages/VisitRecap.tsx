import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowLeft, Mic, MicOff, Loader2, Save, Sparkles, Check,
  ClipboardList, AlertTriangle, Heart, ListChecks, ChevronDown, ChevronUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import BottomNav from "@/components/BottomNav";

interface QuestionNote {
  question: string;
  answer: string;
}

interface CarePlan {
  summary: string;
  action_items: { title: string; detail: string; timeframe: string }[];
  lifestyle_tips: { tip: string; context: string }[];
  red_flags: { symptom: string; action: string }[];
}

const VisitRecap = () => {
  const { uploadId } = useParams<{ uploadId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [uploadName, setUploadName] = useState("");
  const [doctorQuestions, setDoctorQuestions] = useState<string[]>([]);
  const [questionNotes, setQuestionNotes] = useState<QuestionNote[]>([]);
  const [generalNotes, setGeneralNotes] = useState("");
  const [carePlan, setCarePlan] = useState<CarePlan | null>(null);
  const [labResults, setLabResults] = useState<any[]>([]);
  const [recapId, setRecapId] = useState<string | null>(null);

  // Voice-to-text
  const [isRecording, setIsRecording] = useState(false);
  const [activeField, setActiveField] = useState<number | "general" | null>(null);
  const recognitionRef = useRef<any>(null);

  // Collapsible sections
  const [showActions, setShowActions] = useState(true);
  const [showLifestyle, setShowLifestyle] = useState(true);
  const [showRedFlags, setShowRedFlags] = useState(true);

  useEffect(() => {
    loadData();
  }, [uploadId]);

  const loadData = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { navigate("/auth"); return; }

    // Fetch upload + questions + lab results in parallel
    const [uploadRes, resultsRes, recapRes] = await Promise.all([
      supabase.from("lab_uploads").select("*").eq("id", uploadId!).single(),
      supabase.from("lab_results").select("*").eq("upload_id", uploadId!),
      supabase.from("visit_recaps").select("*").eq("upload_id", uploadId!).maybeSingle(),
    ]);

    if (uploadRes.error || !uploadRes.data) {
      toast({ title: "Upload not found", variant: "destructive" });
      navigate("/history");
      return;
    }

    setUploadName(uploadRes.data.file_name);
    const questions: string[] = (uploadRes.data.doctor_questions as string[]) || [];
    setDoctorQuestions(questions);
    setLabResults(resultsRes.data || []);

    // Load existing recap or init fresh
    if (recapRes.data) {
      setRecapId(recapRes.data.id);
      const savedNotes: QuestionNote[] = (recapRes.data.question_notes as any) || [];
      // Merge with questions (in case new questions were added)
      const merged = questions.map((q) => {
        const existing = savedNotes.find((n) => n.question === q);
        return { question: q, answer: existing?.answer || "" };
      });
      setQuestionNotes(merged);
      setGeneralNotes(recapRes.data.general_notes || "");
      if (recapRes.data.follow_up_tips) {
        setCarePlan(recapRes.data.follow_up_tips as unknown as CarePlan);
      }
      setSaved(true);
    } else {
      setQuestionNotes(questions.map((q) => ({ question: q, answer: "" })));
    }

    setLoading(false);
  };

  const updateQuestionNote = (index: number, answer: string) => {
    setQuestionNotes((prev) =>
      prev.map((qn, i) => (i === index ? { ...qn, answer } : qn))
    );
    setSaved(false);
  };

  const handleSave = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;

    setSaving(true);
    try {
      if (recapId) {
        const { error } = await supabase
          .from("visit_recaps")
          .update({
            question_notes: questionNotes as any,
            general_notes: generalNotes,
            follow_up_tips: carePlan as any,
            completed_at: new Date().toISOString(),
          })
          .eq("id", recapId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("visit_recaps")
          .insert({
            upload_id: uploadId!,
            user_id: session.user.id,
            question_notes: questionNotes as any,
            general_notes: generalNotes,
            follow_up_tips: carePlan as any,
            completed_at: new Date().toISOString(),
          })
          .select()
          .single();
        if (error) throw error;
        setRecapId(data.id);
      }
      setSaved(true);
      toast({ title: "Visit recap saved!" });
    } catch (err: any) {
      toast({ title: "Error saving", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateTips = async () => {
    setGenerating(true);
    try {
      // Fetch biometrics for personalized tips
      const { data: { session } } = await supabase.auth.getSession();
      let biometrics: Record<string, any> = {};
      if (session) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("date_of_birth, sex, ethnicity, height_cm, weight_kg, daily_water_liters, blood_pressure_systolic, blood_pressure_diastolic, smoking_status, diabetic_status, chronic_medications, allergies")
          .eq("user_id", session.user.id)
          .maybeSingle();
        if (profile) {
          if (profile.date_of_birth) {
            biometrics.age = Math.floor(
              (Date.now() - new Date(profile.date_of_birth).getTime()) / (365.25 * 24 * 60 * 60 * 1000)
            );
          }
          if (profile.sex) biometrics.sex = profile.sex;
          if (profile.height_cm) biometrics.height_cm = profile.height_cm;
          if (profile.weight_kg) biometrics.weight_kg = profile.weight_kg;
          if (profile.daily_water_liters) biometrics.daily_water_liters = profile.daily_water_liters;
          if ((profile as any).blood_pressure_systolic) biometrics.blood_pressure = `${(profile as any).blood_pressure_systolic}/${(profile as any).blood_pressure_diastolic}`;
          if ((profile as any).smoking_status) biometrics.smoking_status = (profile as any).smoking_status;
          if ((profile as any).diabetic_status) biometrics.diabetic_status = (profile as any).diabetic_status;
          if ((profile as any).chronic_medications) biometrics.chronic_medications = (profile as any).chronic_medications;
          if ((profile as any).allergies) biometrics.allergies = (profile as any).allergies;
        }
      }

      const response = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/visit-followup`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            lab_results: labResults,
            doctor_questions: doctorQuestions,
            question_notes: questionNotes,
            general_notes: generalNotes,
            biometrics,
          }),
        }
      );

      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to generate tips");

      setCarePlan(data.care_plan);
      setSaved(false);
      toast({ title: "Care plan generated!", description: "Review your personalized follow-up tips below." });
    } catch (err: any) {
      toast({ title: "Generation failed", description: err.message, variant: "destructive" });
    } finally {
      setGenerating(false);
    }
  };

  // Speech-to-text
  const startRecording = (field: number | "general") => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast({ title: "Not supported", description: "Speech recognition is not available in your browser.", variant: "destructive" });
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    let finalTranscript = "";

    recognition.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript + " ";
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      const currentText = finalTranscript + interim;
      if (field === "general") {
        setGeneralNotes((prev) => {
          const base = prev && !prev.endsWith(" ") ? prev + " " : prev;
          return base + currentText;
        });
      } else {
        updateQuestionNote(field, questionNotes[field].answer + currentText);
      }
    };

    recognition.onerror = () => {
      setIsRecording(false);
      setActiveField(null);
    };

    recognition.onend = () => {
      setIsRecording(false);
      setActiveField(null);
    };

    recognitionRef.current = recognition;
    setActiveField(field);
    setIsRecording(true);
    recognition.start();
  };

  const stopRecording = () => {
    recognitionRef.current?.stop();
    setIsRecording(false);
    setActiveField(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-background pb-20">
      <header className="px-5 sm:px-8 py-5 flex items-center justify-between max-w-3xl mx-auto w-full">
        <button onClick={() => navigate("/history")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-xl font-bold text-primary font-heading">MyLEx</span>
        </button>
      </header>

      <main className="flex-1 px-5 sm:px-8 py-4 max-w-3xl mx-auto w-full">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
          <h1 className="text-3xl md:text-4xl font-bold font-heading mb-2">Visit Recap</h1>
          <p className="text-base text-muted-foreground mb-8 leading-relaxed">
            {uploadName} · Record what your doctor said and get personalized follow-up tips.
          </p>

          {/* Doctor Questions + Notes */}
          {questionNotes.length > 0 && (
            <section className="mb-8">
              <div className="flex items-center gap-2 mb-4">
                <ClipboardList className="w-5 h-5 text-primary" />
                <h2 className="text-xl font-bold font-heading">What did your doctor say?</h2>
              </div>
              <div className="space-y-4">
                {questionNotes.map((qn, i) => (
                  <div key={i} className="bg-card rounded-2xl border p-5">
                    <p className="text-base font-medium text-foreground mb-3">{qn.question}</p>
                    <div className="flex gap-2">
                      <Textarea
                        placeholder="What did the doctor say about this?"
                        value={qn.answer}
                        onChange={(e) => updateQuestionNote(i, e.target.value)}
                        className="min-h-[80px] text-sm"
                      />
                      <Button
                        variant={isRecording && activeField === i ? "destructive" : "outline"}
                        size="icon"
                        className="shrink-0 self-end"
                        onClick={() => isRecording && activeField === i ? stopRecording() : startRecording(i)}
                      >
                        {isRecording && activeField === i ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* General Notes */}
          <section className="mb-8">
            <div className="flex items-center gap-2 mb-4">
              <ListChecks className="w-5 h-5 text-primary" />
              <h2 className="text-xl font-bold font-heading">General Notes</h2>
            </div>
            <div className="bg-card rounded-2xl border p-5">
              <p className="text-sm text-muted-foreground mb-3 leading-relaxed">
                New medications, referrals, follow-up appointments, or anything else you want to remember.
              </p>
              <div className="flex gap-2">
                <Textarea
                  placeholder="e.g. Doctor prescribed Vitamin D 2000 IU daily, referred to endocrinologist, follow-up in 3 months..."
                  value={generalNotes}
                  onChange={(e) => { setGeneralNotes(e.target.value); setSaved(false); }}
                  className="min-h-[120px] text-sm"
                />
                <Button
                  variant={isRecording && activeField === "general" ? "destructive" : "outline"}
                  size="icon"
                  className="shrink-0 self-end"
                  onClick={() => isRecording && activeField === "general" ? stopRecording() : startRecording("general")}
                >
                  {isRecording && activeField === "general" ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                </Button>
              </div>
            </div>
          </section>

          {/* Action buttons */}
          <div className="flex flex-col sm:flex-row gap-3 mb-8">
            <Button onClick={handleSave} disabled={saving} className="rounded-full gap-2 flex-1 py-6 text-base">
              {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : saved ? <Check className="w-5 h-5" /> : <Save className="w-5 h-5" />}
              {saving ? "Saving..." : saved ? "Saved" : "Save Recap"}
            </Button>
            <Button
              onClick={handleGenerateTips}
              disabled={generating}
              variant="secondary"
              className="rounded-full gap-2 flex-1 py-6 text-base"
            >
              {generating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {generating ? "Generating..." : carePlan ? "Regenerate Tips" : "Get Follow-Up Tips"}
            </Button>
          </div>

          {/* Care Plan */}
          <AnimatePresence>
            {carePlan && (
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                <div className="bg-primary/5 border border-primary/20 rounded-2xl p-5">
                  <h2 className="text-lg font-bold font-heading mb-2 flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-primary" />
                    Your Care Plan
                  </h2>
                  <p className="text-sm text-foreground">{carePlan.summary}</p>
                </div>

                {/* Action Items */}
                {carePlan.action_items.length > 0 && (
                  <div className="bg-card rounded-xl border overflow-hidden">
                    <button
                      onClick={() => setShowActions((p) => !p)}
                      className="w-full flex items-center justify-between p-4 hover:bg-muted/50 transition-colors"
                    >
                      <h3 className="font-bold font-heading flex items-center gap-2">
                        <ListChecks className="w-4 h-4 text-primary" /> Action Items
                      </h3>
                      {showActions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showActions && (
                      <div className="px-4 pb-4 space-y-3">
                        {carePlan.action_items.map((item, i) => (
                          <div key={i} className="flex gap-3 p-3 bg-muted/30 rounded-lg">
                            <div className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                              {i + 1}
                            </div>
                            <div>
                              <p className="font-semibold text-sm">{item.title}</p>
                              <p className="text-xs text-muted-foreground mt-0.5">{item.detail}</p>
                              <p className="text-xs text-primary font-medium mt-1">⏰ {item.timeframe}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Lifestyle Tips */}
                {carePlan.lifestyle_tips.length > 0 && (
                  <div className="bg-card rounded-xl border overflow-hidden">
                    <button
                      onClick={() => setShowLifestyle((p) => !p)}
                      className="w-full flex items-center justify-between p-4 hover:bg-muted/50 transition-colors"
                    >
                      <h3 className="font-bold font-heading flex items-center gap-2">
                        <Heart className="w-4 h-4 text-pink-500" /> Lifestyle Tips
                      </h3>
                      {showLifestyle ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showLifestyle && (
                      <div className="px-4 pb-4 space-y-3">
                        {carePlan.lifestyle_tips.map((tip, i) => (
                          <div key={i} className="p-3 bg-muted/30 rounded-lg">
                            <p className="text-sm font-medium">{tip.tip}</p>
                            <p className="text-xs text-muted-foreground mt-1">{tip.context}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Red Flags */}
                {carePlan.red_flags.length > 0 && (
                  <div className="bg-destructive/5 border border-destructive/20 rounded-xl overflow-hidden">
                    <button
                      onClick={() => setShowRedFlags((p) => !p)}
                      className="w-full flex items-center justify-between p-4 hover:bg-destructive/10 transition-colors"
                    >
                      <h3 className="font-bold font-heading flex items-center gap-2 text-destructive">
                        <AlertTriangle className="w-4 h-4" /> Red Flags — When to Call Your Doctor
                      </h3>
                      {showRedFlags ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                    {showRedFlags && (
                      <div className="px-4 pb-4 space-y-3">
                        {carePlan.red_flags.map((flag, i) => (
                          <div key={i} className="p-3 bg-destructive/5 rounded-lg border border-destructive/10">
                            <p className="text-sm font-medium text-destructive">⚠️ {flag.symptom}</p>
                            <p className="text-xs text-foreground mt-1">→ {flag.action}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="p-5 rounded-2xl bg-secondary/50 border">
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    ⚕️ <strong>Disclaimer:</strong> These follow-up tips are AI-generated for educational purposes only. They are meant to support — not replace — your doctor's advice. Always follow your healthcare provider's instructions.
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </main>
      <BottomNav />
    </div>
  );
};

export default VisitRecap;
