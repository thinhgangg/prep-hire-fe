import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  Clock,
  Eye,
  FileText,
  HelpCircle,
  MapPin,
  Repeat,
  Save,
  Sparkles,
  UploadCloud,
  X,
} from "lucide-react";
import type { Page } from "@/App";
import { useAuth } from "@/auth/AuthContext";
import { getStaffBasePath } from "@/auth/types";
import { AppShell, PageHeader, StatusBadge } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/toast";
import { formatFriendlyError } from "@/utils/uiLabels";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createManagedJob,
  fetchJobDetail,
  updateManagedJob,
  uploadManagedJobFile,
  type ManagedJobPayload,
} from "@/services/jobApi";
import {
  EMPLOYMENT_TYPE_OPTIONS,
  JOB_LEVEL_OPTIONS,
  getEmploymentTypeLabel,
  getJobLevelLabel,
} from "@/utils/uiLabels";

type Props = { go: (page: Page) => void };

const EMPTY_FORM: ManagedJobPayload = {
  title: "",
  company_name: "",
  location: "",
  level: "",
  employment_type: "",
  salary_min: null,
  salary_max: null,
  currency: "VND",
  description: "",
  role_responsibilities: "",
  skills_qualifications: "",
  benefits: "",
  status: "active",
  interview_max_questions: 5,
  interview_time_limit_sec: 120,
  gaze_tracking_enabled: true,
  max_attempts: 0,
};

function formatSalaryPreview(
  min?: number | null,
  max?: number | null,
  currency = "VND",
): string {
  if (!min && !max) return "Thỏa thuận";
  const fmt = (n: number) =>
    currency === "VND"
      ? `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)} triệu`
      : `$${n.toLocaleString("en-US")}`;
  if (min && max) return `${fmt(min)} – ${fmt(max)} ${currency}`;
  if (min) return `Từ ${fmt(min)} ${currency}`;
  return `Đến ${fmt(max!)} ${currency}`;
}

export function JobEditorPage({ go }: Props) {
  const { user } = useAuth();
  const basePath = getStaffBasePath(user?.role);
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);
  const jobId = id ? Number(id) : null;

  const [createMode, setCreateMode] = useState<"upload" | "manual">(() =>
    searchParams.get("mode") === "upload" ? "upload" : "manual",
  );
  const [form, setForm] = useState<ManagedJobPayload>(EMPTY_FORM);
  const [jdFile, setJdFile] = useState<File | null>(null);
  const [jdDrag, setJdDrag] = useState(false);
  const jdFileInputRef = useRef<HTMLInputElement>(null);

  const [loadingDetail, setLoadingDetail] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEdit || !jobId || Number.isNaN(jobId)) return;
    let mounted = true;
    setLoadingDetail(true);
    fetchJobDetail(jobId)
      .then((detail) => {
        if (!mounted) return;
        setCreateMode("manual");
        setForm({
          title: detail.title || "",
          company_name: detail.company_name || "",
          location: detail.location || "TP. Hồ Chí Minh",
          level: detail.level || "mid",
          employment_type: detail.employment_type || "Full-time",
          salary_min: detail.salary_min ?? null,
          salary_max: detail.salary_max ?? null,
          currency: detail.currency || "VND",
          description: detail.job_description || "",
          role_responsibilities: detail.role_responsibilities || "",
          skills_qualifications: detail.skills_qualifications || "",
          benefits: detail.benefits || "",
          status: (detail.status as "active" | "closed" | "draft") || "active",
          interview_max_questions: detail.interview_max_questions ?? 8,
          interview_time_limit_sec: detail.interview_time_limit_sec ?? 120,
          gaze_tracking_enabled: detail.gaze_tracking_enabled ?? true,
          max_attempts: detail.max_attempts ?? 0,
        });
      })
      .catch((err: unknown) => {
        if (mounted) {
          setError(
            formatFriendlyError(
              err,
              "Không thể tải chi tiết vị trí tuyển dụng.",
            ),
          );
        }
      })
      .finally(() => {
        if (mounted) setLoadingDetail(false);
      });
    return () => {
      mounted = false;
    };
  }, [isEdit, jobId]);

  const handleSelectJdFile = (file: File | null) => {
    setJdFile(file);
    if (file && !form.title.trim()) {
      const inferred = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[_-]+/g, " ")
        .trim();
      if (inferred) {
        setForm((prev) => ({ ...prev, title: prev.title || inferred }));
      }
    }
  };

  const clampMaxQuestions = (value: number | undefined): number => {
    if (value === undefined || !Number.isFinite(value)) return 8;
    return Math.max(1, Math.min(20, Math.round(value)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const normalizedMaxQuestions = clampMaxQuestions(
      form.interview_max_questions,
    );
    try {
      if (isEdit && jobId) {
        const patch: Partial<ManagedJobPayload> = {
          title: form.title,
          company_name: form.company_name,
          location: form.location,
          level: form.level,
          employment_type: form.employment_type,
          salary_min: form.salary_min,
          salary_max: form.salary_max,
          currency: form.currency,
          role_responsibilities: form.role_responsibilities || undefined,
          skills_qualifications: form.skills_qualifications || undefined,
          benefits: form.benefits || undefined,
          status: form.status,
          interview_max_questions: normalizedMaxQuestions,
          interview_time_limit_sec: form.interview_time_limit_sec,
          gaze_tracking_enabled: form.gaze_tracking_enabled,
          max_attempts: form.max_attempts,
        };
        if (form.description.trim().length >= 10) {
          patch.description = form.description.trim();
        }
        await updateManagedJob(jobId, patch);
        toast.success(`Đã cập nhật vị trí "${form.title}".`);
      } else if (createMode === "upload") {
        if (!jdFile) {
          const msg =
            "Vui lòng chọn tệp mô tả công việc (PDF, DOCX, TXT hoặc MD).";
          setError(msg);
          setSubmitting(false);
          return;
        }
        await uploadManagedJobFile({
          file: jdFile,
          title: form.title.trim() || undefined,
          company_name: form.company_name.trim() || undefined,
          location: form.location?.trim() || undefined,
          level: form.level || undefined,
          employment_type: form.employment_type || "Full-time",
          status: form.status || "active",
          interview_max_questions: normalizedMaxQuestions,
          interview_time_limit_sec: form.interview_time_limit_sec,
          gaze_tracking_enabled: form.gaze_tracking_enabled,
          max_attempts: form.max_attempts,
        });
        toast.success("Đã trích xuất & đăng tin tuyển dụng thành công.");
      } else {
        if (!form.title.trim() || !form.company_name.trim()) {
          const msg = "Vui lòng nhập Tên vị trí và Tên công ty.";
          setError(msg);
          setSubmitting(false);
          return;
        }
        await createManagedJob({
          ...form,
          interview_max_questions: normalizedMaxQuestions,
          description:
            form.description.trim().length >= 20
              ? form.description.trim()
              : `Mô tả công việc cho vị trí ${form.title} tại ${form.company_name}.`,
        });
        toast.success(`Đã tạo vị trí "${form.title}" thành công.`);
      }
      navigate(`${basePath}/jobs`);
    } catch (err: unknown) {
      setError(formatFriendlyError(err, "Không thể lưu vị trí tuyển dụng."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell role="admin" activeKey="jobs" onNavigate={(k) => go(k as Page)}>
      <div className="space-y-6">
        <PageHeader
          title={
            isEdit
              ? "Chỉnh sửa tin tuyển dụng"
              : "Tạo tin tuyển dụng & Phiên phỏng vấn AI"
          }
          subtitle={
            isEdit
              ? "Cập nhật mô tả công việc và cấu hình phỏng vấn cho vị trí này"
              : "Thiết lập mô tả công việc, tiêu chí tuyển dụng và cấu hình phòng phỏng vấn AI cho ứng viên"
          }
          actions={
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate(`${basePath}/jobs`)}
              className="gap-2"
            >
              <ArrowLeft className="h-4 w-4" /> Quay lại danh sách
            </Button>
          }
        />

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loadingDetail ? (
          <Card className="p-12 text-center text-sm text-zinc-500">
            Đang tải thông tin vị trí tuyển dụng...
          </Card>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="grid grid-cols-1 gap-6 lg:grid-cols-3"
          >
            {/* Left Column: Detailed Form */}
            <div className="space-y-6 lg:col-span-2">
              {!isEdit && (
                <Card className="p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-zinc-900">
                        Tạo mô tả công việc
                      </h3>
                    </div>
                    <Tabs
                      value={createMode}
                      onValueChange={(v) =>
                        setCreateMode(v as "upload" | "manual")
                      }
                    >
                      <TabsList>
                        <TabsTrigger value="manual">Soạn thảo</TabsTrigger>
                        <TabsTrigger value="upload">Tải lên</TabsTrigger>
                      </TabsList>
                    </Tabs>
                  </div>

                  {createMode === "upload" &&
                    (!jdFile ? (
                      <div
                        className={
                          jdDrag
                            ? "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-emerald-500 bg-emerald-50/40 px-6 py-7 text-center transition-colors"
                            : "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50/60 px-6 py-7 text-center transition-colors hover:border-zinc-300 hover:bg-zinc-50"
                        }
                        onDragOver={(e) => {
                          e.preventDefault();
                          setJdDrag(true);
                        }}
                        onDragLeave={() => setJdDrag(false)}
                        onDrop={(e) => {
                          e.preventDefault();
                          setJdDrag(false);
                          const dropped = e.dataTransfer.files?.[0];
                          if (dropped) handleSelectJdFile(dropped);
                        }}
                        onClick={() => jdFileInputRef.current?.click()}
                      >
                        <input
                          ref={jdFileInputRef}
                          type="file"
                          accept=".pdf,.doc,.docx,.txt,.md"
                          className="hidden"
                          onChange={(e) =>
                            handleSelectJdFile(e.target.files?.[0] || null)
                          }
                        />
                        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-700">
                          <UploadCloud className="h-5 w-5" />
                        </div>
                        <h3 className="m-0 text-sm font-semibold text-zinc-950">
                          Kéo & thả tệp mô tả công việc vào đây
                        </h3>
                        <p className="m-0 mt-1 text-xs text-zinc-500">
                          hoặc{" "}
                          <span className="font-semibold text-emerald-600">
                            chọn tệp từ máy tính
                          </span>
                        </p>
                        <small className="mt-2 text-[11px] text-zinc-400">
                          Hỗ trợ PDF, DOCX, TXT, MD · Tối đa 10MB
                        </small>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-zinc-950">
                            {jdFile.name}
                          </div>
                          <div className="text-xs text-zinc-500">
                            {(jdFile.size / 1024 / 1024).toFixed(2)} MB · Tệp mô
                            tả công việc đã tiếp nhận
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setJdFile(null)}
                          aria-label="Xóa tệp mô tả công việc"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border-0 bg-transparent text-zinc-400 hover:bg-zinc-200/70 hover:text-zinc-900 cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                </Card>
              )}

              {/* Basic Info Card */}
              <Card className="p-5 space-y-4">
                <div>
                  <h3 className="font-semibold text-zinc-900">
                    Thông tin vị trí & Chế độ đãi ngộ
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Label htmlFor="je-title">
                      Tên vị trí tuyển dụng{" "}
                      {createMode === "manual" && (
                        <span className="text-rose-500">*</span>
                      )}
                    </Label>
                    <Input
                      id="je-title"
                      required={createMode === "manual"}
                      value={form.title}
                      onChange={(e) =>
                        setForm({ ...form, title: e.target.value })
                      }
                      placeholder={
                        createMode === "upload"
                          ? "Để trống để AI tự trích xuất từ tệp mô tả công việc"
                          : "Ví dụ: Kỹ sư Backend (Senior)"
                      }
                    />
                  </div>

                  <div>
                    <Label htmlFor="je-company">
                      Công ty / Đơn vị tuyển dụng{" "}
                      {createMode === "manual" && (
                        <span className="text-rose-500">*</span>
                      )}
                    </Label>
                    <Input
                      id="je-company"
                      required={createMode === "manual"}
                      value={form.company_name}
                      onChange={(e) =>
                        setForm({ ...form, company_name: e.target.value })
                      }
                      placeholder="Ví dụ: PrepHire Tech"
                    />
                  </div>

                  <div>
                    <Label htmlFor="je-location">Địa điểm làm việc</Label>
                    <Input
                      id="je-location"
                      value={form.location || ""}
                      onChange={(e) =>
                        setForm({ ...form, location: e.target.value })
                      }
                      placeholder="TP. Hồ Chí Minh / Hà Nội / Đà Nẵng"
                    />
                  </div>

                  <div>
                    <Label>Cấp bậc</Label>
                    <Select
                      value={form.level || "mid"}
                      onValueChange={(v) => setForm({ ...form, level: v })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {JOB_LEVEL_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div>
                    <Label>Hình thức làm việc</Label>
                    <Select
                      value={form.employment_type || "Full-time"}
                      onValueChange={(v) =>
                        setForm({ ...form, employment_type: v })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {EMPLOYMENT_TYPE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {createMode === "manual" && (
                    <div className="sm:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <Label htmlFor="je-sal-min">Lương tối thiểu</Label>
                        <Input
                          id="je-sal-min"
                          type="number"
                          min={0}
                          value={form.salary_min ?? ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              salary_min: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                          placeholder={
                            form.currency === "USD" ? "1500" : "20000000"
                          }
                        />
                      </div>
                      <div>
                        <Label htmlFor="je-sal-max">Lương tối đa</Label>
                        <Input
                          id="je-sal-max"
                          type="number"
                          min={0}
                          value={form.salary_max ?? ""}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              salary_max: e.target.value
                                ? Number(e.target.value)
                                : null,
                            })
                          }
                          placeholder={
                            form.currency === "USD" ? "3000" : "40000000"
                          }
                        />
                      </div>
                      <div>
                        <Label>Tiền tệ</Label>
                        <Select
                          value={form.currency || "VND"}
                          onValueChange={(v) =>
                            setForm({ ...form, currency: v })
                          }
                        >
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="VND">VND</SelectItem>
                            <SelectItem value="USD">USD</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  <div>
                    <Label>Trạng thái tin</Label>
                    <Select
                      value={form.status || "active"}
                      onValueChange={(v) =>
                        setForm({
                          ...form,
                          status: v as "active" | "closed" | "draft",
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Đang mở</SelectItem>
                        <SelectItem value="closed">Đã đóng</SelectItem>
                        <SelectItem value="draft">Bản nháp</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </Card>

              {/* JD Content Sections (Manual / Edit) */}
              {createMode === "manual" && (
                <Card className="p-5 space-y-4">
                  <div>
                    <h3 className="font-semibold text-zinc-900">
                      Nội dung mô tả công việc
                    </h3>
                  </div>

                  <div>
                    <Label htmlFor="je-desc">
                      Mô tả tổng quan{" "}
                      {!isEdit && <span className="text-rose-500">*</span>}
                    </Label>
                    <textarea
                      id="je-desc"
                      rows={4}
                      required={!isEdit}
                      value={form.description}
                      onChange={(e) =>
                        setForm({ ...form, description: e.target.value })
                      }
                      placeholder="Giới thiệu chung về vị trí, sản phẩm, đội ngũ và mục tiêu công việc..."
                      className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <Label htmlFor="je-resp">Trách nhiệm công việc</Label>
                    <textarea
                      id="je-resp"
                      rows={8}
                      value={form.role_responsibilities || ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          role_responsibilities: e.target.value,
                        })
                      }
                      placeholder="- Thiết kế và phát triển RESTful API hiệu năng cao&#10;- Tối ưu truy vấn cơ sở dữ liệu và hệ thống cache..."
                      className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <Label htmlFor="je-skills">
                      Yêu cầu kỹ năng & Kinh nghiệm
                    </Label>
                    <textarea
                      id="je-skills"
                      rows={8}
                      value={form.skills_qualifications || ""}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          skills_qualifications: e.target.value,
                        })
                      }
                      placeholder="- Tối thiểu 2 năm kinh nghiệm Python / FastAPI hoặc Node.js&#10;- Thành thạo PostgreSQL, Docker, Redis..."
                      className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <Label htmlFor="je-benefits">Quyền lợi & Phúc lợi</Label>
                    <textarea
                      id="je-benefits"
                      rows={5}
                      value={form.benefits || ""}
                      onChange={(e) =>
                        setForm({ ...form, benefits: e.target.value })
                      }
                      placeholder="- Thưởng tháng 13, bảo hiểm sức khỏe, làm việc linh hoạt..."
                      className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>
                </Card>
              )}

              {/* AI Interview Configuration Card */}
              <Card className="p-5 space-y-4">
                <div>
                  <h3 className="font-semibold text-zinc-900">
                    Cấu hình Phiên phỏng vấn AI
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div>
                    <Label htmlFor="je-max-q">Số lượng câu hỏi</Label>
                    <Input
                      id="je-max-q"
                      type="number"
                      min={1}
                      max={20}
                      value={form.interview_max_questions ?? ""}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setForm({
                          ...form,
                          interview_max_questions:
                            raw === "" ? undefined : Number(raw),
                        });
                      }}
                      onBlur={() =>
                        setForm((prev) => ({
                          ...prev,
                          interview_max_questions: clampMaxQuestions(
                            prev.interview_max_questions,
                          ),
                        }))
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="je-time">Thời gian mỗi câu (giây)</Label>
                    <Input
                      id="je-time"
                      type="number"
                      min={30}
                      max={600}
                      step={15}
                      value={form.interview_time_limit_sec ?? 120}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          interview_time_limit_sec: Math.max(
                            30,
                            Math.min(600, Number(e.target.value) || 120),
                          ),
                        })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="je-attempts">Số lượt thi tối đa</Label>
                    <Input
                      id="je-attempts"
                      type="number"
                      min={0}
                      max={20}
                      value={form.max_attempts ?? 0}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          max_attempts: Math.max(
                            0,
                            Math.min(20, Number(e.target.value) || 0),
                          ),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <div>
                    <Label
                      htmlFor="je-gaze"
                      className="text-sm font-medium text-zinc-900 cursor-pointer"
                    >
                      Bật giám sát hướng nhìn
                    </Label>
                    <p className="text-xs text-zinc-500">
                      Theo dõi độ tập trung, phát hiện nhìn lệch & chuyển tab
                      trong lúc phỏng vấn.
                    </p>
                  </div>
                  <Switch
                    id="je-gaze"
                    checked={form.gaze_tracking_enabled ?? true}
                    onCheckedChange={(checked) =>
                      setForm({ ...form, gaze_tracking_enabled: checked })
                    }
                  />
                </div>
              </Card>
            </div>

            {/* Right Column: Sticky Live Preview + Actions */}
            <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
              <Card className="p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    Xem trước
                  </span>
                  <StatusBadge
                    status={
                      form.status === "closed"
                        ? "closed"
                        : form.status === "draft"
                          ? "draft"
                          : "open"
                    }
                  />
                </div>

                <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
                      <BriefcaseBusiness className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-zinc-900 truncate">
                        {form.title.trim() || "Tên vị trí tuyển dụng"}
                      </h4>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <Building2 className="h-3.5 w-3.5" />
                          {form.company_name.trim() || "Tên công ty"}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" />
                          {form.location?.trim() || "Việt Nam"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary" className="text-[11px]">
                      {getJobLevelLabel(form.level || "mid")}
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      {getEmploymentTypeLabel(
                        form.employment_type || "Full-time",
                      )}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="border-emerald-200 bg-emerald-50 text-[11px] text-emerald-700"
                    >
                      {formatSalaryPreview(
                        form.salary_min,
                        form.salary_max,
                        form.currency || "VND",
                      )}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-2 rounded-xl border border-zinc-200 p-3.5 text-xs text-zinc-600">
                  <div className="font-semibold text-zinc-800">
                    Quy chuẩn phòng phỏng vấn AI
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      Số câu hỏi
                    </span>
                    <b className="text-zinc-900">
                      {form.interview_max_questions ?? 8} câu
                    </b>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      Thời gian / câu
                    </span>
                    <b className="text-zinc-900">
                      {form.interview_time_limit_sec ?? 120} giây
                    </b>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      Lượt thi tối đa
                    </span>
                    <b className="text-zinc-900">
                      {(form.max_attempts ?? 0) === 0
                        ? "Không giới hạn"
                        : `${form.max_attempts} lượt`}
                    </b>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5">
                      Giám sát hướng nhìn
                    </span>
                    <b
                      className={
                        form.gaze_tracking_enabled !== false
                          ? "text-emerald-600"
                          : "text-zinc-500"
                      }
                    >
                      {form.gaze_tracking_enabled !== false ? "Bật" : "Tắt"}
                    </b>
                  </div>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full gap-2"
                  >
                    {submitting
                      ? "Đang xử lý..."
                      : isEdit
                        ? "Lưu thay đổi"
                        : createMode === "upload"
                          ? "Trích xuất & Đăng tin"
                          : "Đăng tin tuyển dụng"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate(`${basePath}/jobs`)}
                    className="w-full"
                  >
                    Hủy bỏ
                  </Button>
                </div>
              </Card>
            </div>
          </form>
        )}
      </div>
    </AppShell>
  );
}
