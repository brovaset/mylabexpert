import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Calendar, ChevronRight, LogOut, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import LabResultCard from "@/components/LabResultCard";
import type { LabResult } from "@/pages/Upload";

interface UploadWithResults {
  id: string;
  file_name: string;
  created_at: string;
  results: LabResult[];
}

interface TrendItem {
  testName: string;
  values: { value: number; date: string }[];
  trend: "up" | "down" | "stable";
}

const History = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [uploads, setUploads] = useState<UploadWithResults[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUpload, setSelectedUpload] = useState<string | null>(null);
  const [trends, setTrends] = useState<TrendItem[]>([]);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        navigate("/auth");
        return;
      }
      fetchHistory();
    };
    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") navigate("/auth");
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  const fetchHistory = async () => {
    setLoading(true);
    const { data: uploadsData, error: uploadsError } = await supabase
      .from("lab_uploads")
      .select("*")
      .order("created_at", { ascending: false });

    if (uploadsError) {
      toast({ title: "Error", description: uploadsError.message, variant: "destructive" });
      setLoading(false);
      return;
    }

    const { data: resultsData, error: resultsError } = await supabase
      .from("lab_results")
      .select("*")
      .order("created_at", { ascending: true });

    if (resultsError) {
      toast({ title: "Error", description: resultsError.message, variant: "destructive" });
      setLoading(false);
      return;
    }

    const mapped: UploadWithResults[] = (uploadsData || []).map((u) => ({
      id: u.id,
      file_name: u.file_name,
      created_at: u.created_at,
      results: (resultsData || [])
        .filter((r) => r.upload_id === u.id)
        .map((r) => ({
          testName: r.test_name,
          value: r.value,
          unit: r.unit,
          normalRange: r.normal_range,
          status: r.status as LabResult["status"],
          explanation: r.explanation,
        })),
    }));

    setUploads(mapped);
    computeTrends(resultsData || []);
    setLoading(false);
  };

  const computeTrends = (results: any[]) => {
    const grouped: Record<string, { value: number; date: string }[]> = {};
    results.forEach((r) => {
      const num = parseFloat(r.value.replace(/,/g, ""));
      if (isNaN(num)) return;
      if (!grouped[r.test_name]) grouped[r.test_name] = [];
      grouped[r.test_name].push({ value: num, date: r.created_at });
    });

    const trendItems: TrendItem[] = Object.entries(grouped)
      .filter(([, vals]) => vals.length >= 2)
      .map(([testName, values]) => {
        const sorted = values.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        const last = sorted[sorted.length - 1].value;
        const prev = sorted[sorted.length - 2].value;
        const diff = last - prev;
        const trend: TrendItem["trend"] = Math.abs(diff) < 0.01 * prev ? "stable" : diff > 0 ? "up" : "down";
        return { testName, values: sorted, trend };
      });

    setTrends(trendItems);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const selectedData = uploads.find((u) => u.id === selectedUpload);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="px-6 py-4 flex items-center justify-between max-w-6xl mx-auto w-full">
        <button onClick={() => navigate("/")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          <span className="text-xl font-bold text-primary font-heading">MyLE</span>
        </button>
        <Button variant="ghost" size="sm" onClick={handleSignOut}>
          <LogOut className="w-4 h-4 mr-1" /> Sign Out
        </Button>
      </header>

      <main className="flex-1 px-6 py-8 max-w-3xl mx-auto w-full">
        <h1 className="text-2xl md:text-3xl font-bold font-heading mb-2">Your History</h1>
        <p className="text-muted-foreground mb-8">View past lab results and track changes over time.</p>

        {loading ? (
          <div className="text-center py-20 text-muted-foreground">Loading...</div>
        ) : uploads.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-muted-foreground mb-4">No saved lab results yet.</p>
            <Button onClick={() => navigate("/upload")} className="rounded-full">
              Upload Your First Lab Result
            </Button>
          </div>
        ) : (
          <>
            {/* Trends */}
            {trends.length > 0 && !selectedUpload && (
              <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-10">
                <h2 className="text-lg font-bold font-heading mb-4">Trends</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {trends.map((t) => (
                    <div key={t.testName} className="bg-card rounded-xl border p-4 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-sm">{t.testName}</p>
                        <p className="text-xs text-muted-foreground">
                          {t.values[t.values.length - 1].value} (latest)
                        </p>
                      </div>
                      {t.trend === "up" && <TrendingUp className="w-5 h-5 text-warning" />}
                      {t.trend === "down" && <TrendingDown className="w-5 h-5 text-primary" />}
                      {t.trend === "stable" && <Minus className="w-5 h-5 text-success" />}
                    </div>
                  ))}
                </div>
              </motion.section>
            )}

            {/* Upload list or detail */}
            <AnimatePresence mode="wait">
              {selectedUpload && selectedData ? (
                <motion.div key="detail" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
                  <button onClick={() => setSelectedUpload(null)} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4">
                    <ArrowLeft className="w-3 h-3" /> Back to list
                  </button>
                  <h2 className="text-lg font-bold font-heading mb-1">{selectedData.file_name}</h2>
                  <p className="text-sm text-muted-foreground mb-6">
                    {new Date(selectedData.created_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                  </p>
                  <div className="space-y-4">
                    {selectedData.results.map((r, i) => (
                      <motion.div key={r.testName} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                        <LabResultCard result={r} />
                      </motion.div>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <h2 className="text-lg font-bold font-heading mb-4">Past Uploads</h2>
                  <div className="space-y-3">
                    {uploads.map((u) => (
                      <button
                        key={u.id}
                        onClick={() => setSelectedUpload(u.id)}
                        className="w-full bg-card rounded-xl border p-4 flex items-center justify-between hover:border-primary/40 transition-colors text-left"
                      >
                        <div className="flex items-center gap-3">
                          <Calendar className="w-5 h-5 text-muted-foreground" />
                          <div>
                            <p className="font-semibold text-sm">{u.file_name}</p>
                            <p className="text-xs text-muted-foreground">
                              {new Date(u.created_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
                              {" · "}
                              {u.results.length} test{u.results.length !== 1 ? "s" : ""}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </main>
    </div>
  );
};

export default History;
