import { useEffect, useState, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowLeft, Calendar, ChevronRight, TrendingUp, TrendingDown, Minus, BarChart3, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import LabResultCard from "@/components/LabResultCard";
import TrendChart from "@/components/TrendChart";
import ChangesSummary, { computeChanges } from "@/components/ChangesSummary";
import DoctorQuestionsCard from "@/components/DoctorQuestionsCard";
import BottomNav from "@/components/BottomNav";
import type { LabResult } from "@/pages/Upload";

interface UploadWithResults {
  id: string;
  file_name: string;
  created_at: string;
  results: LabResult[];
  doctor_questions: string[];
}

interface TrendItem {
  testName: string;
  values: { value: number; date: string }[];
  trend: "up" | "down" | "stable";
}

type ViewMode = "overview" | "detail" | "tracking";

const History = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [uploads, setUploads] = useState<UploadWithResults[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUpload, setSelectedUpload] = useState<string | null>(null);
  const [trends, setTrends] = useState<TrendItem[]>([]);
  const [viewMode, setViewMode] = useState<ViewMode>("overview");
  const [rawResults, setRawResults] = useState<any[]>([]);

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

    setRawResults(resultsData || []);

    const mapped: UploadWithResults[] = (uploadsData || []).map((u: any) => ({
      id: u.id,
      file_name: u.file_name,
      created_at: u.created_at,
      doctor_questions: u.doctor_questions || [],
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
    // Group by test_name AND unit to avoid mixing different units on same chart
    const grouped: Record<string, { value: number; date: string; unit: string }[]> = {};
    results.forEach((r) => {
      const num = parseFloat(r.value.replace(/,/g, ""));
      if (isNaN(num)) return;
      const key = `${r.test_name}||${r.unit}`;
      if (!grouped[key]) grouped[key] = [];
      grouped[key].push({ value: num, date: r.created_at, unit: r.unit });
    });

    const trendItems: TrendItem[] = Object.entries(grouped)
      .filter(([, vals]) => vals.length >= 2)
      .map(([key, values]) => {
        const testName = key.split("||")[0];
        const sorted = values.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
        const last = sorted[sorted.length - 1].value;
        const prev = sorted[sorted.length - 2].value;
        const diff = last - prev;
        const trend: TrendItem["trend"] = Math.abs(diff) < 0.01 * prev ? "stable" : diff > 0 ? "up" : "down";
        return { testName, values: sorted, trend };
      });

    setTrends(trendItems);
  };

  const pendingDeleteRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const deleteUpload = useCallback((uploadId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();

    // Immediately hide from UI
    setUploads((prev) => prev.filter((u) => u.id !== uploadId));
    setRawResults((prev) => prev.filter((r) => r.upload_id !== uploadId));
    if (selectedUpload === uploadId) setSelectedUpload(null);

    // Schedule actual deletion after 5 seconds
    const timeoutId = setTimeout(async () => {
      pendingDeleteRef.current.delete(uploadId);
      await supabase.from("visit_recaps").delete().eq("upload_id", uploadId);
      await supabase.from("lab_results").delete().eq("upload_id", uploadId);
      await supabase.from("lab_uploads").delete().eq("id", uploadId);
    }, 5000);

    pendingDeleteRef.current.set(uploadId, timeoutId);

    toast({
      title: "Upload deleted",
      description: "This upload has been removed.",
      action: (
        <ToastAction
          altText="Undo delete"
          onClick={() => {
            const tid = pendingDeleteRef.current.get(uploadId);
            if (tid) {
              clearTimeout(tid);
              pendingDeleteRef.current.delete(uploadId);
            }
            fetchHistory();
            toast({ title: "Restored", description: "Upload has been restored." });
          }}
        >
          Undo
        </ToastAction>
      ),
      duration: 5000,
    });
  }, [selectedUpload, toast]);


  const selectedData = uploads.find((u) => u.id === selectedUpload);
  const changes = computeChanges(rawResults);

  // Build chart data from raw results
  const chartData = trends.map((t) => {
    const matchingResults = rawResults.filter((r) => r.test_name === t.testName);
    const normalRange = matchingResults[0]?.normal_range || "";
    const unit = matchingResults[0]?.unit || "";
    return {
      testName: t.testName,
      unit,
      normalRange,
      data: t.values.map((v) => ({
        date: v.date,
        value: v.value,
        label: new Date(v.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      })),
    };
  });

  return (
    <div className="min-h-screen flex flex-col pb-20">
      <header className="px-5 sm:px-8 py-5 flex items-center justify-between max-w-6xl mx-auto w-full">
        <button onClick={() => navigate("/")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span className="text-xl font-bold text-primary font-heading">MyLEx <span className="text-sm font-normal text-muted-foreground">My Lab Expert</span></span>
        </button>
      </header>

      <main className="flex-1 px-5 sm:px-8 py-8 max-w-3xl mx-auto w-full">
        <h1 className="text-3xl md:text-4xl font-bold font-heading mb-3">Your History</h1>
        <p className="text-base sm:text-lg text-muted-foreground mb-6 leading-relaxed">View past lab results and track changes over time.</p>

        {/* Tab navigation */}
        {!loading && uploads.length > 0 && !selectedUpload && (
          <div className="flex gap-2 mb-8">
            <Button
              variant={viewMode === "overview" ? "default" : "outline"}
              size="sm"
              className="rounded-full"
              onClick={() => setViewMode("overview")}
            >
              <Calendar className="w-4 h-4 mr-1" /> Uploads
            </Button>
            <Button
              variant={viewMode === "tracking" ? "default" : "outline"}
              size="sm"
              className="rounded-full"
              onClick={() => setViewMode("tracking")}
              disabled={trends.length === 0}
            >
              <BarChart3 className="w-4 h-4 mr-1" /> Track Changes
            </Button>
          </div>
        )}

        {loading ? (
          <div className="text-center py-20 text-muted-foreground">Loading...</div>
        ) : uploads.length === 0 ? (
          <div className="text-center py-20">
                <p className="text-base text-muted-foreground mb-4">No saved lab results yet.</p>
            <Button onClick={() => navigate("/upload")} className="rounded-full px-8 py-6 text-base">
              Upload Your First Lab Result
            </Button>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            {/* Detail view */}
            {selectedUpload && selectedData ? (
              <motion.div key="detail" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}>
                <button onClick={() => setSelectedUpload(null)} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4">
                  <ArrowLeft className="w-3 h-3" /> Back to list
                </button>
                <div className="flex items-start justify-between mb-1">
                  <h2 className="text-lg font-bold font-heading">{selectedData.file_name}</h2>
                  <button
                    onClick={() => deleteUpload(selectedData.id)}
                    className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    title="Delete upload"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-muted-foreground mb-6">
                  {new Date(selectedData.created_at).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}
                </p>
                <div className="space-y-4">
                  {selectedData.results.map((r, i) => (
                    <motion.div key={r.testName} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                      <LabResultCard result={r} />
                    </motion.div>
                  ))}
                  {selectedData.doctor_questions.length > 0 && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: selectedData.results.length * 0.05 }}>
                      <DoctorQuestionsCard questions={selectedData.doctor_questions} />
                    </motion.div>
                  )}
                </div>
              </motion.div>
            ) : viewMode === "tracking" ? (
              /* Tracking view */
              <motion.div key="tracking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {/* Changes summary */}
                {changes.length > 0 && (
                  <div className="mb-8">
                    <ChangesSummary changes={changes} />
                  </div>
                )}

                {/* Trend charts */}
                <h2 className="text-lg font-bold font-heading mb-4">Trends Over Time</h2>
                <div className="space-y-4">
                  {chartData.map((chart) => (
                    <motion.div
                      key={chart.testName}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                    >
                      <TrendChart
                        testName={chart.testName}
                        data={chart.data}
                        unit={chart.unit}
                        normalRange={chart.normalRange}
                      />
                    </motion.div>
                  ))}
                </div>

                {chartData.length === 0 && (
                  <p className="text-center text-muted-foreground py-10">
                    Upload at least two lab results to see trends.
                  </p>
                )}
              </motion.div>
            ) : (
              /* Overview / upload list */
              <motion.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                {/* Quick trends */}
                {trends.length > 0 && (
                  <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mb-8">
                    <div className="flex items-center justify-between mb-4">
                      <h2 className="text-xl font-bold font-heading">Quick Trends</h2>
                      <Button variant="ghost" size="sm" onClick={() => setViewMode("tracking")} className="text-xs">
                        View details <ChevronRight className="w-3 h-3 ml-1" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {trends.slice(0, 4).map((t) => (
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

                <h2 className="text-xl font-bold font-heading mb-4">Past Uploads</h2>
                <div className="space-y-3">
                  {uploads.map((u) => (
                    <div key={u.id} className="w-full bg-card rounded-2xl border p-5 flex items-center justify-between hover:border-primary/40 transition-colors text-left">
                      <button
                        onClick={() => setSelectedUpload(u.id)}
                        className="flex items-center gap-3 flex-1 min-w-0"
                      >
                        <Calendar className="w-5 h-5 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold text-sm truncate">{u.file_name}</p>
                          <p className="text-xs text-muted-foreground">
                            {new Date(u.created_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" })}
                            {" · "}
                            {u.results.length} test{u.results.length !== 1 ? "s" : ""}
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={(e) => deleteUpload(u.id, e)}
                          className="p-2 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                          title="Delete upload"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                        <ChevronRight className="w-4 h-4 text-muted-foreground" />
                      </div>
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </main>
      <BottomNav />
    </div>
  );
};

export default History;
