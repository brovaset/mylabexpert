import { TrendingUp, TrendingDown, Minus, ArrowRight } from "lucide-react";

interface ChangeItem {
  testName: string;
  previousValue: number;
  currentValue: number;
  unit: string;
  previousDate: string;
  currentDate: string;
  percentChange: number;
  status: "improved" | "worsened" | "stable";
  normalRange?: string;
}

interface ChangesSummaryProps {
  changes: ChangeItem[];
}

const statusStyles = {
  improved: { icon: TrendingDown, color: "text-success", bg: "bg-success/10", label: "Improved" },
  worsened: { icon: TrendingUp, color: "text-destructive", bg: "bg-destructive/10", label: "Needs attention" },
  stable: { icon: Minus, color: "text-muted-foreground", bg: "bg-muted", label: "Stable" },
};

export const computeChanges = (
  results: { test_name: string; value: string; unit: string; normal_range: string; created_at: string }[]
): ChangeItem[] => {
  const grouped: Record<string, typeof results> = {};
  results.forEach((r) => {
    if (!grouped[r.test_name]) grouped[r.test_name] = [];
    grouped[r.test_name].push(r);
  });

  return Object.entries(grouped)
    .filter(([, vals]) => vals.length >= 2)
    .map(([testName, vals]) => {
      const sorted = vals.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      const prev = sorted[sorted.length - 2];
      const curr = sorted[sorted.length - 1];
      const prevNum = parseFloat(prev.value.replace(/,/g, ""));
      const curNum = parseFloat(curr.value.replace(/,/g, ""));
      if (isNaN(prevNum) || isNaN(curNum)) return null;

      const pctChange = prevNum !== 0 ? ((curNum - prevNum) / Math.abs(prevNum)) * 100 : 0;

      // Determine if closer to or further from normal range
      const rangeMatch = curr.normal_range.match(/([\d.]+)\s*[-–]\s*([\d.]+)/);
      let status: ChangeItem["status"] = "stable";
      if (Math.abs(pctChange) < 2) {
        status = "stable";
      } else if (rangeMatch) {
        const low = parseFloat(rangeMatch[1]);
        const high = parseFloat(rangeMatch[2]);
        const mid = (low + high) / 2;
        const prevDist = Math.abs(prevNum - mid);
        const curDist = Math.abs(curNum - mid);
        status = curDist < prevDist ? "improved" : "worsened";
      } else {
        status = pctChange > 0 ? "worsened" : "improved";
      }

      return {
        testName,
        previousValue: prevNum,
        currentValue: curNum,
        unit: curr.unit,
        previousDate: prev.created_at,
        currentDate: curr.created_at,
        percentChange: pctChange,
        status,
        normalRange: curr.normal_range,
      };
    })
    .filter(Boolean) as ChangeItem[];
};

const ChangesSummary = ({ changes }: ChangesSummaryProps) => {
  if (changes.length === 0) return null;

  const sorted = [...changes].sort((a, b) => {
    const order = { worsened: 0, improved: 1, stable: 2 };
    return order[a.status] - order[b.status];
  });

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold font-heading">What Changed</h2>
      <p className="text-sm text-muted-foreground mb-4">
        Comparing your two most recent results for each test.
      </p>
      <div className="space-y-2">
        {sorted.map((c) => {
          const style = statusStyles[c.status];
          const Icon = style.icon;
          return (
            <div
              key={c.testName}
              className="bg-card rounded-xl border p-4 flex items-center gap-4"
            >
              <div className={`p-2 rounded-lg ${style.bg}`}>
                <Icon className={`w-4 h-4 ${style.color}`} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-sm truncate">{c.testName}</p>
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                  <span>{c.previousValue} {c.unit}</span>
                  <ArrowRight className="w-3 h-3" />
                  <span className="font-medium text-foreground">{c.currentValue} {c.unit}</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className={`text-sm font-semibold ${style.color}`}>
                  {c.percentChange > 0 ? "+" : ""}
                  {c.percentChange.toFixed(1)}%
                </span>
                <p className={`text-xs ${style.color}`}>{style.label}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default ChangesSummary;
