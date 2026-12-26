import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  MapPin,
  Pencil,
  Plus,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import type { Page } from "@/App";
import { useAuth } from "@/auth/AuthContext";
import { getStaffBasePath } from "@/auth/types";
import {
  AppShell,
  ConfirmDialog,
  FilterToolbar,
  PageHeader,
  SearchInput,
  StatusBadge,
} from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import {
  getAllSessions,
  getCachedAllSessions,
  getSessionJobTitle,
  type InterviewSession,
} from "@/services/interviewApi";
import {
  deleteManagedJob,
  fetchRealJobs,
  getCachedRealJobs,
  listManagedJobs,
  updateManagedJob,
  type DbJob,
} from "@/services/jobApi";
import { isSessionCompleted } from "@/utils/dashboardMetrics";
import {
  formatFriendlyError,
  getJobLevelLabel,
  matchesVietnameseSearch,
} from "@/utils/uiLabels";

type Props = { go: (page: Page) => void };

type JobCandidateStats = {
  total: number;
  pending: number;
  shortlisted: number;
  interview_next: number;
};

const EMPTY_STATS: JobCandidateStats = {
  total: 0,
  pending: 0,
  shortlisted: 0,
  interview_next: 0,
};

export function JobsPage({ go }: Props) {
  const { user } = useAuth();
  const basePath = getStaffBasePath(user?.role);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [jobList, setJobList] = useState<DbJob[]>(() => getCachedRealJobs());
  const [sessions, setSessions] = useState<InterviewSession[]>(() =>
    getCachedAllSessions(),
  );
  const [loading, setLoading] = useState(
    () => getCachedRealJobs().length === 0,
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "closed">(
    "all",
  );
  const [hrScopeTab, setHrScopeTab] = useState<"mine" | "all">("mine");
  const [deleteTarget, setDeleteTarget] = useState<DbJob | null>(null);
  const [deleting, setDeleting] = useState(false);

  const currentPage = Math.max(
    1,
    parseInt(searchParams.get("page") || "1", 10) || 1,
  );
  const setCurrentPage = (page: number) => {
    const next = new URLSearchParams(searchParams);
    if (page <= 1) next.delete("page");
    else next.set("page", String(page));
    setSearchParams(next, { replace: false });
  };
  const pageSize = 9;

  useEffect(() => {
    let mounted = true;
    const loadJobs = listManagedJobs(150, false)
      .catch(() => fetchRealJobs(true))
      .then((list) => {
        if (mounted && Array.isArray(list)) setJobList(list);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    const loadSessions = getAllSessions(200)
      .then((list) => {
        if (mounted && Array.isArray(list)) setSessions(list);
      })
      .catch(() => {});

    void Promise.all([loadJobs, loadSessions]);
    return () => {
      mounted = false;
    };
  }, []);

  const statsByJobId = useMemo(() => {
    const idMap = new Map<number, JobCandidateStats>();
    const titleToJobId = new Map<string, number>();
    jobList.forEach((j) => {
      const key = j.title.trim().toLowerCase();
      if (key && !titleToJobId.has(key)) titleToJobId.set(key, j.id);
    });

    sessions.forEach((s) => {
      const jid =
        typeof s.source_job_id === "number" && s.source_job_id > 0
          ? s.source_job_id
          : titleToJobId.get(getSessionJobTitle(s).trim().toLowerCase());
      if (!jid) return;

      const cur = idMap.get(jid) || { ...EMPTY_STATS };
      cur.total += 1;
      const decision = s.review?.decision || "pending";
      const isShortlisted = Boolean(s.review?.shortlisted);
      if (decision === "shortlisted" || (isShortlisted && decision === "pending")) {
        cur.shortlisted += 1;
      } else if (decision === "interview_next" || decision === "hired") {
        cur.interview_next += 1;
      } else if (decision === "pending" && isSessionCompleted(s)) {
        cur.pending += 1;
      }
      idMap.set(jid, cur);
    });

    return idMap;
  }, [jobList, sessions]);

  const handleToggleStatus = async (job: DbJob) => {
    const nextStatus = job.status === "closed" ? "active" : "closed";
    try {
      const updated = await updateManagedJob(job.id, { status: nextStatus });
      setJobList((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x)),
      );
      toast.success(
        nextStatus === "active"
          ? `Đã mở lại tin "${job.title}".`
          : `Đã đóng tin "${job.title}".`,
      );
    } catch (err: unknown) {
      toast.error(
        formatFriendlyError(err, "Không thể đổi trạng thái tin tuyển dụng."),
      );
    }
  };

  const confirmDeleteJob = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteManagedJob(deleteTarget.id);
      setJobList((prev) => prev.filter((x) => x.id !== deleteTarget.id));
      toast.success(`Đã xóa tin "${deleteTarget.title}".`);
      setDeleteTarget(null);
    } catch (err: unknown) {
      toast.error(formatFriendlyError(err, "Không thể xóa tin tuyển dụng."));
    } finally {
      setDeleting(false);
    }
  };

  const isHr = user?.role === "HR";
  const currentUserId =
    user?.user_id_num ?? (user?.id ? Number(user.id) : null);
  const isMyJob = (job: DbJob) =>
    Boolean(
      currentUserId &&
        Number.isFinite(currentUserId) &&
        job.created_by_user_id === currentUserId,
    );
  const canManageJob = (job: DbJob) => !isHr || isMyJob(job);

  const myJobsCount = isHr ? jobList.filter(isMyJob).length : jobList.length;

  const filtered = jobList.filter((j) => {
    if (isHr && hrScopeTab === "mine" && !isMyJob(j)) {
      return false;
    }
    const q = query.trim();
    const matchesSearch =
      !q ||
      matchesVietnameseSearch(j.title, q) ||
      matchesVietnameseSearch(j.company, q) ||
      matchesVietnameseSearch(j.location, q);
    const matchesStatus =
      statusFilter === "all" || (j.status || "active") === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filtered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  return (
    <AppShell role="admin" activeKey="jobs" onNavigate={(p) => go(p as Page)}>
      <PageHeader
        title="Tin tuyển dụng"
        description={
          isHr
            ? "Chọn một tin tuyển dụng để xem và sàng lọc trực tiếp danh sách ứng viên."
            : "Quản lý toàn bộ tin tuyển dụng và cấu hình phỏng vấn AI trên hệ thống."
        }
        action={
          isHr ? (
            <Button
              size="lg"
              onClick={() => navigate(`${basePath}/jobs/new`)}
            >
              <Plus className="h-4 w-4" /> Tạo tin tuyển dụng
            </Button>
          ) : undefined
        }
      />

      {isHr && (
        <Tabs
          value={hrScopeTab}
          onValueChange={(v) => {
            setHrScopeTab(v as "mine" | "all");
            setCurrentPage(1);
          }}
          className="mb-4"
        >
          <TabsList>
            <TabsTrigger value="mine">Tin của tôi ({myJobsCount})</TabsTrigger>
            <TabsTrigger value="all">
              Tất cả tin ({jobList.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      <FilterToolbar
        className="mb-5"
        left={
          <SearchInput
            placeholder="Tìm theo tên vị trí, công ty hoặc địa điểm..."
            value={query}
            onChange={(v) => {
              setQuery(v);
              setCurrentPage(1);
            }}
            className="max-w-md"
          />
        }
        right={
          <Select
            value={statusFilter}
            onValueChange={(v) => {
              setStatusFilter(v as "all" | "active" | "closed");
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-9 w-40 rounded-full bg-white text-xs">
              <SelectValue placeholder="Trạng thái" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tất cả trạng thái</SelectItem>
              <SelectItem value="active">Đang mở</SelectItem>
              <SelectItem value="closed">Đã đóng</SelectItem>
            </SelectContent>
          </Select>
        }
      />

      {loading ? (
        <Card className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
          Đang tải danh sách tin tuyển dụng...
        </Card>
      ) : paginated.length === 0 ? (
        <Card className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
          Không tìm thấy tin tuyển dụng nào phù hợp.
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {paginated.map((j) => {
              const isClosed = j.status === "closed";
              const manageable = canManageJob(j);
              const stats = statsByJobId.get(j.id) || EMPTY_STATS;

              return (
                <Card
                  key={j.id}
                  onClick={() => navigate(`${basePath}/jobs/${j.id}`)}
                  className="group flex cursor-pointer flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-5 transition-all hover:border-zinc-300 hover:shadow-xs"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="m-0 line-clamp-2 text-[15.5px] font-semibold leading-snug text-zinc-950 transition-colors group-hover:text-emerald-700">
                          {j.title}
                        </h3>
                        <div className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <span className="truncate">{j.company}</span>
                        </div>
                      </div>
                      {manageable ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleStatus(j);
                          }}
                          title="Nhấn để chuyển trạng thái Mở / Đóng"
                          className="shrink-0 cursor-pointer border-0 bg-transparent p-0"
                        >
                          <StatusBadge status={isClosed ? "closed" : "open"} />
                        </button>
                      ) : (
                        <StatusBadge status={isClosed ? "closed" : "open"} />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                      {j.location && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          {j.location}
                        </span>
                      )}
                      {j.level && (
                        <span className="inline-flex items-center gap-1">
                          <BriefcaseBusiness className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          {getJobLevelLabel(j.level)}
                        </span>
                      )}
                    </div>

                    {/* Live Candidate Pipeline Strip */}
                    <div className="rounded-xl border border-zinc-100 bg-zinc-50/80 px-3 py-2.5">
                      {stats.total === 0 ? (
                        <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                          <Users className="h-3.5 w-3.5 text-zinc-400" />
                          <span>Chưa có ứng viên phỏng vấn</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                          <span className="font-semibold text-zinc-900 tabular-nums">
                            {stats.total} ứng viên
                          </span>
                          {stats.pending > 0 && (
                            <Badge
                              variant="secondary"
                              className="rounded-full text-[10.5px] tabular-nums"
                            >
                              {stats.pending} chưa đánh giá
                            </Badge>
                          )}
                          {stats.shortlisted > 0 && (
                            <Badge
                              variant="warning"
                              className="gap-0.5 rounded-full text-[10.5px] tabular-nums"
                            >
                              <Star className="h-2.5 w-2.5 fill-current" />
                              {stats.shortlisted} tiềm năng
                            </Badge>
                          )}
                          {stats.interview_next > 0 && (
                            <Badge
                              variant="success"
                              className="rounded-full text-[10.5px] tabular-nums"
                            >
                              {stats.interview_next} mời vòng tiếp
                            </Badge>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3">
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 group-hover:underline">
                      Mở danh sách ứng viên
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>

                    {manageable ? (
                      <div
                        className="flex items-center gap-0.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-zinc-500 hover:text-zinc-950"
                          onClick={() => navigate(`${basePath}/jobs/${j.id}/edit`)}
                          title="Chỉnh sửa tin"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-zinc-400 hover:text-red-600"
                          onClick={() => setDeleteTarget(j)}
                          title="Xóa tin"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-medium text-zinc-400">
                        Chỉ xem
                      </span>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            itemLabel="tin tuyển dụng"
            onPageChange={(p) => {
              setCurrentPage(p);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Xác nhận xóa tin tuyển dụng"
        description={
          deleteTarget ? (
            <>
              Bạn có chắc chắn muốn xóa tin{" "}
              <b className="font-semibold text-zinc-900">
                "{deleteTarget.title}"
              </b>{" "}
              khỏi hệ thống? Hành động này không thể hoàn tác.
            </>
          ) : null
        }
        confirmLabel="Xóa tin"
        variant="destructive"
        loading={deleting}
        onConfirm={confirmDeleteJob}
      />
    </AppShell>
  );
}
