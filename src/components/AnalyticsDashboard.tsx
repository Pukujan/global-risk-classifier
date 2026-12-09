import { useMemo } from "react";
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  CheckCircle2,
  Globe,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { JurisdictionSummary } from "../../server/types.js";

export interface AnalyticsSummaryData {
  totalSessions: number;
  totalResearchRuns: number;
  certificatesAttached: number;
  holdsCleared: number;
  pendingReviewCount: number;
  ontologyCandidatesCount: number;
}

interface AnalyticsDashboardProps {
  analytics: AnalyticsSummaryData | null;
  atlas: JurisdictionSummary[];
  storageBackend?: string;
  vaultConfigured?: boolean;
  onOpenGlobe: () => void;
  onStartNewChat: () => void;
  onGoToGraph: () => void;
}

export function AnalyticsDashboard({
  analytics,
  atlas,
  storageBackend,
  vaultConfigured,
  onOpenGlobe,
  onStartNewChat,
  onGoToGraph,
}: AnalyticsDashboardProps) {
  const activityData = useMemo(
    () => [
      {
        label: "Chats",
        count: analytics?.totalSessions ?? 0,
        color: "#38bdf8",
      },
      {
        label: "Checks",
        count: analytics?.totalResearchRuns ?? 0,
        color: "#34d399",
      },
      {
        label: "Proofs",
        count: analytics?.certificatesAttached ?? 0,
        color: "#a78bfa",
      },
      {
        label: "Cleared",
        count: analytics?.holdsCleared ?? 0,
        color: "#10b981",
      },
      {
        label: "Queue",
        count: analytics?.pendingReviewCount ?? 0,
        color: "#fbbf24",
      },
    ],
    [analytics]
  );

  const coverageData = useMemo(() => {
    const verified = atlas.filter((j) => j.reviewedChecklist).length;
    const preview = Math.max(0, atlas.length - verified);
    return [
      { name: "Verified Rules", value: verified, color: "#34d399" },
      { name: "Early Preview", value: preview, color: "#38bdf8" },
    ].filter((x) => x.value > 0);
  }, [atlas]);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card>
          <CardContent className="p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-zinc-400">Saved Chats</p>
              <p className="text-2xl font-bold text-zinc-100 mt-1">
                {analytics?.totalSessions ?? 0}
              </p>
            </div>
            <div className="h-9 w-9 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
              <MessageSquare className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-zinc-400">Checks Run</p>
              <p className="text-2xl font-bold text-emerald-400 mt-1">
                {analytics?.totalResearchRuns ?? 0}
              </p>
            </div>
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Activity className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center justify-between gap-2">
            <div>
              <p className="text-xs text-zinc-400">Holds Cleared</p>
              <p className="text-2xl font-bold text-zinc-100 mt-1">
                {analytics?.holdsCleared ?? 0}
              </p>
            </div>
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex flex-col gap-2">
            <p className="text-xs text-zinc-400">Live Engines</p>
            <div className="flex flex-wrap gap-1.5">
              <Badge variant="success">
                {storageBackend ? "Database Live" : "Connected"}
              </Badge>
              <Badge variant={vaultConfigured ? "success" : "info"}>
                {vaultConfigured ? "AI Key Active" : "Backup Mode"}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Activity className="h-4 w-4 text-emerald-400" />
              <span>Workspace Activity</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={activityData}
                  margin={{ top: 8, right: 8, left: -20, bottom: 2 }}
                >
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "#9ca3af", fontSize: 11 }}
                    axisLine={{ stroke: "#27272a" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "#71717a", fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    itemStyle={{ color: "#f4f4f5" }}
                    labelStyle={{ color: "#34d399", fontWeight: 600 }}
                    contentStyle={{
                      backgroundColor: "#09090b",
                      border: "1px solid #27272a",
                      borderRadius: 10,
                      fontSize: 12,
                      color: "#f4f4f5",
                    }}
                  />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={40}>
                    {activityData.map((entry) => (
                      <Cell key={entry.label} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              <span>Global Market Coverage</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <div className="relative h-[165px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={coverageData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={70}
                    paddingAngle={4}
                    strokeWidth={0}
                  >
                    {coverageData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090b",
                      border: "1px solid #27272a",
                      borderRadius: 10,
                      fontSize: 12,
                      color: "#f4f4f5",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-zinc-100">
                  {atlas.length}
                </span>
                <span className="text-[11px] text-zinc-400">Locations</span>
              </div>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {coverageData.map((d) => (
                <Badge key={d.name} variant="secondary" className="gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: d.color }}
                  />
                  {d.name}: {d.value}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button variant="emerald" size="sm" onClick={onOpenGlobe}>
          <Globe className="h-4 w-4" />
          <span>Open 3D Globe</span>
        </Button>
        <Button variant="secondary" size="sm" onClick={onGoToGraph}>
          <RefreshCw className="h-4 w-4" />
          <span>Knowledge Graph & Feeds</span>
        </Button>
        <Button variant="outline" size="sm" onClick={onStartNewChat}>
          <Plus className="h-4 w-4" />
          <span>New Check</span>
        </Button>
      </div>
    </div>
  );
}
