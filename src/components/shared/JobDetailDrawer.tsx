import { useEffect, useState, type ReactNode } from "react";
import {
  Banknote,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CheckCircle2,
  FileText,
  Gift,
  ListChecks,
  MapPin,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "./StatusBadge";
import { fetchJobDetail, type JobDetail } from "@/services/jobApi";
import { deduplicateJobSkills, getAvatarInitials } from "@/utils/scoreMeta";
import { getEmploymentTypeLabel, getJobLevelLabel } from "@/utils/uiLabels";

export type JobDrawerSummary = {
  id: number;
  title: string;
  company: string;
  location?: string | null;
  level?: string | null;
  status?: "active" | "closed" | "draft";
  employment_type?: string | null;
  skills?: string[];
};

type JobDetailDrawerProps = {
  job: JobDrawerSummary | null;
  onClose: () => void;
  footer?: (detail: JobDetail | null) => ReactNode;
};

function formatSalary(
  min?: number | null,
  max?: number | null,
  currency?: string | null,
): string | null {
  const hasMin = typeof min === "number" && min > 0;
  const hasMax = typeof max === "number" && max > 0;
  if (!hasMin && !hasMax) return null;

  const cur = (currency || "VND").toUpperCase();
  const fmtNum = (n: number) => {
    if (cur === "VND" && n >= 1_000_000) {
      const m = n / 1_000_000;
      return `${Number.isInteger(m) ? m : m.toFixed(1)} triệu`;
    }
    return n.toLocaleString("vi-VN");
  };

  if (hasMin && hasMax) {
    return `${fmtNum(min!)} – ${fmtNum(max!)} ${cur}`;
  }
  if (hasMin) return `Từ ${fmtNum(min!)} ${cur}`;
  return `Lên đến ${fmtNum(max!)} ${cur}`;
}

function isDistinctSection(
  sectionText?: string | null,
  mainText?: string | null,
): boolean {
  const sec = (sectionText || "").trim();
  if (!sec) return false;
  const main = (mainText || "").trim();
  if (!main) return true;
  const normSec = sec.replace(/\s+/g, " ").toLowerCase();
  const normMain = main.replace(/\s+/g, " ").toLowerCase();
  // Avoid duplicating verbatim text if backend copied the entire JD into both fields
  return normSec !== normMain && !normMain.includes(normSec.slice(0, 120));
}

export function JobDetailDrawer({
  job,
  onClose,
  footer,
}: JobDetailDrawerProps) {
  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!job) {
      setDetail(null);
      setLoading(false);
      setError("");
      return;
    }

    let cancelled = false;
    setDetail(null);
    setError("");
    setLoading(true);

    fetchJobDetail(job.id)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Không thể tải chi tiết mô tả công việc.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [job?.id]);

  // Close on Escape key
  useEffect(() => {
    if (!job) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [job, onClose]);

  if (!job) return null;

  const title = detail?.title || job.title;
  const company = detail?.company_name || job.company;
  const location = (detail?.location || job.location || "").trim();
  const level = (detail?.level || job.level || "").trim();
  const employmentType = (
    detail?.employment_type ||
    job.employment_type ||
    ""
  ).trim();
  const statusVal = (detail?.status || job.status || "active").toLowerCase();
  const statusBadgeKey =
    statusVal === "closed" ? "closed" : statusVal === "draft" ? "draft" : "open";

  const salaryLabel = formatSalary(
    detail?.salary_min,
    detail?.salary_max,
    detail?.currency,
  );
  const postedLabel = detail?.created_at
    ? new Date(detail.created_at).toLocaleDateString("vi-VN")
    : null;

  const mergedSkills = deduplicateJobSkills(
    [...(detail?.job_requirements || []), ...(job.skills || [])],
    location,
    level,
  );

  const mainDesc = (detail?.job_description || "").trim();
  const showResp = isDistinctSection(detail?.role_responsibilities, mainDesc);
  const showQuals = isDistinctSection(detail?.skills_qualifications, mainDesc);
  const showBenefits = isDistinctSection(detail?.benefits, mainDesc);

  const initials = getAvatarInitials(company || title, "JB");

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết vị trí ${title}`}
    >
      {/* Dimmed backdrop */}
      <div
        className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Right slide-over drawer */}
      <aside className="relative z-10 flex h-full w-full max-w-[560px] flex-col border-l border-zinc-200 bg-white shadow-2xl">
        {/* Sticky Top Bar */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 px-6 py-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={statusBadgeKey} />
            {level && (
              <Badge
                variant="outline"
                className="whitespace-nowrap rounded-full text-[11px]"
              >
                {getJobLevelLabel(level)}
              </Badge>
            )}
            {employmentType && (
              <Badge
                variant="secondary"
                className="whitespace-nowrap rounded-full text-[11px]"
              >
                {getEmploymentTypeLabel(employmentType)}
              </Badge>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết công việc"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Editorial JD Content */}
        <div className="flex-1 overflow-y-auto px-6 py-6">
          {/* Job Identity Header */}
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-sm font-semibold text-white">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="m-0 text-[21px] font-bold leading-snug tracking-tight text-zinc-950">
                {title}
              </h2>
              {company && (
                <div className="mt-1 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-zinc-600">
                  <Building2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span>{company}</span>
                </div>
              )}
            </div>
          </div>

          {/* Key Metadata Strip */}
          {(location || salaryLabel || postedLabel) && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 px-4 py-3 text-xs text-zinc-600">
              {location && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span>{location}</span>
                </span>
              )}
              {salaryLabel && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                  <Banknote className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>{salaryLabel}</span>
                </span>
              )}
              {postedLabel && (
                <span className="inline-flex items-center gap-1.5 text-zinc-500">
                  <CalendarDays className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span>Cập nhật {postedLabel}</span>
                </span>
              )}
            </div>
          )}

          {/* Extracted Skills */}
          {mergedSkills.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {mergedSkills.slice(0, 12).map((skill) => (
                <Badge
                  key={skill}
                  variant="secondary"
                  className="rounded-full text-[11.5px] font-medium"
                >
                  {skill}
                </Badge>
              ))}
            </div>
          )}

          <div className="my-6 border-t border-zinc-100" />

          {/* JD Body */}
          {loading ? (
            <div className="space-y-4">
              <div className="h-4 w-40 animate-pulse rounded bg-zinc-100" />
              <div className="space-y-2">
                <div className="h-3.5 w-full animate-pulse rounded bg-zinc-100" />
                <div className="h-3.5 w-11/12 animate-pulse rounded bg-zinc-100" />
                <div className="h-3.5 w-4/5 animate-pulse rounded bg-zinc-100" />
              </div>
              <div className="pt-2 h-4 w-48 animate-pulse rounded bg-zinc-100" />
              <div className="space-y-2">
                <div className="h-3.5 w-full animate-pulse rounded bg-zinc-100" />
                <div className="h-3.5 w-10/12 animate-pulse rounded bg-zinc-100" />
                <div className="h-3.5 w-3/4 animate-pulse rounded bg-zinc-100" />
              </div>
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50/70 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          ) : (
            <div className="space-y-6">
              {mainDesc ? (
                <section>
                  <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-zinc-900">
                    <FileText className="h-4 w-4 text-emerald-600" />
                    Mô tả công việc
                  </div>
                  <div className="whitespace-pre-line text-[13.5px] leading-relaxed text-zinc-700">
                    {mainDesc}
                  </div>
                </section>
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-6 py-10 text-center">
                  <BriefcaseBusiness className="mb-2 h-6 w-6 text-zinc-400" />
                  <p className="m-0 text-sm text-zinc-500">
                    Chưa có nội dung mô tả chi tiết cho vị trí này.
                  </p>
                </div>
              )}

              {showResp && (
                <section>
                  <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-zinc-900">
                    <ListChecks className="h-4 w-4 text-emerald-600" />
                    Trách nhiệm chính
                  </div>
                  <div className="whitespace-pre-line text-[13.5px] leading-relaxed text-zinc-700">
                    {detail?.role_responsibilities?.trim()}
                  </div>
                </section>
              )}

              {showQuals && (
                <section>
                  <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-zinc-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Yêu cầu & Kỹ năng
                  </div>
                  <div className="whitespace-pre-line text-[13.5px] leading-relaxed text-zinc-700">
                    {detail?.skills_qualifications?.trim()}
                  </div>
                </section>
              )}

              {showBenefits && (
                <section>
                  <div className="mb-2 flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-zinc-900">
                    <Gift className="h-4 w-4 text-emerald-600" />
                    Quyền lợi
                  </div>
                  <div className="whitespace-pre-line text-[13.5px] leading-relaxed text-zinc-700">
                    {detail?.benefits?.trim()}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Sticky Bottom Action Bar */}
        {footer && (
          <div className="shrink-0 border-t border-zinc-100 bg-white px-6 py-4">
            {footer(detail)}
          </div>
        )}
      </aside>
    </div>
  );
}

