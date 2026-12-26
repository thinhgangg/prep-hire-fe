import { ChevronRight, Filter } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { HiringPipelineData } from "@/utils/dashboardMetrics";
import { getHrDecisionLabel } from "@/utils/uiLabels";

type HiringPipelineCardProps = {
  title?: string;
  badgeLabel?: string;
  data: HiringPipelineData;
  loading?: boolean;
  onSelectStage?: () => void;
};

const STAGE_STYLES = [
  { key: "pending" as const, barClass: "bg-zinc-400", dotClass: "bg-zinc-400" },
  {
    key: "shortlisted" as const,
    barClass: "bg-amber-500",
    dotClass: "bg-amber-500",
  },
  {
    key: "interview_next" as const,
    barClass: "bg-emerald-400",
    dotClass: "bg-emerald-400",
  },
  {
    key: "hired" as const,
    barClass: "bg-emerald-600",
    dotClass: "bg-emerald-600",
  },
  {
    key: "rejected" as const,
    barClass: "bg-red-500",
    dotClass: "bg-red-500",
  },
];

export function HiringPipelineCard({
  title = "Phễu quyết định tuyển dụng",
  badgeLabel = "Phiên hoàn thành",
  data,
  loading = false,
  onSelectStage,
}: HiringPipelineCardProps) {
  const total = data.totalCompleted;

  return (
    <Card className="flex h-full flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Filter className="h-4 w-4 shrink-0 text-emerald-600" />
          <h2 className="m-0 truncate text-[16px] font-semibold tracking-tight text-zinc-950">
            {title}
          </h2>
        </div>
        <span className="inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-full border border-zinc-200 bg-zinc-50 px-2.5 text-[11px] font-medium text-zinc-600">
          {badgeLabel}
        </span>
      </div>

      {loading ? (
        <div className="mt-5 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-full rounded-lg" />
          ))}
        </div>
      ) : total === 0 ? (
        <div className="mt-5 flex min-h-[220px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-5 py-8 text-center">
          <p className="m-0 max-w-xs text-[13px] leading-relaxed text-zinc-500">
            Chưa có phiên phỏng vấn hoàn thành trong kỳ để thống kê phễu tuyển
            dụng.
          </p>
        </div>
      ) : (
        <div className="mt-5 flex flex-1 flex-col justify-between gap-3">
          <div className="space-y-3.5">
            {STAGE_STYLES.filter(
              (stage) => stage.key !== "hired" || data.hired > 0,
            ).map((stage) => {
              const count = data[stage.key];
              const pct = total > 0 ? Math.round((count / total) * 100) : 0;
              return (
                <button
                  key={stage.key}
                  type="button"
                  onClick={onSelectStage}
                  className="group block w-full border-0 bg-transparent p-0 text-left cursor-pointer"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="inline-flex items-center gap-2 font-medium text-zinc-700 group-hover:text-zinc-950 transition-colors">
                      <span
                        className={`h-2 w-2 rounded-full ${stage.dotClass}`}
                      />
                      {getHrDecisionLabel(stage.key, { short: true })}
                    </span>
                    <span className="font-semibold text-zinc-950 tabular-nums">
                      {count}{" "}
                      <span className="text-[11.5px] font-normal text-zinc-500">
                        ({pct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${stage.barClass}`}
                      style={{ width: `${count > 0 ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-zinc-100 pt-3 text-[12px] text-zinc-500">
            <span>
              Tổng cộng{" "}
              <b className="font-semibold text-zinc-900 tabular-nums">
                {total}
              </b>{" "}
              phiên đã hoàn tất
            </span>
            {onSelectStage && (
              <button
                type="button"
                onClick={onSelectStage}
                className="inline-flex items-center gap-0.5 border-0 bg-transparent p-0 text-[12px] font-medium text-emerald-700 hover:underline cursor-pointer"
              >
                Quản lý ứng viên <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

