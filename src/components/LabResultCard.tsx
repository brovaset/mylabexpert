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

const LabResultCard = ({ result }: { result: LabResult }) => {
  const config = statusConfig[result.status];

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
    </div>
  );
};

export default LabResultCard;
