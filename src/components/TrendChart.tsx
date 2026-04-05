import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";

interface DataPoint {
  date: string;
  value: number;
  label: string;
}

interface TrendChartProps {
  testName: string;
  data: DataPoint[];
  unit: string;
  normalRange?: string;
}

const parseRange = (range: string): { low: number; high: number } | null => {
  const match = range.match(/([\d.]+)\s*[-–]\s*([\d.]+)/);
  if (!match) return null;
  return { low: parseFloat(match[1]), high: parseFloat(match[2]) };
};

const TrendChart = ({ testName, data, unit, normalRange }: TrendChartProps) => {
  const range = normalRange ? parseRange(normalRange) : null;

  return (
    <div className="bg-card rounded-2xl border p-5 shadow-sm">
      <h3 className="font-bold font-heading text-foreground mb-1">{testName}</h3>
      <p className="text-xs text-muted-foreground mb-4">
        {data.length} results · {unit}
        {normalRange && ` · Normal: ${normalRange}`}
      </p>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
              axisLine={false}
              tickLine={false}
              width={45}
            />
            <Tooltip
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "8px",
                fontSize: "12px",
              }}
              formatter={(value: number) => [`${value} ${unit}`, testName]}
              labelFormatter={(label) => label}
            />
            {range && (
              <>
                <ReferenceLine
                  y={range.high}
                  stroke="hsl(var(--warning))"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
                <ReferenceLine
                  y={range.low}
                  stroke="hsl(var(--warning))"
                  strokeDasharray="4 4"
                  strokeWidth={1}
                />
              </>
            )}
            <Line
              type="monotone"
              dataKey="value"
              stroke="hsl(var(--primary))"
              strokeWidth={2}
              dot={{ fill: "hsl(var(--primary))", r: 4 }}
              activeDot={{ r: 6, fill: "hsl(var(--primary))" }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
};

export default TrendChart;
