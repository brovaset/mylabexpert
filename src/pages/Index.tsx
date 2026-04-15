import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Upload, Brain, FileText, ArrowRight, TrendingUp, Stethoscope, UserCircle, X, Menu, Clock, Map, User, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import BottomNav from "@/components/BottomNav";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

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
    <div className="min-h-screen flex flex-col pb-20">
      {/* Header */}
      <header className="px-5 sm:px-8 py-5 flex items-center justify-between max-w-6xl mx-auto w-full gap-2">
        <h2 className="text-2xl font-bold text-primary font-heading shrink-0">MyLEx <span className="text-base font-normal text-muted-foreground">My Lab Expert</span></h2>
        {!session ? (
          <Button variant="ghost" size="default" className="text-base" onClick={() => navigate("/auth")}>
            Sign In
          </Button>
        ) : (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="shrink-0">
                <Menu className="w-6 h-6" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onClick={() => navigate("/upload")} className="text-base py-3 gap-3">
                <Upload className="w-5 h-5" /> Upload
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/history")} className="text-base py-3 gap-3">
                <Clock className="w-5 h-5" /> My History
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/timeline")} className="text-base py-3 gap-3">
                <Map className="w-5 h-5" /> Journey
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => navigate("/profile")} className="text-base py-3 gap-3">
                <User className="w-5 h-5" /> My Profile
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => supabase.auth.signOut()} className="text-base py-3 gap-3 text-destructive">
                <LogOut className="w-5 h-5" /> Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {/* Profile completion banner */}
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
                  <button onClick={() => setShowProfileBanner(false)} className="p-2 rounded-full hover:bg-muted">
                    <X className="w-4 h-4 text-muted-foreground" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hero */}
      <main className="flex-1 flex flex-col items-center justify-center px-5 sm:px-8">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="text-center max-w-2xl mx-auto mb-16 mt-8"
        >
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold font-heading text-foreground mb-5 leading-tight">
            Understand your lab results,{" "}
            <span className="text-primary">simply.</span>
          </h1>
          <p className="text-lg sm:text-xl text-muted-foreground mb-10 max-w-lg mx-auto leading-relaxed">
            Upload your lab report, get plain-language explanations, get
            questions to ask your doctor, and track trends over time — no
            medical degree required.
          </p>
          <Button
            size="lg"
            className="rounded-full px-10 py-7 text-lg font-semibold gap-3 shadow-md"
            onClick={() => navigate("/upload")}
          >
            Upload Your Lab Results
            <ArrowRight className="w-6 h-6" />
          </Button>
        </motion.div>

        {/* How it works */}
        <motion.section
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="w-full max-w-5xl mx-auto mb-20"
        >
          <h2 className="text-center text-sm sm:text-base font-semibold uppercase tracking-widest text-muted-foreground mb-10">
            How it works
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4 sm:gap-5">
            {steps.map((step, i) => (
              <motion.div
                key={step.title}
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.3 + i * 0.15 }}
                className="flex flex-col items-center text-center bg-card rounded-2xl p-5 sm:p-6 shadow-sm border"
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

      {/* Disclaimer */}
      <footer className="px-5 sm:px-8 py-10 text-center border-t bg-destructive/5">
        <div className="max-w-2xl mx-auto flex items-start gap-4 text-left">
          <span className="text-3xl leading-none mt-0.5">⚕️</span>
          <p className="text-base text-foreground leading-relaxed">
            <strong className="text-destructive">Medical Disclaimer:</strong> MyLEx provides
            AI-generated explanations for educational purposes only. It is not a
            substitute for professional medical advice, diagnosis, or treatment.
            Always consult your doctor or qualified healthcare provider.
          </p>
        </div>
      </footer>

      {session && <BottomNav />}
    </div>
  );
};

export default Index;
