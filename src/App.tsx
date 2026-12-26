import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  BriefcaseBusiness,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Download,
  Gauge,
  Plus,
  RotateCcw,
  Star,
  Trophy,
  Users,
  Video,
} from "lucide-react";
import {
  AppShell,
  PageHeader,
  ScoreBadge,
  SectionHeader,
  StatCard,
  getVietnameseDateEyebrow,
  getVietnameseGreeting,
} from "@/components/shared";
import { getUserRoleLabel } from "@/utils/uiLabels";
import { AdminTrafficHistogramCard } from "@/components/dashboard/AdminTrafficHistogramCard";
import { CompetencyBenchmarkCard } from "@/components/dashboard/CompetencyBenchmarkCard";
import { HiringPipelineCard } from "@/components/dashboard/HiringPipelineCard";
import { QualityDonutCard } from "@/components/dashboard/QualityDonutCard";
import { RecentSessionsCard } from "@/components/dashboard/RecentSessionsCard";
import {
  buildAverageCompetencies,
  buildHiringPipelineData,
  buildQualityDonutData,
  buildScoreHistogramData,
  evaluateSessions,
  fillMissingDates,
  filterSessionsByDateRange,
  getEffectiveSessionScore,
  getScoreMeta,
  toLocalIsoDate,
} from "@/utils/dashboardMetrics";
import {
  fetchSystemHealth,
  listAdminUsers,
  type SystemHealthResponse,
} from "./services/adminApi";
import { getAvatarInitials } from "@/utils/scoreMeta";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  fetchRealJobs,
  getCachedRealJobs,
  listManagedJobs,
  type DbJob,
} from "./services/jobApi";
import {
  saveInterviewSession,
  getAllSessions,
  getCachedAllSessions,
  type InterviewSession,
} from "./services/interviewApi";
import { useAuth } from "./auth/AuthContext";
import { getStaffBasePath } from "./auth/types";
import { computeAiEvaluation } from "@/utils/aiEvaluation";
export { AuthPage, Login } from "./auth/AuthPage";

export type Page =
  | "login"
  | "dashboard"
  | "start"
  | "interviews"
  | "candidates"
  | "accounts"
  | "jobs"
  | "reports"
  | "system"
  | "settings"
  | "help"
  | "analysis"
  | "device"
  | "room"
  | "processing"
  | "report";

export function Dashboard({ go }: { go: (p: Page) => void }) {
  const { user } = useAuth();
  const isHr = user?.role === "HR";
  const basePath = getStaffBasePath(user?.role);
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<InterviewSession[]>(() =>
    getCachedAllSessions(),
  );
  const [loadingSessions, setLoadingSessions] = useState<boolean>(
    () => getCachedAllSessions().length === 0,
  );
  const [jobs, setJobs] = useState<DbJob[]>(() => getCachedRealJobs());
  const [adminUserStats, setAdminUserStats] = useState<{
    total: number;
    candidates: number;
    hr: number;
  } | null>(null);
  const [systemHealth, setSystemHealth] = useState<SystemHealthResponse | null>(
    null,
  );

  // Date range, chart mode & dashboard tab controls
  const [datePreset, setDatePreset] = useState<"all" | "7d" | "30d" | "custom">(
    "all",
  );
  const [fromDate, setFromDate] = useState<string>("");
  const [toDate, setToDate] = useState<string>("");
  const [chartMode, setChartMode] = useState<"daily" | "scores">("daily");
  const [adminRightChartTab, setAdminRightChartTab] = useState<
    "quality" | "pipeline"
  >("quality");
  const [candidateListTab, setCandidateListTab] = useState<"pending" | "top">(
    isHr ? "pending" : "top",
  );

  useEffect(() => {
    listManagedJobs(150, false)
      .catch(() => fetchRealJobs())
      .then((list) => {
        if (Array.isArray(list)) setJobs(list);
      });

    getAllSessions(150)
      .then((res) => {
        if (Array.isArray(res)) {
          setSessions(res);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingSessions(false));

    if (!isHr) {
      listAdminUsers({ limit: 500 })
        .then((res) => {
          const usersList = Array.isArray(res?.users) ? res.users : [];
          const candidates = usersList.filter(
            (u) => u.role === "CANDIDATE",
          ).length;
          const hr = usersList.filter((u) => u.role === "HR").length;
          setAdminUserStats({
            total: res?.total ?? usersList.length,
            candidates,
            hr,
          });
        })
        .catch(() => {});

      fetchSystemHealth()
        .then((data) => setSystemHealth(data))
        .catch(() => {});
    }
  }, [isHr]);

  const applyPreset = (preset: "all" | "7d" | "30d") => {
    setDatePreset(preset);
    if (preset === "all") {
      setFromDate("");
      setToDate("");
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - (preset === "7d" ? 6 : 29));
    setFromDate(toLocalIsoDate(start));
    setToDate(toLocalIsoDate(end));
  };

  // Filter & evaluate sessions using typed utils
  const filteredSessions = useMemo(
    () => filterSessionsByDateRange(sessions, fromDate, toDate),
    [sessions, fromDate, toDate],
  );

  const evaluated = useMemo(
    () => evaluateSessions(filteredSessions, (s) => computeAiEvaluation(s)),
    [filteredSessions],
  );

  const candidatesCount = new Set(
    evaluated.map((x) =>
      x.session.user_id != null
        ? `user-${x.session.user_id}`
        : x.candidateName.toLowerCase(),
    ),
  ).size;

  const completedItems = useMemo(
    () => evaluated.filter((x) => x.isCompleted),
    [evaluated],
  );
  const completedCount = completedItems.length;

  const completionRate =
    evaluated.length > 0
      ? Math.round((completedCount / evaluated.length) * 100)
      : 0;

  // Strictly match KPI, Histogram, Pipeline, and Quality Donut to completed sessions (with HR override_score support)
  const scoredList = completedItems.map((x) => getEffectiveSessionScore(x));
  const avgScoreNum =
    scoredList.length > 0
      ? Math.round(
          (scoredList.reduce((a, b) => a + b, 0) / scoredList.length) * 10,
        ) / 10
      : null;
  const avgScore = avgScoreNum !== null ? avgScoreNum.toFixed(1) : "—";
  const avgScoreMeta =
    avgScoreNum !== null ? getScoreMeta(avgScoreNum) : null;
  const maxScore = scoredList.length > 0 ? Math.max(...scoredList) : "—";
  const minScore = scoredList.length > 0 ? Math.min(...scoredList) : "—";
  const passCount = scoredList.filter((s) => s >= 80).length;
  const fairCount = scoredList.filter((s) => s >= 50 && s < 80).length;
  const poorCount = scoredList.filter((s) => s < 50).length;
  const passRate =
    scoredList.length > 0
      ? Math.round((passCount / scoredList.length) * 100)
      : 0;

  // Stacked Daily Volume + Score Histogram + Quality Donut + Hiring Pipeline + Competency Benchmarks
  const dailyData = useMemo(
    () => fillMissingDates(evaluated, fromDate, toDate),
    [evaluated, fromDate, toDate],
  );
  const histogramData = useMemo(
    () => buildScoreHistogramData(evaluated),
    [evaluated],
  );
  const qualityDonut = useMemo(
    () => buildQualityDonutData(evaluated),
    [evaluated],
  );
  const pipeline = useMemo(
    () => buildHiringPipelineData(evaluated),
    [evaluated],
  );
  const benchmarkCompetencies = useMemo(
    () => buildAverageCompetencies(evaluated),
    [evaluated],
  );

  // Top 5 Highest Scoring Candidates — deduplicated by candidate (uses HR override_score if present)
  const topCandidates = useMemo(() => {
    const bestByCandidate = new Map<string, (typeof completedItems)[number]>();
    for (const item of completedItems) {
      const key =
        item.session.user_id != null
          ? `uid-${item.session.user_id}`
          : item.candidateName.trim().toLowerCase();
      const existing = bestByCandidate.get(key);
      const itemScore = getEffectiveSessionScore(item);
      const existingScore = existing ? getEffectiveSessionScore(existing) : -1;
      if (
        !existing ||
        itemScore > existingScore ||
        (itemScore === existingScore && item.timestamp > existing.timestamp)
      ) {
        bestByCandidate.set(key, item);
      }
    }
    return Array.from(bestByCandidate.values())
      .sort(
        (a, b) => getEffectiveSessionScore(b) - getEffectiveSessionScore(a),
      )
      .slice(0, 5);
  }, [completedItems]);

  const effectiveCandidateTab =
    candidateListTab === "pending" && pipeline.pending === 0
      ? "top"
      : candidateListTab;
  const displayedCandidateItems =
    effectiveCandidateTab === "pending"
      ? pipeline.needsReviewSessions.slice(0, 5)
      : topCandidates;

  const activeJobsCount = useMemo(() => {
    const uid = user?.user_id_num;
    return jobs.filter((j) => {
      const isOpen = (j.status || "active") === "active";
      if (!isOpen) return false;
      if (isHr && uid != null) {
        return j.created_by_user_id === uid;
      }
      return true;
    }).length;
  }, [jobs, isHr, user?.user_id_num]);

  const jobIdByTitle = useMemo(() => {
    const map = new Map<string, number>();
    jobs.forEach((j) => {
      const key = j.title.trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, j.id);
    });
    return map;
  }, [jobs]);

  const openSessionTarget = (item: (typeof evaluated)[number]) => {
    saveInterviewSession(item.session);
    const jid =
      typeof item.session.source_job_id === "number" &&
      item.session.source_job_id > 0
        ? item.session.source_job_id
        : jobIdByTitle.get(item.jobTitle.trim().toLowerCase());
    if (jid) {
      navigate(
        `${basePath}/jobs/${jid}?session=${encodeURIComponent(item.session.session_id)}`,
      );
      return;
    }
    navigate(`${basePath}/reports/${item.session.session_id}`);
  };

  // HR Active Jobs Board (with live pipeline counts, sorted by pending reviews desc)
  const hrJobsSummary = useMemo(() => {
    if (!isHr) return [];
    const uid = user?.user_id_num;
    const stats = new Map<
      number,
      { total: number; pending: number; shortlisted: number; interview_next: number }
    >();
    evaluated.forEach((item) => {
      const jid =
        typeof item.session.source_job_id === "number" &&
        item.session.source_job_id > 0
          ? item.session.source_job_id
          : jobIdByTitle.get(item.jobTitle.trim().toLowerCase());
      if (!jid) return;
      const cur = stats.get(jid) || {
        total: 0,
        pending: 0,
        shortlisted: 0,
        interview_next: 0,
      };
      cur.total += 1;
      const dec = item.session.review?.decision || "pending";
      const sl = Boolean(item.session.review?.shortlisted);
      if (dec === "shortlisted" || (sl && dec === "pending")) {
        cur.shortlisted += 1;
      } else if (dec === "interview_next" || dec === "hired") {
        cur.interview_next += 1;
      } else if (dec === "pending" && item.isCompleted) {
        cur.pending += 1;
      }
      stats.set(jid, cur);
    });

    const ownedOpen = jobs.filter(
      (j) =>
        (j.status || "active") === "active" &&
        (uid == null || j.created_by_user_id === uid),
    );
    const pool =
      ownedOpen.length > 0
        ? ownedOpen
        : jobs.filter((j) => (j.status || "active") === "active");

    return pool
      .map((job) => ({
        job,
        stats: stats.get(job.id) || {
          total: 0,
          pending: 0,
          shortlisted: 0,
          interview_next: 0,
        },
      }))
      .sort((a, b) => {
        if (b.stats.pending !== a.stats.pending) {
          return b.stats.pending - a.stats.pending;
        }
        return b.stats.total - a.stats.total;
      })
      .slice(0, 6);
  }, [isHr, jobs, evaluated, jobIdByTitle, user?.user_id_num]);

  // Top 5 Most Interviewed Job Positions (excluding candidate-uploaded custom JDs)
  const { topInterviewedJobs, uploadedJdSummary } = useMemo(() => {
    const isCustomUploadedJd = (title: string) => {
      const norm = title.trim().toLowerCase();
      return (
        norm === "jd ứng viên tự tải lên" ||
        norm === "uploaded jd" ||
        norm === "custom jd" ||
        norm === "vị trí phỏng vấn"
      );
    };

    const map = new Map<
      string,
      { title: string; count: number; scoreSum: number; scoredCount: number }
    >();
    const uploaded = { count: 0, scoreSum: 0, scoredCount: 0 };

    evaluated.forEach((item) => {
      const key = item.jobTitle.trim() || "Vị trí phỏng vấn";
      if (isCustomUploadedJd(key)) {
        uploaded.count += 1;
        if (item.isCompleted) {
          uploaded.scoreSum += getEffectiveSessionScore(item);
          uploaded.scoredCount += 1;
        }
        return;
      }
      const prev = map.get(key) || {
        title: key,
        count: 0,
        scoreSum: 0,
        scoredCount: 0,
      };
      prev.count += 1;
      if (item.isCompleted) {
        prev.scoreSum += getEffectiveSessionScore(item);
        prev.scoredCount += 1;
      }
      map.set(key, prev);
    });

    const ranked = Array.from(map.values())
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        const avgA = a.scoredCount > 0 ? a.scoreSum / a.scoredCount : -1;
        const avgB = b.scoredCount > 0 ? b.scoreSum / b.scoredCount : -1;
        return avgB - avgA;
      })
      .slice(0, 5);

    return { topInterviewedJobs: ranked, uploadedJdSummary: uploaded };
  }, [evaluated]);

  // Compact latest 6 rows for Dashboard overview (full search/filter lives on /admin/interviews)
  const tableRows = evaluated.slice(0, 6).map((item, idx) => {
    const s = item.session;
    const pName = item.candidateName;
    const initials = getAvatarInitials(pName, "UV");
    const role = item.jobTitle;
    const dateStr = s.created_at
      ? new Date(s.created_at).toLocaleDateString("vi-VN")
      : "Gần đây";

    return {
      id: s.session_id || String(idx),
      candidateName: pName,
      candidateInitials: initials,
      jobTitle: role,
      dateLabel: dateStr,
      timestamp: item.timestamp,
      status: item.isCompleted
        ? ("completed" as const)
        : ("processing" as const),
      statusLabel: item.isCompleted ? "Hoàn thành" : "Chưa hoàn thành",
      score: item.isCompleted ? getEffectiveSessionScore(item) : null,
      onSelect: () => {
        saveInterviewSession(s);
        navigate(`${basePath}/reports/${s.session_id}`);
      },
    };
  });

  // Real CSV Export for Admin / HR (uses effective score with HR override support)
  const handleExportCsv = () => {
    const headers = [
      "Mã phiên",
      "Ứng viên",
      "Vị trí",
      "Ngày tạo",
      "Trạng thái",
      "Điểm AI (/100)",
    ];
    const csvRows = [
      headers.join(","),
      ...evaluated.map((item) => {
        const isCompleted =
          item.session.status === "completed" ||
          item.session.current_stage === "completed";
        const dateStr = item.session.created_at
          ? new Date(item.session.created_at).toLocaleString("vi-VN")
          : "";
        return [
          `"${item.session.session_id}"`,
          `"${item.candidateName.replace(/"/g, '""')}"`,
          `"${item.jobTitle.replace(/"/g, '""')}"`,
          `"${dateStr}"`,
          `"${isCompleted ? "Hoàn thành" : "Chưa hoàn thành"}"`,
          item.isCompleted ? getEffectiveSessionScore(item) : "",
        ].join(",");
      }),
    ];
    const blob = new Blob(["\uFEFF" + csvRows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `prephire-report-${fromDate || "all"}-${toDate || "now"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasDateFilter = Boolean(fromDate || toDate);

  return (
    <AdminAppShell page="dashboard" go={go}>
      <PageHeader
        eyebrow={getVietnameseDateEyebrow()}
        title={`${getVietnameseGreeting()}, ${user?.name || getUserRoleLabel(user?.role)}`}
        description={
          isHr
            ? "Tổng hợp tin tuyển dụng đang mở và danh sách ứng viên cần sàng lọc hôm nay."
            : "Giám sát toàn sàn: tài khoản, lưu lượng phỏng vấn, chất lượng đánh giá và trạng thái hệ thống."
        }
        action={
          <div className="flex items-center gap-2.5">
            <Button variant="outline" size="lg" onClick={handleExportCsv}>
              <Download /> Xuất CSV
            </Button>
            {isHr ? (
              <Button
                variant="default"
                size="lg"
                onClick={() => navigate(`${basePath}/jobs/new`)}
              >
                <Plus /> Tạo tin tuyển dụng
              </Button>
            ) : (
              <Button
                variant="default"
                size="lg"
                onClick={() => go("system")}
              >
                <Activity /> Giám sát hệ thống
              </Button>
            )}
          </div>
        }
      />

      <div className="space-y-5">
        {/* Admin Compact Service Health Strip */}
        {!isHr && (
          <Card className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-5 py-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-800 mr-1">
                <Activity className="h-3.5 w-3.5 text-emerald-600" />
                Trạng thái dịch vụ
              </span>
              {(
                [
                  { label: "Máy chủ", status: systemHealth?.backend?.status },
                  {
                    label: "Cơ sở dữ liệu",
                    status: systemHealth?.database?.status,
                  },
                  {
                    label: "Dịch vụ AI",
                    status: systemHealth?.ai_service?.status,
                  },
                  {
                    label: "Giọng nói",
                    status: systemHealth?.stt?.status,
                  },
                ] as const
              ).map((svc) => {
                const ok = svc.status === "ok";
                const degraded = svc.status === "degraded";
                const dot = !svc.status
                  ? "bg-zinc-300"
                  : ok
                    ? "bg-emerald-500"
                    : degraded
                      ? "bg-amber-500"
                      : "bg-red-500";
                const text = !svc.status
                  ? "Đang kiểm tra"
                  : ok
                    ? "Ổn định"
                    : degraded
                      ? "Chậm"
                      : "Gián đoạn";
                return (
                  <span
                    key={svc.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11.5px] text-zinc-700"
                  >
                    <span className={`h-2 w-2 rounded-full ${dot}`} />
                    <span className="font-medium text-zinc-900">
                      {svc.label}:
                    </span>
                    <span>{text}</span>
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => go("system")}
              className="inline-flex cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-xs font-medium text-emerald-700 hover:underline"
            >
              Xem chi tiết <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </Card>
        )}
        {/* Admin Date Range & Quick Filter Bar */}
        <Card className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-zinc-800 mr-1">
              <CalendarDays className="h-4 w-4 text-emerald-600" />
              Khoảng thời gian
            </span>
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "7d", label: "7 ngày qua" },
                { id: "30d", label: "30 ngày qua" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className={
                  datePreset === p.id
                    ? "h-8 rounded-full border border-zinc-900 bg-zinc-900 px-3 text-[12px] font-medium text-white cursor-pointer transition-colors"
                    : "h-8 rounded-full border border-zinc-200 bg-white px-3 text-[12px] font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950 cursor-pointer transition-colors"
                }
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2">
              <label
                htmlFor="admin-from-date"
                className="text-[12px] font-medium text-zinc-500"
              >
                Từ
              </label>
              <input
                id="admin-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setDatePreset("custom");
                  setFromDate(e.target.value);
                }}
                className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12px] text-zinc-800 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="admin-to-date"
                className="text-[12px] font-medium text-zinc-500"
              >
                Đến
              </label>
              <input
                id="admin-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setDatePreset("custom");
                  setToDate(e.target.value);
                }}
                className="h-8 rounded-lg border border-zinc-200 bg-white px-2.5 text-[12px] text-zinc-800 focus:border-zinc-900 focus:outline-none"
              />
            </div>

            {hasDateFilter && (
              <button
                type="button"
                onClick={() => applyPreset("all")}
                title="Đặt lại bộ lọc ngày"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-[12px] font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
              </button>
            )}

            <Badge
              variant="secondary"
              className="rounded-full px-2.5 py-1 text-[11px] tabular-nums"
            >
              {evaluated.length} / {sessions.length} phiên
            </Badge>
          </div>
        </Card>

        {/* Row 1: 4 Role-Specific KPI Stat Cards (zero duplication) */}
        <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {isHr ? (
            <>
              <StatCard
                label="Tin đang tuyển"
                value={activeJobsCount}
                subtitle={`Trên tổng ${jobs.length} tin tuyển dụng`}
                icon={BriefcaseBusiness}
                onClick={() => go("jobs")}
                actionTitle="Mở danh sách tin tuyển dụng"
              />
              <StatCard
                label="Chưa đánh giá"
                value={pipeline.pending}
                subtitle={
                  pipeline.pending > 0
                    ? `${pipeline.pending} / ${pipeline.totalCompleted} phiên cần HR xem`
                    : "Đã xử lý toàn bộ hồ sơ"
                }
                badgeText={pipeline.pending > 0 ? "Cần xử lý" : "Hoàn tất"}
                badgeTone={pipeline.pending > 0 ? "warning" : "success"}
                icon={Clock3}
                onClick={() => navigate(`${basePath}/candidates?tab=pending`)}
                actionTitle="Xem hồ sơ chưa đánh giá"
              />
              <StatCard
                label="Tiềm năng"
                value={pipeline.shortlisted}
                subtitle="Ứng viên đang được giữ lại cân nhắc"
                icon={Star}
                onClick={() =>
                  navigate(`${basePath}/candidates?tab=shortlisted`)
                }
                actionTitle="Xem ứng viên tiềm năng"
              />
              <StatCard
                label="Mời vòng tiếp"
                value={pipeline.interview_next + pipeline.hired}
                subtitle={`${pipeline.rejected} chưa phù hợp`}
                badgeText={
                  scoredList.length > 0 ? `TB ${avgScore}đ` : undefined
                }
                badgeTone={avgScoreMeta?.badgeTone ?? "neutral"}
                icon={CheckCircle2}
                onClick={() =>
                  navigate(`${basePath}/candidates?tab=next_stage`)
                }
                actionTitle="Xem ứng viên mời vòng tiếp"
              />
            </>
          ) : (
            <>
              <StatCard
                label="Tài khoản hệ thống"
                value={adminUserStats ? adminUserStats.total : candidatesCount}
                subtitle={
                  adminUserStats
                    ? `${adminUserStats.candidates} ứng viên · ${adminUserStats.hr} nhà tuyển dụng`
                    : `${candidatesCount} ứng viên tham gia kỳ này`
                }
                icon={Users}
                onClick={() => go("accounts")}
                actionTitle="Quản lý tài khoản"
              />
              <StatCard
                label="Tổng phiên phỏng vấn"
                value={evaluated.length}
                subtitle={`${completedCount} hoàn thành (${completionRate}%)`}
                badgeText={
                  evaluated.length > 0
                    ? completionRate >= 70
                      ? "Ổn định"
                      : completionRate >= 40
                        ? "Trung bình"
                        : "Thấp"
                    : undefined
                }
                badgeTone={
                  completionRate >= 70
                    ? "success"
                    : completionRate >= 40
                      ? "warning"
                      : "destructive"
                }
                icon={Video}
                onClick={() => go("interviews")}
                actionTitle="Xem phiên phỏng vấn"
              />
              <StatCard
                label="Tin đang tuyển"
                value={activeJobsCount}
                subtitle={`Trên tổng ${jobs.length} tin toàn sàn`}
                icon={BriefcaseBusiness}
                onClick={() => go("jobs")}
                actionTitle="Quản lý tin tuyển dụng"
              />
              <StatCard
                label="Điểm trung bình toàn sàn"
                value={avgScore}
                subtitle={
                  scoredList.length > 0
                    ? `Cao nhất ${maxScore} · Thấp nhất ${minScore} (/100)`
                    : "Chưa có phiên hoàn thành"
                }
                badgeText={avgScoreMeta?.hrLabel}
                badgeTone={avgScoreMeta?.badgeTone ?? "neutral"}
                icon={Gauge}
                onClick={() => go("interviews")}
                actionTitle="Xem báo cáo đánh giá"
              />
            </>
          )}
        </section>

        {isHr ? (
          <>
            {/* HR Row 2: Action Queue + Active Jobs Board */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <Card className="flex h-full flex-col rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-7">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center rounded-full border border-zinc-200 bg-zinc-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setCandidateListTab("pending")}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3 py-1 text-[12px] font-medium transition-colors ${
                        effectiveCandidateTab === "pending"
                          ? "bg-white text-zinc-950 shadow-2xs"
                          : "bg-transparent text-zinc-500 hover:text-zinc-900"
                      }`}
                    >
                      <Clock3 className="h-3.5 w-3.5" />
                      Cần đánh giá ngay ({pipeline.pending})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCandidateListTab("top")}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border-0 px-3 py-1 text-[12px] font-medium transition-colors ${
                        effectiveCandidateTab === "top"
                          ? "bg-white text-zinc-950 shadow-2xs"
                          : "bg-transparent text-zinc-500 hover:text-zinc-900"
                      }`}
                    >
                      <Trophy className="h-3.5 w-3.5" />
                      Điểm cao nhất
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => go("candidates")}
                    className="inline-flex cursor-pointer items-center gap-0.5 border-0 bg-transparent p-0 text-[12px] font-medium text-zinc-500 hover:text-emerald-700"
                  >
                    Kho ứng viên <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {displayedCandidateItems.length > 0 ? (
                  <div className="divide-y divide-zinc-100">
                    {displayedCandidateItems.map((item, idx) => {
                      const initials = getAvatarInitials(
                        item.candidateName,
                        "UV",
                      );
                      const dateStr = item.session.created_at
                        ? new Date(item.session.created_at).toLocaleDateString(
                            "vi-VN",
                          )
                        : "Gần đây";
                      const effScore = getEffectiveSessionScore(item);
                      return (
                        <div
                          key={item.session.session_id}
                          onClick={() => openSessionTarget(item)}
                          className="group flex cursor-pointer items-center justify-between gap-3 py-3 transition-colors first:pt-1 last:pb-1"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="w-5 shrink-0 text-[12px] font-bold text-zinc-400 tabular-nums">
                              #{idx + 1}
                            </span>
                            <Avatar className="h-8 w-8 shrink-0">
                              <AvatarFallback className="bg-zinc-900 text-[11px] font-semibold text-white">
                                {initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold text-zinc-950 transition-colors group-hover:text-emerald-700">
                                {item.candidateName}
                              </div>
                              <div className="truncate text-[12px] text-zinc-500">
                                {item.jobTitle} · {dateStr}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <ScoreBadge score={effScore} mode="pill" />
                            <ChevronRight className="h-4 w-4 text-zinc-300 transition-colors group-hover:text-zinc-700" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex min-h-[180px] flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 text-[13px] text-zinc-500">
                    {effectiveCandidateTab === "pending"
                      ? "Tất cả hồ sơ hoàn thành đã được đánh giá."
                      : "Chưa có ứng viên nào hoàn thành trong khoảng thời gian này."}
                  </div>
                )}
              </Card>

              <Card className="flex h-full flex-col rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-5">
                <SectionHeader
                  title="Tin tuyển dụng đang mở"
                  icon={BriefcaseBusiness}
                  iconClassName="text-emerald-600"
                  actionLabel="Xem tất cả"
                  onAction={() => go("jobs")}
                />
                {hrJobsSummary.length > 0 ? (
                  <div className="divide-y divide-zinc-100">
                    {hrJobsSummary.map(({ job, stats }) => (
                      <button
                        key={job.id}
                        type="button"
                        onClick={() => navigate(`${basePath}/jobs/${job.id}`)}
                        className="group flex w-full cursor-pointer items-center justify-between gap-3 border-0 bg-transparent px-0 py-3 text-left transition-colors first:pt-1 last:pb-1"
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className="truncate text-[13.5px] font-semibold text-zinc-950 transition-colors group-hover:text-emerald-700"
                            title={job.title}
                          >
                            {job.title}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                            <span className="tabular-nums">
                              {stats.total} ứng viên
                            </span>
                            {stats.pending > 0 && (
                              <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700 tabular-nums">
                                {stats.pending} chưa đánh giá
                              </span>
                            )}
                            {stats.shortlisted > 0 && (
                              <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800 tabular-nums">
                                {stats.shortlisted} tiềm năng
                              </span>
                            )}
                            {stats.interview_next > 0 && (
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 tabular-nums">
                                {stats.interview_next} mời vòng tiếp
                              </span>
                            )}
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition-colors group-hover:text-zinc-700" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex min-h-[180px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 p-4 text-center text-[13px] text-zinc-500">
                    <p className="m-0">Chưa có tin tuyển dụng đang mở.</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3 rounded-full"
                      onClick={() => navigate(`${basePath}/jobs/new`)}
                    >
                      <Plus className="h-3.5 w-3.5" /> Tạo tin đầu tiên
                    </Button>
                  </div>
                )}
              </Card>
            </section>

            {/* HR Row 3: Supporting Analytics */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <HiringPipelineCard
                  badgeLabel={hasDateFilter ? "Theo bộ lọc" : "Toàn thời gian"}
                  data={pipeline}
                  loading={loadingSessions}
                  onSelectStage={() => go("candidates")}
                />
              </div>
              <div className="lg:col-span-7">
                <CompetencyBenchmarkCard
                  items={benchmarkCompetencies}
                  loading={loadingSessions}
                />
              </div>
            </section>
          </>
        ) : (
          <>
            {/* Admin Row 2: Daily Volume / Score Histogram + Quality / Pipeline Toggle */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <AdminTrafficHistogramCard
                  mode={chartMode}
                  onModeChange={setChartMode}
                  dailyData={dailyData}
                  histogramData={histogramData}
                  loading={loadingSessions}
                  onSelectDate={(iso) => {
                    setDatePreset("custom");
                    setFromDate(iso);
                    setToDate(iso);
                  }}
                  summaryStats={
                    chartMode === "daily"
                      ? [
                          {
                            label: "Cao nhất / ngày",
                            value:
                              dailyData.length > 0
                                ? Math.max(...dailyData.map((d) => d.total))
                                : 0,
                          },
                          { label: "Hoàn thành", value: completedCount },
                          {
                            label: "Chưa xong",
                            value: Math.max(
                              0,
                              evaluated.length - completedCount,
                            ),
                          },
                        ]
                      : [
                          { label: "Đạt (≥ 80đ)", value: passCount },
                          { label: "Cần xem xét", value: fairCount },
                          { label: "Chưa đạt (< 50đ)", value: poorCount },
                        ]
                  }
                />
              </div>
              <div className="flex flex-col gap-3 lg:col-span-5">
                <div className="flex h-full flex-col">
                  <div className="mb-2 flex justify-end">
                    <div className="inline-flex items-center rounded-full border border-zinc-200 bg-white p-0.5">
                      {(
                        [
                          { id: "quality", label: "Chất lượng" },
                          { id: "pipeline", label: "Phễu tuyển dụng" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAdminRightChartTab(opt.id)}
                          className={`cursor-pointer rounded-full border-0 px-3 py-1 text-[11.5px] font-medium transition-colors ${
                            adminRightChartTab === opt.id
                              ? "bg-zinc-900 text-white"
                              : "bg-transparent text-zinc-500 hover:text-zinc-900"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex-1">
                    {adminRightChartTab === "quality" ? (
                      <QualityDonutCard
                        title="Phân bổ chất lượng"
                        badgeLabel={
                          hasDateFilter ? "Theo bộ lọc" : "Toàn thời gian"
                        }
                        totalScored={qualityDonut.totalScored}
                        segments={qualityDonut.segments}
                        loading={loadingSessions}
                      />
                    ) : (
                      <HiringPipelineCard
                        badgeLabel={
                          hasDateFilter ? "Theo bộ lọc" : "Toàn thời gian"
                        }
                        data={pipeline}
                        loading={loadingSessions}
                        onSelectStage={() => go("interviews")}
                      />
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Admin Row 3: 5-Competency Benchmark + Job Effectiveness */}
            <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <CompetencyBenchmarkCard
                  items={benchmarkCompetencies}
                  loading={loadingSessions}
                />
              </div>
              <Card className="flex h-full flex-col rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-5">
                <SectionHeader
                  title="Hiệu quả vị trí tuyển dụng"
                  icon={BriefcaseBusiness}
                  iconClassName="text-emerald-600"
                  actionLabel={`${activeJobsCount} đang mở`}
                  onAction={() => go("jobs")}
                />

                {topInterviewedJobs.length > 0 ? (
                  <div className="divide-y divide-zinc-100">
                    {topInterviewedJobs.map((job, idx) => {
                      const jobAvg =
                        job.scoredCount > 0
                          ? Math.round(job.scoreSum / job.scoredCount)
                          : null;
                      const mappedJobId = jobIdByTitle.get(
                        job.title.trim().toLowerCase(),
                      );
                      return (
                        <button
                          key={job.title}
                          type="button"
                          onClick={() =>
                            navigate(
                              mappedJobId
                                ? `${basePath}/jobs/${mappedJobId}`
                                : `${basePath}/interviews?q=${encodeURIComponent(job.title)}`,
                            )
                          }
                          className="group flex w-full cursor-pointer items-center justify-between gap-2 border-0 bg-transparent px-0 py-3 text-left transition-colors first:pt-1 last:pb-1"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-2.5">
                            <span className="w-4 shrink-0 text-[11px] font-bold text-zinc-400 tabular-nums">
                              #{idx + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div
                                className="truncate text-[13px] font-semibold text-zinc-950 transition-colors group-hover:text-emerald-700"
                                title={job.title}
                              >
                                {job.title}
                              </div>
                              <div className="text-[11.5px] text-zinc-500 tabular-nums">
                                {job.count} phiên phỏng vấn
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            {jobAvg !== null && (
                              <ScoreBadge score={jobAvg} mode="pill" />
                            )}
                            <ChevronRight className="h-3.5 w-3.5 text-zinc-300 transition-colors group-hover:text-zinc-700" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex min-h-[150px] flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 p-4 text-center text-[13px] text-zinc-500">
                    Chưa có phiên phỏng vấn theo vị trí trong kỳ này.
                  </div>
                )}

                {uploadedJdSummary.count > 0 && (
                  <div className="mt-auto pt-3">
                    <div className="border-t border-zinc-100 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(
                            `${basePath}/interviews?q=${encodeURIComponent("JD ứng viên tự tải lên")}`,
                          )
                        }
                        className="group flex w-full cursor-pointer items-center justify-between gap-2 border-0 bg-transparent p-0 text-left text-[12px] text-zinc-500 transition-colors hover:text-zinc-900"
                      >
                        <span className="truncate">
                          <strong className="font-semibold text-zinc-700 tabular-nums">
                            {uploadedJdSummary.count} phiên
                          </strong>{" "}
                          từ mô tả tự tải lên
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-0.5 font-medium text-zinc-500 transition-colors group-hover:text-emerald-600">
                          Xem <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </Card>
            </section>

            {/* Admin Row 4: Recent Sessions across entire platform */}
            <RecentSessionsCard
              title="Phiên phỏng vấn gần đây toàn hệ thống"
              rows={tableRows}
              showCandidateColumn
              showSearch={false}
              enableSort={false}
              enableStatusFilter={false}
              onViewAll={() => go("interviews")}
              emptyMessage="Không có phiên phỏng vấn nào trong khoảng thời gian đã chọn."
            />
          </>
        )}
      </div>
    </AdminAppShell>
  );
}

function AdminAppShell({
  page,
  go,
  children,
}: {
  page: Page;
  go: (p: Page) => void;
  children: React.ReactNode;
}) {
  return (
    <AppShell role="admin" activeKey={page} onNavigate={(p) => go(p as Page)}>
      {children}
    </AppShell>
  );
}
