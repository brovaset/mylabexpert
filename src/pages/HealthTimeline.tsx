import { useEffect, useState, useRef, useCallback } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, FileText, Stethoscope, Sparkles, TrendingUp, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

interface TimelineEvent {
  id: string;
  type: "lab_upload" | "visit_recap" | "follow_up";
  date: string;
  title: string;
  subtitle: string;
  uploadId: string;
  status?: string;
}

const HealthTimeline = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { navigate("/auth"); return; }

      const [uploadsRes, recapsRes, resultsRes] = await Promise.all([
        supabase.from("lab_uploads").select("*").order("created_at", { ascending: false }),
        supabase.from("visit_recaps").select("*").order("created_at", { ascending: false }),
        supabase.from("lab_results").select("upload_id, status").order("created_at", { ascending: true }),
      ]);

      const uploads = uploadsRes.data || [];
      const recaps = recapsRes.data || [];
      const results = resultsRes.data || [];

      const timeline: TimelineEvent[] = [];

      uploads.forEach((u) => {
        const uploadResults = results.filter((r) => r.upload_id === u.id);
        const abnormal = uploadResults.filter((r) => r.status === "abnormal").length;
        const borderline = uploadResults.filter((r) => r.status === "borderline").length;

        let subtitle = `${uploadResults.length} tests analyzed`;
        if (abnormal > 0 || borderline > 0) {
          const parts: string[] = [];
          if (abnormal > 0) parts.push(`${abnormal} abnormal`);
          if (borderline > 0) parts.push(`${borderline} borderline`);
          subtitle += ` · ${parts.join(", ")}`;
        }

        timeline.push({
          id: `upload-${u.id}`,
          type: "lab_upload",
          date: u.created_at,
          title: u.file_name,
          subtitle,
          uploadId: u.id,
          status: abnormal > 0 ? "abnormal" : borderline > 0 ? "borderline" : "normal",
        });

        const recap = recaps.find((r) => r.upload_id === u.id);
        if (recap) {
          timeline.push({
            id: `recap-${recap.id}`,
            type: "visit_recap",
            date: recap.completed_at || recap.created_at,
            title: "Doctor Visit Notes",
            subtitle: recap.general_notes
              ? recap.general_notes.slice(0, 80) + (recap.general_notes.length > 80 ? "..." : "")
              : "Notes from your appointment",
            uploadId: u.id,
          });

          if (recap.follow_up_tips) {
            const tips = recap.follow_up_tips as any;
            timeline.push({
              id: `tips-${recap.id}`,
              type: "follow_up",
              date: recap.updated_at || recap.created_at,
              title: "Follow-Up Care Plan",
              subtitle: tips.summary || "Personalized recommendations",
              uploadId: u.id,
            });
          }
        }
      });

      // Sort by date descending
      timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      setEvents(timeline);
      setLoading(false);
    };
    load();
  }, [navigate]);

  const pendingDeleteRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const loadTimeline = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) { navigate("/auth"); return; }

    const [uploadsRes, recapsRes, resultsRes] = await Promise.all([
      supabase.from("lab_uploads").select("*").order("created_at", { ascending: false }),
      supabase.from("visit_recaps").select("*").order("created_at", { ascending: false }),
      supabase.from("lab_results").select("upload_id, status").order("created_at", { ascending: true }),
    ]);

    const uploads = uploadsRes.data || [];
    const recaps = recapsRes.data || [];
    const results = resultsRes.data || [];

    const timeline: TimelineEvent[] = [];

    uploads.forEach((u) => {
      const uploadResults = results.filter((r) => r.upload_id === u.id);
      const abnormal = uploadResults.filter((r) => r.status === "abnormal").length;
      const borderline = uploadResults.filter((r) => r.status === "borderline").length;

      let subtitle = `${uploadResults.length} tests analyzed`;
      if (abnormal > 0 || borderline > 0) {
        const parts: string[] = [];
        if (abnormal > 0) parts.push(`${abnormal} abnormal`);
        if (borderline > 0) parts.push(`${borderline} borderline`);
        subtitle += ` · ${parts.join(", ")}`;
      }

      timeline.push({
        id: `upload-${u.id}`,
        type: "lab_upload",
        date: u.created_at,
        title: u.file_name,
        subtitle,
        uploadId: u.id,
        status: abnormal > 0 ? "abnormal" : borderline > 0 ? "borderline" : "normal",
      });

      const recap = recaps.find((r) => r.upload_id === u.id);
      if (recap) {
        timeline.push({
          id: `recap-${recap.id}`,
          type: "visit_recap",
          date: recap.completed_at || recap.created_at,
          title: "Doctor Visit Notes",
          subtitle: recap.general_notes
            ? recap.general_notes.slice(0, 80) + (recap.general_notes.length > 80 ? "..." : "")
            : "Notes from your appointment",
          uploadId: u.id,
        });

        if (recap.follow_up_tips) {
          const tips = recap.follow_up_tips as any;
          timeline.push({
            id: `tips-${recap.id}`,
            type: "follow_up",
            date: recap.updated_at || recap.created_at,
            title: "Follow-Up Care Plan",
            subtitle: tips.summary || "Personalized recommendations",
            uploadId: u.id,
          });
        }
      }
    });

    timeline.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    setEvents(timeline);
    setLoading(false);
  }, [navigate]);

  useEffect(() => { loadTimeline(); }, [loadTimeline]);

  const deleteUpload = useCallback((uploadId: string, e: React.MouseEvent) => {
    e.stopPropagation();

    // Immediately hide from UI
    setEvents((prev) => prev.filter((ev) => ev.uploadId !== uploadId));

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
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const tid = pendingDeleteRef.current.get(uploadId);
            if (tid) {
              clearTimeout(tid);
              pendingDeleteRef.current.delete(uploadId);
            }
            loadTimeline();
            toast({ title: "Restored", description: "Upload has been restored." });
          }}
        >
          Undo
        </Button>
      ),
      duration: 5000,
    });
  }, [toast, loadTimeline]);

  const getIcon = (type: TimelineEvent["type"]) => {
    switch (type) {
      case "lab_upload": return <FileText className="w-4 h-4" />;
      case "visit_recap": return <Stethoscope className="w-4 h-4" />;
      case "follow_up": return <Sparkles className="w-4 h-4" />;
    }
  };

  const getColor = (type: TimelineEvent["type"], status?: string) => {
    if (type === "lab_upload") {
      if (status === "abnormal") return "bg-destructive/10 text-destructive border-destructive/20";
      if (status === "borderline") return "bg-warning/10 text-warning border-warning/20";
      return "bg-success/10 text-success border-success/20";
    }
    if (type === "visit_recap") return "bg-primary/10 text-primary border-primary/20";
    return "bg-accent text-accent-foreground border-accent";
  };

  const getDotColor = (type: TimelineEvent["type"], status?: string) => {
    if (type === "lab_upload") {
      if (status === "abnormal") return "bg-destructive";
      if (status === "borderline") return "bg-warning";
      return "bg-success";
    }
    if (type === "visit_recap") return "bg-primary";
    return "bg-accent-foreground";
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="px-6 py-4 flex items-center justify-between max-w-3xl mx-auto w-full">
        <button onClick={() => navigate("/history")} className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-4 h-4" />
          <span className="text-xl font-bold text-primary font-heading">MyLEx</span>
        </button>
      </header>

      <main className="flex-1 px-6 py-4 max-w-3xl mx-auto w-full pb-16">
        <div className="flex items-center gap-2 mb-2">
          <TrendingUp className="w-5 h-5 text-primary" />
          <h1 className="text-2xl font-bold font-heading">Health Journey</h1>
        </div>
        <p className="text-sm text-muted-foreground mb-8">
          Your complete health timeline — lab results, doctor visits, and care plans in one view.
        </p>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : events.length === 0 ? (
          <div className="text-center py-20">
            <p className="text-muted-foreground mb-4">No health events yet.</p>
            <Button onClick={() => navigate("/upload")} className="rounded-full">
              Upload Your First Lab Result
            </Button>
          </div>
        ) : (
          <div className="relative">
            {/* Vertical line */}
            <div className="absolute left-[19px] top-2 bottom-2 w-0.5 bg-border" />

            <div className="space-y-4">
              {events.map((event, i) => (
                <motion.div
                  key={event.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="relative flex gap-4 cursor-pointer group"
                  onClick={() => navigate(`/visit-recap/${event.uploadId}`)}
                >
                  {/* Dot */}
                  <div className="relative z-10 flex items-center justify-center w-10 h-10 shrink-0">
                    <div className={`w-4 h-4 rounded-full ${getDotColor(event.type, event.status)} ring-4 ring-background`} />
                  </div>

                  {/* Card */}
                  <div className={`flex-1 rounded-xl border p-4 ${getColor(event.type, event.status)} group-hover:shadow-md transition-shadow`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {getIcon(event.type)}
                        <h3 className="font-semibold text-sm truncate">{event.title}</h3>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <time className="text-xs text-muted-foreground">
                          {new Date(event.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                        </time>
                        {event.type === "lab_upload" && (
                          <button
                            onClick={(e) => deleteUpload(event.uploadId, e)}
                            className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            title="Delete upload"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs mt-1 opacity-80">{event.subtitle}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default HealthTimeline;
