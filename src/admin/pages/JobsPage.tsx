import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BarChart3, Pencil, Plus, Trash2 } from "lucide-react";
import type { Page } from "@/App";
import { useAuth } from "@/auth/AuthContext";
import { getStaffBasePath } from "@/auth/types";
import {
  AppShell,
  FilterToolbar,
  JobCard,
  JobDetailDrawer,
  PageHeader,
  SearchInput,
  StatusBadge,
} from "@/components/shared";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  deleteManagedJob,
  fetchJobReport,
  fetchRealJobs,
  getCachedRealJobs,
  listManagedJobs,
  updateManagedJob,
  type DbJob,
  type JobDetail,
  type JobReportResponse,
} from "@/services/jobApi";
import { Badge } from "@/components/ui/badge";
import {
  getHrDecisionLabel,
  getHrDecisionTone,
  getSessionStatusLabel,
} from "@/utils/uiLabels";

type Props = { go: (page: Page) => void };

export function JobsPage({ go }: Props) {
  const { user } = useAuth();
  const basePath = getStaffBasePath(user?.role);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [reportOpen, setReportOpen] = useState(false);
  const [reportLoading, setReportLoading] = useState(false);
  const [jobReport, setJobReport] = useState<JobReportResponse | null>(null);
  const [jobList, setJobList] = useState<DbJob[]>(() => getCachedRealJobs());
  const [loading, setLoading] = useState(
    () => getCachedRealJobs().length === 0,
  );
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "closed">(
    "all",
  );
  const [hrScopeTab, setHrScopeTab] = useState<"mine" | "all">("mine");
  const [selectedJob, setSelectedJob] = useState<DbJob | null>(null);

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

  const loadJobs = async () => {
    try {
      const managed = await listManagedJobs(150, false);
      setJobList(managed);
    } catch {
      const fallback = await fetchRealJobs(true);
      setJobList(fallback);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadJobs();
  }, []);

  const showNotice = (type: "ok" | "err", text: string) => {
    if (type === "ok") toast.success(text);
    else toast.error(text);
  };

  const openCreateModal = (mode: "upload" | "manual" = "manual") => {
    navigate(
      mode === "upload"
        ? `${basePath}/jobs/new?mode=upload`
        : `${basePath}/jobs/new`,
    );
  };

  const openEditModal = (job: DbJob, _detail?: JobDetail | null) => {
    navigate(`${basePath}/jobs/${job.id}/edit`);
  };

  const openJobReport = async (job: DbJob) => {
    setReportOpen(true);
    setReportLoading(true);
    setJobReport(null);
    try {
      const rep = await fetchJobReport(job.id);
      setJobReport(rep);
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể tải báo cáo vị trí.");
      setReportOpen(false);
    } finally {
      setReportLoading(false);
    }
  };

  const handleToggleStatus = async (job: DbJob) => {
    const nextStatus = job.status === "closed" ? "active" : "closed";
    try {
      const updated = await updateManagedJob(job.id, { status: nextStatus });
      setJobList((prev) =>
        prev.map((x) => (x.id === updated.id ? updated : x)),
      );
      setSelectedJob((prev) => (prev?.id === updated.id ? updated : prev));
      showNotice(
        "ok",
        nextStatus === "active"
          ? `Đã mở lại vị trí "${job.title}". Ứng viên có thể chọn để phỏng vấn.`
          : `Đã đóng vị trí "${job.title}".`,
      );
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể đổi trạng thái.");
    }
  };

  const handleDeleteJob = async (job: DbJob) => {
    if (!window.confirm(`Xóa vị trí "${job.title}" khỏi hệ thống?`)) return;
    try {
      await deleteManagedJob(job.id);
      setJobList((prev) => prev.filter((x) => x.id !== job.id));
      setSelectedJob((prev) => (prev?.id === job.id ? null : prev));
      showNotice("ok", `Đã xóa vị trí "${job.title}".`);
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể xóa vị trí này.");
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
    const matchesSearch =
      j.title.toLowerCase().includes(query.toLowerCase()) ||
      j.company.toLowerCase().includes(query.toLowerCase()) ||
      j.location.toLowerCase().includes(query.toLowerCase());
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
        title="Quản lý công việc"
        description={
          user?.role === "HR"
            ? "Tải lên tệp mô tả công việc hoặc tạo tin tuyển dụng mới để ứng viên thấy và tham gia phỏng vấn."
            : "Kiểm duyệt, theo dõi báo cáo và quản lý trạng thái toàn bộ tin tuyển dụng trên hệ thống."
        }
        action={
          user?.role === "HR" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="lg" onClick={() => openCreateModal("manual")}>
                <Plus className="h-4 w-4" /> Tạo vị trí mới
              </Button>
            </div>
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
            <TabsTrigger value="mine">
              Công việc của bạn ({myJobsCount})
            </TabsTrigger>
            <TabsTrigger value="all">
              Tất cả công việc ({jobList.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      <FilterToolbar
        className="mb-5"
        left={
          <SearchInput
            placeholder="Tìm kiếm công việc, công ty hoặc địa điểm..."
            value={query}
            onChange={(v) => {
              setQuery(v);
              setCurrentPage(1);
            }}
            className="max-w-md"
          />
        }
        right={
          <>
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
          </>
        }
      />

      {loading ? (
        <Card className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
          Đang tải danh sách công việc...
        </Card>
      ) : paginated.length === 0 ? (
        <Card className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
          Không tìm thấy vị trí tuyển dụng nào phù hợp.
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {paginated.map((j) => {
              const isClosed = j.status === "closed";
              const manageable = canManageJob(j);

              return (
                <JobCard
                  key={j.id}
                  title={j.title}
                  company={j.company}
                  location={j.location}
                  level={j.level}
                  skills={j.skills}
                  selected={selectedJob?.id === j.id}
                  onClick={() => setSelectedJob(j)}
                  footer={
                    <>
                      {manageable ? (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(j)}
                          title="Nhấn để chuyển trạng thái Mở / Đóng"
                          className="border-0 bg-transparent p-0 cursor-pointer"
                        >
                          <StatusBadge status={isClosed ? "closed" : "open"} />
                        </button>
                      ) : (
                        <StatusBadge status={isClosed ? "closed" : "open"} />
                      )}
                      {manageable ? (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-zinc-500 hover:text-indigo-600"
                            onClick={(e) => {
                              e.stopPropagation();
                              void openJobReport(j);
                            }}
                            title="Báo cáo vị trí"
                          >
                            <BarChart3 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-zinc-500 hover:text-zinc-950"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(j);
                            }}
                            title="Chỉnh sửa"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0 text-zinc-400 hover:text-red-600"
                            onClick={() => handleDeleteJob(j)}
                            title="Xóa vị trí"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-zinc-400">
                          Chỉ xem
                        </span>
                      )}
                    </>
                  }
                />
              );
            })}
          </div>

          <Pagination
            currentPage={safePage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            itemLabel="vị trí tuyển dụng"
            onPageChange={(p) => {
              setCurrentPage(p);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
        </>
      )}


      <JobDetailDrawer
        job={selectedJob}
        onClose={() => setSelectedJob(null)}
        footer={(detail) =>
          selectedJob ? (
            canManageJob(selectedJob) ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openJobReport(selectedJob)}
                  >
                    <BarChart3 className="h-3.5 w-3.5" /> Báo cáo vị trí
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => openEditModal(selectedJob, detail)}
                  >
                    <Pencil className="h-3.5 w-3.5" /> Chỉnh sửa
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleToggleStatus(selectedJob)}
                  >
                    {selectedJob.status === "closed"
                      ? "Mở lại vị trí"
                      : "Đóng vị trí"}
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:bg-red-50 hover:text-red-700"
                  onClick={() => handleDeleteJob(selectedJob)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Xóa
                </Button>
              </div>
            ) : (
              <div className="text-xs text-zinc-500">
                Vị trí này thuộc hệ thống hoặc nhà tuyển dụng khác (chế độ chỉ
                xem).
              </div>
            )
          ) : null
        }
      />
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Báo cáo tuyển dụng: {jobReport?.title || "Đang tải..."}
            </DialogTitle>
            <DialogDescription>
              {jobReport?.company_name ||
                "Tổng hợp kết quả các ứng viên đã tham gia phỏng vấn cho vị trí này."}
            </DialogDescription>
          </DialogHeader>

          {reportLoading ? (
            <div className="py-10 text-center text-sm text-zinc-500">
              Đang tổng hợp dữ liệu báo cáo...
            </div>
          ) : jobReport ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Card className="p-3">
                  <div className="text-xs text-zinc-500">Tổng lượt thi</div>
                  <div className="mt-1 text-xl font-bold text-zinc-900">
                    {jobReport.total_sessions}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-xs text-zinc-500">Đã hoàn thành</div>
                  <div className="mt-1 text-xl font-bold text-emerald-600">
                    {jobReport.completed_sessions}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-xs text-zinc-500">Điểm TB</div>
                  <div className="mt-1 text-xl font-bold text-indigo-600">
                    {jobReport.avg_score != null
                      ? `${jobReport.avg_score}/100`
                      : "—"}
                  </div>
                </Card>
                <Card className="p-3">
                  <div className="text-xs text-zinc-500">Tập trung TB</div>
                  <div className="mt-1 text-xl font-bold text-sky-600">
                    {jobReport.avg_integrity_score != null
                      ? `${jobReport.avg_integrity_score}%`
                      : "—"}
                  </div>
                </Card>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-zinc-700">
                  {getHrDecisionLabel("pending", { short: true })}:{" "}
                  <b>{jobReport.decisions.pending ?? 0}</b>
                </span>
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-amber-700">
                  {getHrDecisionLabel("shortlisted", { short: true })}:{" "}
                  <b>{jobReport.decisions.shortlisted ?? 0}</b>
                </span>
                <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-indigo-700">
                  {getHrDecisionLabel("interview_next", { short: true })}:{" "}
                  <b>{jobReport.decisions.interview_next ?? 0}</b>
                </span>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                  {getHrDecisionLabel("hired", { short: true })}:{" "}
                  <b>{jobReport.decisions.hired ?? 0}</b>
                </span>
                <span className="rounded-full bg-rose-50 px-2.5 py-1 text-rose-700">
                  {getHrDecisionLabel("rejected", { short: true })}:{" "}
                  <b>{jobReport.decisions.rejected ?? 0}</b>
                </span>
              </div>

              {jobReport.sessions.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 p-6 text-center text-sm text-zinc-500">
                  Chưa có ứng viên nào tham gia phỏng vấn cho vị trí này.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-zinc-200">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
                      <tr>
                        <th className="px-3 py-2.5">Ứng viên</th>
                        <th className="px-3 py-2.5">Trạng thái</th>
                        <th className="px-3 py-2.5">Điểm</th>
                        <th className="px-3 py-2.5">Tập trung</th>
                        <th className="px-3 py-2.5">Quyết định</th>
                        <th className="px-3 py-2.5 text-right">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {jobReport.sessions.map((row) => (
                        <tr
                          key={row.session_id}
                          className="hover:bg-zinc-50/60"
                        >
                          <td className="px-3 py-2.5">
                            <div className="font-medium text-zinc-900">
                              {row.candidate_name || "Ứng viên"}
                            </div>
                            <div className="text-xs text-zinc-500">
                              {row.candidate_email || "Chưa có email"}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {getSessionStatusLabel(row.status)}
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-zinc-900">
                            {row.effective_score != null
                              ? `${row.effective_score}`
                              : "—"}
                            {row.override_score != null && (
                              <span className="ml-1 text-[10px] font-normal text-indigo-600">
                                (HR)
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            {row.integrity_score != null
                              ? `${row.integrity_score}%`
                              : "—"}
                          </td>
                          <td className="px-3 py-2.5 text-xs">
                            <Badge
                              variant={getHrDecisionTone(row.decision)}
                              className="rounded-full text-[11px]"
                            >
                              {getHrDecisionLabel(row.decision, { short: true })}
                            </Badge>
                          </td>
                          <td className="px-3 py-2.5 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setReportOpen(false);
                                navigate(
                                  `${basePath}/reports/${row.session_id}`,
                                );
                              }}
                            >
                              Xem báo cáo
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
