import { BarChart3 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getScoreMeta,
  type CompetencySummaryPoint,
} from "@/utils/dashboardMetrics";

type CompetencyBenchmarkCardProps = {
  title?: string;
  items: CompetencySummaryPoint[];
  loading?: boolean;
};

export function CompetencyBenchmarkCard({
  title = "Mặt bằng 5 nhóm năng lực ứng viên",
  items,
  loading = false,
}: CompetencyBenchmarkCardProps) {
  const sorted =
    items.length > 0 ? [...items].sort((a, b) => b.score - a.score) : [];
  const strongest = sorted[0] || null;
  const weakest = sorted.length > 1 ? sorted[sorted.length - 1] : null;

  return (
    <Card className="flex h-full flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="h-4 w-4 shrink-0 text-emerald-600" />
          <h2 className="m-0 truncate text-[16px] font-semibold tracking-tight text-zinc-950">
            {title}
          </h2>
        </div>
        {items.length > 0 && (
          <span className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] font-medium text-zinc-600 tabular-nums">
            {items[0].count} phiên
          </span>
        )}
      </div>

      {loading ? (
        <div className="mt-5 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full rounded-lg" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-5 flex min-h-[180px] flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-5 py-8 text-center text-[13px] text-zinc-500">
          Chưa có đủ dữ liệu hoàn thành để tổng hợp mặt bằng năng lực.
        </div>
      ) : (
        <div className="mt-5 flex flex-1 flex-col justify-between gap-4">
          <div className="space-y-3.5">
            {items.map((comp) => {
              const meta = getScoreMeta(comp.score);
              return (
                <div key={comp.label}>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
                    <span
                      className="truncate font-medium text-zinc-700"
                      title={comp.label}
                    >
                      {comp.shortLabel}
                    </span>
                    <span
                      className={`shrink-0 font-bold tabular-nums ${meta.textClass}`}
                    >
                      {comp.score}/100
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(2, Math.min(100, comp.score))}%`,
                        backgroundColor: meta.hex,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}
