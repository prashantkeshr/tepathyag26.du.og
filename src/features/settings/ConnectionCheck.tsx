import { useState } from "react";
import { Activity, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { runChecks, type CheckResult } from "@/services/diagnostics/check";

const marks = {
  good: { icon: CheckCircle2, tone: "text-success", word: "Fine" },
  warn: { icon: AlertTriangle, tone: "text-warning", word: "Note" },
  bad: { icon: XCircle, tone: "text-danger", word: "Problem" },
};

export function ConnectionCheck() {
  const [results, setResults] = useState<CheckResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setResults(null);
    try {
      setResults(await runChecks());
    } catch {
      setResults([{ label: "Check", state: "bad", detail: "The check couldn't finish. Reload and try again." }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="p-4">
      <div id="check" className="mb-2 flex items-center gap-2">
        <Activity className="size-4 text-text-tertiary" />
        <h2 className="text-sm font-semibold text-text-primary">Connection check</h2>
      </div>
      <p className="mb-3 text-[13px] text-text-secondary">Can't connect to someone? Run this on both devices. It takes a few seconds.</p>
      <Button size="sm" variant="outline" loading={busy} onClick={run}>
        Check my connection
      </Button>
      {results && (
        <ul className="mt-3 space-y-2" aria-live="polite">
          {results.map((r) => {
            const mark = marks[r.state];
            return (
              <li key={r.label} className="flex gap-2">
                <mark.icon className={`mt-0.5 size-4 shrink-0 ${mark.tone}`} aria-label={mark.word} />
                <span className="min-w-0">
                  <span className="block text-sm text-text-primary">{r.label}</span>
                  <span className="block text-xs text-text-secondary">{r.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
