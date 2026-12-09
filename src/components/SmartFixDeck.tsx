import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Compass,
  FileCheck2,
  Globe,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { MarketAssessmentReport } from "../../server/types.js";

interface SmartFixDeckProps {
  reports: MarketAssessmentReport[];
  productModel?: string;
  isRunning: boolean;
  onAttachAndRecheck: (params: {
    standard: string;
    modelNumber: string;
    filename: string;
    affectedMarketIds: string[];
  }) => Promise<void>;
  onGoToWizard: () => void;
  onOpenGlobe: () => void;
}

interface StandardGroup {
  standard: string;
  markets: Array<{ id: string; name: string }>;
}

export function SmartFixDeck({
  reports,
  productModel,
  isRunning,
  onAttachAndRecheck,
  onGoToWizard,
  onOpenGlobe,
}: SmartFixDeckProps) {
  const [modelNum, setModelNum] = useState(productModel ?? "BAT-X100");
  const [busyStd, setBusyStd] = useState<string | null>(null);

  const blockerGroups = useMemo<StandardGroup[]>(() => {
    const byStd = new Map<string, Map<string, string>>();
    for (const rep of reports) {
      for (const chk of rep.activeChecks) {
        if (chk.outcome === "pass") continue;
        const code = chk.requiredStandardCode;
        if (!code) continue;
        if (!byStd.has(code)) byStd.set(code, new Map());
        byStd.get(code)!.set(rep.jurisdictionId, rep.jurisdictionName);
      }
    }
    return Array.from(byStd.entries())
      .map(([standard, map]) => ({
        standard,
        markets: Array.from(map.entries()).map(([id, name]) => ({ id, name })),
      }))
      .sort((a, b) => b.markets.length - a.markets.length);
  }, [reports]);

  if (reports.length === 0) {
    return (
      <Card>
        <CardContent className="p-8 text-center grid gap-3 justify-items-center">
          <div className="h-12 w-12 rounded-2xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Compass className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-zinc-100">
            No checked markets yet
          </h3>
          <p className="text-xs text-zinc-400 max-w-sm">
            Pick a product and run a quick check first — missing certificates will appear here grouped by standard.
          </p>
          <Button variant="emerald" size="sm" onClick={onGoToWizard}>
            Start Guided Check
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (blockerGroups.length === 0) {
    return (
      <Card className="border-emerald-500/35 bg-emerald-500/10">
        <CardContent className="p-6 text-center grid gap-3 justify-items-center">
          <div className="h-12 w-12 rounded-2xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-emerald-100">
            All Checked Markets Are Clear of Missing Proof
          </h3>
          <p className="text-xs text-emerald-200/80 max-w-md">
            You have zero outstanding certificate holds across your {reports.length} checked market(s).
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="emerald" size="sm" onClick={onGoToWizard}>
              Check Another Product
            </Button>
            <Button variant="secondary" size="sm" onClick={onOpenGlobe}>
              <Globe className="h-4 w-4" />
              <span>Open 3D Globe</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-3">
      <Card>
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                1 Proof Can Unlock Multiple Markets
              </h3>
              <p className="text-xs text-zinc-400">
                Confirm your model number and clear holds in one click.
              </p>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs text-zinc-400">
            <span>Model #:</span>
            <input
              value={modelNum}
              onChange={(e) => setModelNum(e.target.value)}
              className="h-8 w-36 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-zinc-100"
              aria-label="Product model number"
            />
          </label>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {blockerGroups.map((group) => {
          const busy = busyStd === group.standard || isRunning;
          return (
            <Card key={group.standard} className="hover:border-emerald-500/40 transition-colors">
              <CardContent className="p-4 grid gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Badge variant="warning" className="text-xs font-semibold">
                      {group.standard}
                    </Badge>
                    <div className="text-sm font-semibold text-zinc-100 mt-1.5">
                      Unlocks {group.markets.length}{" "}
                      {group.markets.length === 1 ? "market" : "markets"}
                    </div>
                  </div>
                  <Sparkles className="h-4 w-4 text-emerald-400 shrink-0" />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {group.markets.map((m) => (
                    <Badge key={m.id} variant="secondary">
                      {m.name}
                    </Badge>
                  ))}
                </div>

                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  disabled={busy || !modelNum.trim()}
                  onClick={async () => {
                    setBusyStd(group.standard);
                    try {
                      await onAttachAndRecheck({
                        standard: group.standard,
                        modelNumber: modelNum.trim(),
                        filename: `${group.standard
                          .toLowerCase()
                          .replace(/\s+/g, "-")}-${modelNum.trim()}.pdf`,
                        affectedMarketIds: group.markets.map((m) => m.id),
                      });
                    } finally {
                      setBusyStd(null);
                    }
                  }}
                >
                  <FileCheck2 className="h-4 w-4" />
                  <span>
                    {busy
                      ? "Verifying..."
                      : `Attach ${group.standard} & Clear (${group.markets.length})`}
                  </span>
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
