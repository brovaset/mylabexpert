import { AlertCircle, Info } from "lucide-react";
import type { LabResult } from "@/pages/Upload";

const statusConfig = {
  normal: {
    color: "text-success",
    bg: "bg-success/10",
    label: "Normal",
    dot: "🟢",
  },
  borderline: {
    color: "text-warning",
    bg: "bg-warning/10",
    label: "Borderline",
    dot: "🟡",
  },
  abnormal: {
    color: "text-destructive",
    bg: "bg-destructive/10",
    label: "Out of Range",
    dot: "🔴",
  },
};

const confidenceConfig = {
  high: { label: "High confidence", icon: null },
  medium: { label: "Medium confidence", icon: Info },
  low: { label: "Low confidence — verify with your doctor", icon: AlertCircle },
};

const LabResultCard = ({ result }: { result: LabResult }) => {
  const config = statusConfig[result.status];
  const confidence = result.confidence || "high";
  const confConfig = confidenceConfig[confidence];

  return (
    <div className="bg-card rounded-2xl border p-5 shadow-sm">
      <div className="flex items-start justify-between mb-3">
        <div>
          <h3 className="font-bold font-heading text-foreground">
            {result.testName}
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            Normal range: {result.normalRange}
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${config.bg} ${config.color}`}
        >
          {config.dot} {config.label}
        </span>
      </div>

      <div className="mb-3">
        <span className="text-2xl font-bold text-foreground">
          {result.value}
        </span>
        <span className="text-sm text-muted-foreground ml-1">
          {result.unit}
        </span>
      </div>

      <p className="text-sm text-muted-foreground leading-relaxed">
        {result.explanation}
      </p>

      {confidence !== "high" && (
        <div className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          {confConfig.icon && <confConfig.icon className="w-3.5 h-3.5" />}
          <span>{confConfig.label}</span>
        </div>
      )}
    </div>
  );
};

export default LabResultCard;
