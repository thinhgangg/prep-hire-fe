import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Banknote,
  BriefcaseBusiness,
  Building2,
  Clock,
  Eye,
  FileText,
  HelpCircle,
  MapPin,
  Pencil,
  Repeat,
  ShieldAlert,
  Star,
  Users,
} from "lucide-react";
import type { Page } from "@/App";
import { useAuth } from "@/auth/AuthContext";
import { getStaffBasePath } from "@/auth/types";
import { ReportContent } from "@/components/report/ReportContent";
import {
  AppShell,
  ScoreBadge,
  SearchInput,
  StatusBadge,
} from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import type { InterviewReview } from "@/services/interviewApi";
import {
  fetchJobDetail,
  fetchJobReport,
  updateManagedJob,
  type JobDetail,
  type JobReportResponse,
  type JobReportSessionRow,
} from "@/services/jobApi";
import { getAvatarInitials } from "@/utils/scoreMeta";
import {
  formatFriendlyError,
  getEmploymentTypeLabel,
  getHrDecisionLabel,
  getHrDecisionTone,
  getJobLevelLabel,
  getSessionStatusLabel,
  matchesVietnameseSearch,
} from "@/utils/uiLabels";

type Props = { go: (page: Page) => void };
type WorkspaceTab = "candidates" | "details";
type DecisionFilter =
  | "all"
  | "pending"
  | "shortlisted"
  | "interview_next"
  | "hired"
  | "rejected";
type SortOption = "score_desc" | "recent";

function formatSalary(
  min?: number | null,
  max?: number | null,
  currency?: string | null,
): string | null {
  if (min == null && max == null) return null;
  const unit = currency || "VND";
  const fmt = (n: number) =>
    unit.toUpperCase() === "VND"
      ? `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)} triệu`
      : n.toLocaleString("en-US");
  if (min != null && max != null) return `${fmt(min)} – ${fmt(max)} ${unit}`;
  if (min != null) return `Từ ${fmt(min)} ${unit}`;
  return `Đến ${fmt(max as number)} ${unit}`;
}

export function JobWorkspacePage({ go }: Props) {
  const { id } = useParams();
  const jobId = Number(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const basePath = getStaffBasePath(user?.role);
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get("tab");
  const workspaceTab: WorkspaceTab =
    rawTab === "details" ? "details" : "candidates";
  const rawStatus = searchParams.get("status") || "all";
  const statusFilter: DecisionFilter =
    rawStatus === "pending" ||
    rawStatus === "shortlisted" ||
    rawStatus === "interview_next" ||
    rawStatus === "hired" ||
    rawStatus === "rejected"
      ? rawStatus
      : "all";
  const urlSessionId = searchParams.get("session") || "";

  const [detail, setDetail] = useState<JobDetail | null>(null);
  const [report, setReport] = useState<JobReportResponse | null>(null);
  const [sessions, setSessions] = useState<JobReportSessionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("score_desc");
  const [selectedSessionId, setSelectedSessionId] =
    useState<string>(urlSessionId);
  const [togglingStatus, setTogglingStatus] = useState(false);

  const updateParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([k, v]) => {
      if (!v || v === "all") next.delete(k);
      else next.set(k, v);
    });
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (!Number.isFinite(jobId) || jobId <= 0) {
      setError("Mã tin tuyển dụng không hợp lệ.");
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);

    Promise.all([
      fetchJobDetail(jobId).catch(() => null),
      fetchJobReport(jobId),
    ])
      .then(([det, rep]) => {
        if (!mounted) return;
        setDetail(det);
        setReport(rep);
        setSessions(rep.sessions || []);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(
          formatFriendlyError(err, "Không thể tải dữ liệu tin tuyển dụng này."),
        );
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [jobId]);

  useEffect(() => {
    if (urlSessionId && urlSessionId !== selectedSessionId) {
      setSelectedSessionId(urlSessionId);
    }
  }, [urlSessionId]);

  const canManage =
    user?.role === "ADMIN" ||
    (user?.role === "HR" &&
      detail?.created_by_user_id != null &&
      detail.created_by_user_id === user.user_id_num);

  const counts = useMemo(() => {
    let pending = 0;
    let shortlisted = 0;
    let interview_next = 0;
    let hired = 0;
    let rejected = 0;
    sessions.forEach((row) => {
      if (
        row.decision === "shortlisted" ||
        (row.shortlisted && row.decision === "pending")
      ) {
        shortlisted += 1;
      } else if (row.decision === "interview_next") {
        interview_next += 1;
      } else if (row.decision === "hired") {
        hired += 1;
      } else if (row.decision === "rejected") {
        rejected += 1;
      } else {
        pending += 1;
      }
    });
    return {
      all: sessions.length,
      pending,
      shortlisted,
      interview_next,
      hired,
      rejected,
    };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = search.trim();
    const list = sessions.filter((row) => {
      if (statusFilter === "shortlisted") {
        if (
          !(
            row.decision === "shortlisted" ||
            (row.shortlisted && row.decision === "pending")
          )
        ) {
          return false;
        }
      } else if (statusFilter === "pending") {
        if (!(row.decision === "pending" && !row.shortlisted)) return false;
      } else if (statusFilter !== "all" && row.decision !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        matchesVietnameseSearch(row.candidate_name, q) ||
        matchesVietnameseSearch(row.candidate_email, q)
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "recent") {
        const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
        const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return tb - ta;
      }
      const sa = a.effective_score ?? -1;
      const sb = b.effective_score ?? -1;
      if (sb !== sa) return sb - sa;
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return tb - ta;
    });
  }, [sessions, statusFilter, search, sortBy]);

  useEffect(() => {
    if (filteredSessions.length === 0) return;
    const stillVisible = filteredSessions.some(
      (r) => r.session_id === selectedSessionId,
    );
    if (!stillVisible) {
      const firstId = filteredSessions[0].session_id;
      setSelectedSessionId(firstId);
    }
  }, [filteredSessions, selectedSessionId]);

  const selectedIndex = filteredSessions.findIndex(
    (r) => r.session_id === selectedSessionId,
  );
  const selectedRow =
    selectedIndex >= 0 ? filteredSessions[selectedIndex] : null;
  const nextRow =
    selectedIndex >= 0 && selectedIndex < filteredSessions.length - 1
      ? filteredSessions[selectedIndex + 1]
      : null;

  const handleSelectRow = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    updateParams({ session: sessionId });
  };

  const handleReviewUpdated = (updated: InterviewReview) => {
    setSessions((prev) =>
      prev.map((row) => {
        if (row.session_id !== updated.session_id) return row;
        const nextOverride = updated.override_score ?? null;
        return {
          ...row,
          decision: updated.decision,
          shortlisted: Boolean(updated.shortlisted),
          override_score: nextOverride,
          effective_score:
            nextOverride != null ? nextOverride : (row.ai_score ?? null),
        };
      }),
    );
  };

  const handleToggleJobStatus = async () => {
    if (!detail || !canManage || togglingStatus) return;
    const nextStatus = detail.status === "closed" ? "active" : "closed";
    setTogglingStatus(true);
    try {
      await updateManagedJob(jobId, { status: nextStatus });
      setDetail((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      setReport((prev) => (prev ? { ...prev, status: nextStatus } : prev));
      toast.success(
        nextStatus === "closed"
          ? "Đã đóng tin tuyển dụng."
          : "Đã mở lại tin tuyển dụng.",
      );
    } catch (err: unknown) {
      toast.error(
        formatFriendlyError(
          err,
          "Không thể cập nhật trạng thái tin tuyển dụng.",
        ),
      );
    } finally {
      setTogglingStatus(false);
    }
  };

  const title = detail?.title || report?.title || "Không gian tin tuyển dụng";
  const companyName = detail?.company_name || report?.company_name || "";
  const isClosed = (detail?.status || report?.status) === "closed";
  const salaryLabel = formatSalary(
    detail?.salary_min,
    detail?.salary_max,
    detail?.currency,
  );

  const filterChips: {
    key: DecisionFilter;
    label: string;
    count: number;
    activeClass: string;
    inactiveClass: string;
    star?: boolean;
  }[] = [
    {
      key: "all",
      label: "Tất cả",
      count: counts.all,
      activeClass: "border-zinc-900 bg-zinc-900 text-white",
      inactiveClass: "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
    },
    {
      key: "pending",
      label: getHrDecisionLabel("pending"),
      count: counts.pending,
      activeClass: "border-zinc-600 bg-zinc-100 text-zinc-900",
      inactiveClass: "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50",
    },
    {
      key: "shortlisted",
      label: getHrDecisionLabel("shortlisted"),
      count: counts.shortlisted,
      activeClass: "border-amber-500 bg-amber-50 text-amber-800",
      inactiveClass:
        "border-zinc-200 bg-white text-zinc-700 hover:bg-amber-50/70 hover:text-amber-800",
      star: true,
    },
    {
      key: "interview_next",
      label: getHrDecisionLabel("interview_next"),
      count: counts.interview_next,
      activeClass: "border-emerald-600 bg-emerald-50 text-emerald-800",
      inactiveClass:
        "border-zinc-200 bg-white text-zinc-700 hover:bg-emerald-50/70 hover:text-emerald-800",
    },
    ...(counts.hired > 0
      ? [
          {
            key: "hired" as const,
            label: getHrDecisionLabel("hired"),
            count: counts.hired,
            activeClass: "border-emerald-700 bg-emerald-100 text-emerald-900",
            inactiveClass:
              "border-zinc-200 bg-white text-zinc-700 hover:bg-emerald-50/70",
          },
        ]
      : []),
    {
      key: "rejected",
      label: getHrDecisionLabel("rejected"),
      count: counts.rejected,
      activeClass: "border-red-500 bg-red-50 text-red-700",
      inactiveClass:
        "border-zinc-200 bg-white text-zinc-700 hover:bg-red-50/70 hover:text-red-700",
    },
  ];

  return (
    <AppShell role="admin" activeKey="jobs" onNavigate={(k) => go(k as Page)}>
      <div className="space-y-5">
        {/* Top Workspace Header */}
        <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-2">
            <button
              type="button"
              onClick={() => navigate(`${basePath}/jobs`)}
              className="inline-flex cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Quay lại Tin tuyển dụng
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="m-0 text-2xl font-bold tracking-tight text-zinc-950">
                {title}
              </h1>
              {!loading && !error && (
                <StatusBadge status={isClosed ? "closed" : "open"} />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              {companyName && (
                <span className="inline-flex items-center gap-1 font-medium text-zinc-700">
                  <Building2 className="h-3.5 w-3.5 text-zinc-400" />
                  {companyName}
                </span>
              )}
              {detail?.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-zinc-400" />
                  {detail.location}
                </span>
              )}
              {detail?.level && (
                <span className="inline-flex items-center gap-1">
                  <BriefcaseBusiness className="h-3.5 w-3.5 text-zinc-400" />
                  {getJobLevelLabel(detail.level)}
                </span>
              )}
              {report?.avg_score != null && (
                <span className="tabular-nums text-zinc-600">
                  Điểm TB: <b className="text-zinc-900">{report.avg_score}</b>
                  /100
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {canManage && !loading && !error && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={togglingStatus}
                  onClick={handleToggleJobStatus}
                >
                  {isClosed ? "Mở lại tin" : "Đóng tin"}
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  onClick={() => navigate(`${basePath}/jobs/${jobId}/edit`)}
                >
                  <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa tin
                </Button>
              </>
            )}
          </div>
        </div>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loading ? (
          <Card className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
            Đang tải không gian tin tuyển dụng...
          </Card>
        ) : !error ? (
          <>
            <Tabs
              value={workspaceTab}
              onValueChange={(v) =>
                updateParams({ tab: v === "details" ? "details" : null })
              }
            >
              <TabsList className="h-10 border border-zinc-200 bg-white p-1">
                <TabsTrigger value="candidates" className="gap-1.5 px-4">
                  <Users className="h-3.5 w-3.5" />
                  Ứng viên ({sessions.length})
                </TabsTrigger>
                <TabsTrigger value="details" className="gap-1.5 px-4">
                  <FileText className="h-3.5 w-3.5" />
                  Mô tả & Cấu hình phỏng vấn
                </TabsTrigger>
              </TabsList>
            </Tabs>

            {workspaceTab === "candidates" ? (
              <div className="space-y-4">
                {/* Filter Bar */}
                <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-3.5 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex flex-wrap gap-1.5">
                    {filterChips.map((chip) => {
                      const isActive = statusFilter === chip.key;
                      return (
                        <button
                          key={chip.key}
                          type="button"
                          onClick={() =>
                            updateParams({ status: chip.key, session: null })
                          }
                          className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                            isActive ? chip.activeClass : chip.inactiveClass
                          }`}
                        >
                          {chip.star && (
                            <Star
                              className={`h-3 w-3 shrink-0 ${
                                isActive
                                  ? "fill-amber-500 text-amber-500"
                                  : "text-amber-500"
                              }`}
                            />
                          )}
                          <span>{chip.label}</span>
                          <span className="tabular-nums opacity-80">
                            ({chip.count})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <SearchInput
                      placeholder="Tìm ứng viên..."
                      value={search}
                      onChange={setSearch}
                      size="sm"
                      surface="muted"
                      className="w-full sm:w-52"
                    />
                    <Select
                      value={sortBy}
                      onValueChange={(v) => setSortBy(v as SortOption)}
                    >
                      <SelectTrigger className="h-9 w-36 rounded-full bg-white text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="score_desc">
                          Điểm cao nhất
                        </SelectItem>
                        <SelectItem value="recent">Mới nhất</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* 2-Column Split View */}
                {sessions.length === 0 ? (
                  <Card className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-200 bg-white px-6 py-16 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-400">
                      <Users className="h-5 w-5" />
                    </div>
                    <h3 className="m-0 text-[15px] font-semibold text-zinc-900">
                      Chưa có ứng viên nào phỏng vấn cho vị trí này
                    </h3>
                    <p className="m-0 mt-1.5 max-w-md text-[13px] text-zinc-500">
                      Khi ứng viên hoàn thành phiên phỏng vấn AI, hồ sơ và báo
                      cáo đánh giá sẽ tự động xuất hiện tại đây để bạn sàng lọc.
                    </p>
                  </Card>
                ) : filteredSessions.length === 0 ? (
                  <Card className="rounded-2xl border border-dashed border-zinc-200 bg-white px-6 py-12 text-center text-sm text-zinc-500">
                    <p className="m-0">
                      Không có ứng viên nào khớp với bộ lọc hiện tại.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3 rounded-full"
                      onClick={() => {
                        setSearch("");
                        updateParams({ status: null, session: null });
                      }}
                    >
                      Xem tất cả ứng viên
                    </Button>
                  </Card>
                ) : (
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
                    {/* Left Master List */}
                    <Card className="overflow-hidden rounded-2xl border border-zinc-200 bg-white lg:sticky lg:top-4 lg:col-span-4 lg:max-h-[calc(100vh-120px)] lg:overflow-y-auto">
                      <div className="border-b border-zinc-100 bg-zinc-50/70 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        Danh sách ({filteredSessions.length})
                      </div>
                      <div className="divide-y divide-zinc-100">
                        {filteredSessions.map((row) => {
                          const isSelected =
                            row.session_id === selectedSessionId;
                          const name = row.candidate_name || "Ứng viên";
                          const dateStr = row.created_at
                            ? new Date(row.created_at).toLocaleDateString(
                                "vi-VN",
                              )
                            : "";
                          const lowIntegrity =
                            row.integrity_score != null &&
                            row.integrity_score < 80;

                          return (
                            <button
                              key={row.session_id}
                              type="button"
                              onClick={() => handleSelectRow(row.session_id)}
                              className={`block w-full cursor-pointer border-0 border-l-2 px-4 py-3.5 text-left transition-colors ${
                                isSelected
                                  ? "border-l-emerald-600 bg-emerald-50/50"
                                  : "border-l-transparent bg-white hover:bg-zinc-50"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2.5">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <Avatar className="h-9 w-9 shrink-0">
                                    <AvatarFallback
                                      className={`text-[11px] font-semibold ${
                                        isSelected
                                          ? "bg-emerald-700 text-white"
                                          : "bg-zinc-900 text-white"
                                      }`}
                                    >
                                      {getAvatarInitials(name, "UV")}
                                    </AvatarFallback>
                                  </Avatar>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="truncate text-[13.5px] font-semibold text-zinc-950">
                                        {name}
                                      </span>
                                      {row.shortlisted && (
                                        <Star className="h-3 w-3 shrink-0 fill-amber-500 text-amber-500" />
                                      )}
                                    </div>
                                    <div className="truncate text-[11.5px] text-zinc-500">
                                      {row.candidate_email ||
                                        getSessionStatusLabel(row.status)}
                                    </div>
                                  </div>
                                </div>
                                {row.effective_score != null ? (
                                  <ScoreBadge
                                    score={Math.round(row.effective_score)}
                                    mode="pill"
                                  />
                                ) : (
                                  <span className="text-xs font-medium text-zinc-400">
                                    —
                                  </span>
                                )}
                              </div>

                              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pl-[46px]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge
                                    variant={getHrDecisionTone(row.decision)}
                                    className="rounded-full text-[10.5px]"
                                  >
                                    {getHrDecisionLabel(row.decision)}
                                  </Badge>
                                  {lowIntegrity && (
                                    <span
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-700 tabular-nums"
                                      title="Độ tập trung hình ảnh thấp"
                                    >
                                      <ShieldAlert className="h-3 w-3" />
                                      {Math.round(row.integrity_score!)}%
                                    </span>
                                  )}
                                </div>
                                {dateStr && (
                                  <span className="text-[11px] text-zinc-400 tabular-nums">
                                    {dateStr}
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </Card>

                    {/* Right Detail Review Pane */}
                    <div className="min-w-0 lg:col-span-8">
                      {selectedRow ? (
                        <ReportContent
                          key={selectedRow.session_id}
                          sessionId={selectedRow.session_id}
                          embedded
                          fullReportPath={`${basePath}/reports/${selectedRow.session_id}`}
                          onReviewUpdated={handleReviewUpdated}
                          onNextCandidate={
                            nextRow
                              ? () => handleSelectRow(nextRow.session_id)
                              : undefined
                          }
                        />
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Tab 2: Job Description & Interview Config */
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <div className="space-y-5 lg:col-span-8">
                  <Card className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6">
                    <div>
                      <h2 className="m-0 text-base font-bold text-zinc-950">
                        Mô tả công việc
                      </h2>
                      <p className="m-0 mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                        {detail?.job_description ||
                          "Chưa có mô tả chi tiết cho vị trí này."}
                      </p>
                    </div>

                    {detail?.role_responsibilities && (
                      <div className="border-t border-zinc-100 pt-4">
                        <h3 className="m-0 text-sm font-semibold text-zinc-950">
                          Trách nhiệm chính
                        </h3>
                        <p className="m-0 mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                          {detail.role_responsibilities}
                        </p>
                      </div>
                    )}

                    {detail?.skills_qualifications && (
                      <div className="border-t border-zinc-100 pt-4">
                        <h3 className="m-0 text-sm font-semibold text-zinc-950">
                          Yêu cầu & Kỹ năng
                        </h3>
                        <p className="m-0 mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                          {detail.skills_qualifications}
                        </p>
                      </div>
                    )}

                    {detail?.benefits && (
                      <div className="border-t border-zinc-100 pt-4">
                        <h3 className="m-0 text-sm font-semibold text-zinc-950">
                          Quyền lợi
                        </h3>
                        <p className="m-0 mt-2 whitespace-pre-line text-sm leading-relaxed text-zinc-700">
                          {detail.benefits}
                        </p>
                      </div>
                    )}

                    {detail?.job_requirements &&
                      detail.job_requirements.length > 0 && (
                        <div className="border-t border-zinc-100 pt-4">
                          <h3 className="m-0 mb-2.5 text-sm font-semibold text-zinc-950">
                            Kỹ năng trọng tâm
                          </h3>
                          <div className="flex flex-wrap gap-2">
                            {detail.job_requirements.map((skill) => (
                              <Badge
                                key={skill}
                                variant="secondary"
                                className="rounded-full text-xs"
                              >
                                {skill}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                  </Card>
                </div>

                <div className="space-y-5 lg:col-span-4">
                  <Card className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6">
                    <h2 className="m-0 mb-2 text-base font-bold text-zinc-950">
                      Cấu hình phỏng vấn AI
                    </h2>
                    <dl className="m-0 space-y-3 text-sm">
                      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                        <dt className="inline-flex items-center gap-1.5 text-zinc-500">
                          <HelpCircle className="h-4 w-4 text-zinc-400" />
                          Số câu hỏi
                        </dt>
                        <dd className="m-0 font-semibold text-zinc-950 tabular-nums">
                          {detail?.interview_max_questions ?? 8} câu
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                        <dt className="inline-flex items-center gap-1.5 text-zinc-500">
                          <Clock className="h-4 w-4 text-zinc-400" />
                          Thời lượng / câu
                        </dt>
                        <dd className="m-0 font-semibold text-zinc-950 tabular-nums">
                          {detail?.interview_time_limit_sec ?? 120} giây
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                        <dt className="inline-flex items-center gap-1.5 text-zinc-500">
                          <Eye className="h-4 w-4 text-zinc-400" />
                          Giám sát hướng nhìn
                        </dt>
                        <dd className="m-0">
                          <Badge
                            variant={
                              detail?.gaze_tracking_enabled !== false
                                ? "success"
                                : "secondary"
                            }
                            className="rounded-full text-[11px]"
                          >
                            {detail?.gaze_tracking_enabled !== false
                              ? "Đang bật"
                              : "Tắt"}
                          </Badge>
                        </dd>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                        <dt className="inline-flex items-center gap-1.5 text-zinc-500">
                          <Repeat className="h-4 w-4 text-zinc-400" />
                          Lượt thi tối đa
                        </dt>
                        <dd className="m-0 font-semibold text-zinc-950">
                          {(detail?.max_attempts ?? 0) > 0
                            ? `${detail?.max_attempts} lượt`
                            : "Không giới hạn"}
                        </dd>
                      </div>
                      {detail?.employment_type && (
                        <div className="flex items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
                          <dt className="text-zinc-500">Hình thức</dt>
                          <dd className="m-0 font-medium text-zinc-900">
                            {getEmploymentTypeLabel(detail.employment_type)}
                          </dd>
                        </div>
                      )}
                      {salaryLabel && (
                        <div className="flex items-center justify-between gap-2">
                          <dt className="inline-flex items-center gap-1.5 text-zinc-500">
                            <Banknote className="h-4 w-4 text-zinc-400" />
                            Mức lương
                          </dt>
                          <dd className="m-0 font-semibold text-emerald-700">
                            {salaryLabel}
                          </dd>
                        </div>
                      )}
                    </dl>
                    {canManage && (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full gap-1.5"
                        onClick={() =>
                          navigate(`${basePath}/jobs/${jobId}/edit`)
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa cấu hình
                      </Button>
                    )}
                  </Card>
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
