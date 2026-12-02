import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Upload, Brain, FileText, ArrowRight, TrendingUp, Stethoscope, UserCircle, X, Menu } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

const steps = [
  {
    icon: Upload,
    title: "Upload",
    description: "Take a photo or upload a PDF of your lab results",
  },
  {
    icon: Brain,
    title: "AI Analyzes",
    description: "Our AI reads and interprets every value for you",
  },
  {
    icon: FileText,
    title: "Understand",
    description: "Get clear, plain-language explanations with normal vs. abnormal flags",
  },
  {
    icon: Stethoscope,
    title: "Ask Your Doctor",
    description: "Get suggested questions to bring to your next appointment",
  },
  {
    icon: TrendingUp,
    title: "Track Trends",
    description: "Compare results over time and see how your values change",
  },
];

const Index = () => {
  const navigate = useNavigate();

  const [session, setSession] = useState<any>(null);
  const [showProfileBanner, setShowProfileBanner] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) { setShowProfileBanner(false); return; }
    supabase
      .from("profiles")
      .select("date_of_birth, sex, ethnicity, height_cm, weight_kg, daily_water_liters, blood_pressure_systolic, blood_pressure_diastolic, smoking_status, diabetic_status, chronic_medications, allergies")
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data && (!data.date_of_birth || !data.sex || !data.ethnicity || !data.height_cm || !data.weight_kg || !data.daily_water_liters || !data.blood_pressure_systolic || !data.blood_pressure_diastolic || !data.smoking_status || !data.diabetic_status || !data.chronic_medications || !data.allergies)) {
          setShowProfileBanner(true);
        } else {
          setShowProfileBanner(false);
        }
      });
  }, [session]);

  return (
    <div className="min-h-screen flex flex-col bg-[image:var(--gradient-hero)] pb-[env(safe-area-inset-bottom)]">
      <header className="px-5 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))] pb-5 flex items-center justify-between max-w-6xl mx-auto w-full gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-primary font-heading tracking-tight shrink-0">
            MyLEx
          </h1>
          <span className="hidden sm:inline text-sm font-medium text-muted-foreground truncate">
            My Lab Expert
          </span>
        </div>
        <div className="flex items-center gap-1 sm:gap-2">
          {session ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Open menu">
                  <Menu className="w-6 h-6" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[180px]">
                <DropdownMenuItem onClick={() => navigate("/history")} className="py-3 text-base">
                  My History
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/timeline")} className="py-3 text-base">
                  Journey
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/profile")} className="py-3 text-base">
                  My Profile
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <Button variant="ghost" size="default" className="text-base" onClick={() => navigate("/auth")}>
              Sign In
            </Button>
          )}
        </div>
      </header>

      <AnimatePresence>
        {showProfileBanner && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="max-w-6xl mx-auto w-full px-5 sm:px-8">
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 rounded-2xl border border-primary/20 bg-primary/5 px-5 py-4">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <UserCircle className="w-6 h-6 text-primary shrink-0" />
                  <p className="text-base text-foreground leading-relaxed">
                    <strong>Complete your profile</strong> — your age, blood pressure, smoking status, medications &amp; more help the AI flag what's truly abnormal <em>for you</em>.
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0 self-end sm:self-auto">
                  <Button size="default" variant="outline" className="rounded-full text-sm" onClick={() => navigate("/profile")}>
                    Go to Profile
                  </Button>
                  <button onClick={() => setShowProfileBanner(false)} className="p-2 rounded-full hover:bg-muted" aria-label="Dismiss">
                    <X className="w-4 h-4 text-muted-foreground" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex-1 flex flex-col items-center justify-center px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55 }}
          className="text-center max-w-2xl mx-auto mb-16 mt-6 sm:mt-10"
        >
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary mb-4">
            My Lab Expert
          </p>
          <h2 className="text-3xl sm:text-4xl md:text-5xl font-extrabold font-heading text-foreground mb-5 leading-tight">
            Understand your lab results,{" "}
            <span className="text-primary">simply.</span>
          </h2>
          <p className="text-lg sm:text-xl text-muted-foreground mb-10 max-w-lg mx-auto leading-relaxed">
            Upload your lab report, get plain-language explanations, questions to ask your doctor, and trends over time — no medical degree required.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <Button
              size="lg"
              className="rounded-full px-10 py-7 text-lg font-semibold gap-3 shadow-md"
              onClick={() => navigate("/upload")}
            >
              Upload Your Lab Results
              <ArrowRight className="w-6 h-6" />
            </Button>
            {!session && (
              <Button
                size="lg"
                variant="outline"
                className="rounded-full px-8 py-7 text-base"
                onClick={() => navigate("/auth")}
              >
                Create free account
              </Button>
            )}
          </div>
        </motion.div>

        <motion.section
          initial={{ opacity: 0, y: 32 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.15 }}
          className="w-full max-w-5xl mx-auto mb-20"
        >
          <h2 className="text-center text-sm sm:text-base font-semibold uppercase tracking-widest text-muted-foreground mb-10">
            How it works
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4 sm:gap-5">
            {steps.map((step, i) => (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.2 + i * 0.08 }}
                className="flex flex-col items-center text-center rounded-2xl p-5 sm:p-6 border border-border/60 bg-background/50"
              >
                <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mb-4">
                  <step.icon className="w-6 h-6 text-primary" />
                </div>
                <h3 className="font-bold text-base mb-1.5 font-heading">
                  {step.title}
                </h3>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {step.description}
                </p>
              </motion.div>
            ))}
          </div>
        </motion.section>
      </main>

      <footer className="px-5 sm:px-8 py-10 text-center border-t bg-destructive/5">
        <div className="max-w-2xl mx-auto flex items-start gap-4 text-left">
          <span className="text-3xl leading-none mt-0.5" aria-hidden>⚕️</span>
          <p className="text-base text-foreground leading-relaxed">
            <strong className="text-destructive">Medical Disclaimer:</strong> MyLEx provides
            AI-generated explanations for educational purposes only. It is not a
            substitute for professional medical advice, diagnosis, or treatment.
            Always consult your doctor or qualified healthcare provider.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
