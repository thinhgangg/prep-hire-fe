import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  ExternalLink,
  FileSearch,
  Info,
  Lightbulb,
  MessageSquare,
  Quote,
  Save,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { getStaffBasePath } from "@/auth/types";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
} from "recharts";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/toast";
import { createNotification } from "@/services/adminApi";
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
import {
  fetchInterviewSessionDetail,
  getSessionReview,
  invalidateSessionsCache,
  loadInterviewSession,
  updateSessionReview,
  type InterviewReview,
  type InterviewSession,
} from "@/services/interviewApi";
import { computeAiEvaluation, isAsrHallucination } from "@/utils/aiEvaluation";
import { explainTurnEvaluation } from "@/utils/turnEvidenceExplainer";
import {
  PRIMARY_HR_DECISION_OPTIONS,
  formatFriendlyError,
  getHrDecisionLabel,
  getHrDecisionTone,
} from "@/utils/uiLabels";
import { VideoReport } from "./VideoReport";

function buildCandidateDecisionNotice(
  nextDecision: InterviewReview["decision"],
  jobTitle: string,
  overrideScore?: number | null,
  aiScore?: number | null,
): { title: string; message: string; inlineMessage: string } | null {
  const hasRealOverride =
    typeof overrideScore === "number" &&
    Number.isFinite(overrideScore) &&
    (aiScore == null || Math.round(overrideScore) !== Math.round(aiScore));
  const scoreSuffix = hasRealOverride
    ? ` Điểm tổng kết đã được cập nhật thành ${Math.round(overrideScore)}/100.`
    : "";
  if (nextDecision === "shortlisted") {
    return {
      title: "Hồ sơ phỏng vấn được đánh dấu Tiềm năng",
      message: `Nhà tuyển dụng đã đánh dấu phiên phỏng vấn vị trí ${jobTitle} của bạn là Tiềm năng và đang cân nhắc cho vòng tiếp theo.${scoreSuffix}`,
      inlineMessage: `Hồ sơ của bạn đang được cân nhắc cho vòng tiếp theo.${scoreSuffix}`,
    };
  }
  if (nextDecision === "interview_next") {
    return {
      title: "Chúc mừng! Bạn được mời vào vòng tiếp theo",
      message: `Phiên phỏng vấn vị trí ${jobTitle} của bạn đã đạt yêu cầu sơ tuyển. Nhà tuyển dụng đã đánh dấu Mời vòng tiếp.${scoreSuffix}`,
      inlineMessage: `Bạn đã đạt yêu cầu sơ tuyển và được mời tham gia vòng tiếp.${scoreSuffix}`,
    };
  }
  if (nextDecision === "hired") {
    return {
      title: "Cập nhật đề nghị tuyển dụng",
      message: `Nhà tuyển dụng đã cập nhật trạng thái Đề nghị tuyển dụng cho vị trí ${jobTitle}.${scoreSuffix}`,
      inlineMessage: `Nhà tuyển dụng đã cập nhật trạng thái Đề nghị tuyển dụng.${scoreSuffix}`,
    };
  }
  if (nextDecision === "rejected") {
    return {
      title: "Cập nhật kết quả phỏng vấn",
      message: `Nhà tuyển dụng đã hoàn tất xem xét phiên phỏng vấn vị trí ${jobTitle} của bạn. Xem chi tiết kết quả và gợi ý cải thiện trong báo cáo.${scoreSuffix}`,
      inlineMessage: `Nhà tuyển dụng đã hoàn tất xem xét. Hãy tham khảo gợi ý cải thiện bên dưới.${scoreSuffix}`,
    };
  }
  return null;
}

const DECISION_SELECT_STYLES: Record<InterviewReview["decision"], string> = {
  pending: "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100",
  shortlisted:
    "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100/70",
  interview_next:
    "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/70",
  hired:
    "border-emerald-400 bg-emerald-100 text-emerald-900 hover:bg-emerald-200/70",
  rejected: "border-red-300 bg-red-50 text-red-700 hover:bg-red-100/70",
};

const CANDIDATE_BANNER_STYLES: Record<InterviewReview["decision"], string> = {
  pending: "border-zinc-200 bg-zinc-50 text-zinc-700",
  shortlisted: "border-amber-200 bg-amber-50/70 text-amber-950",
  interview_next: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
  hired: "border-emerald-300 bg-emerald-50 text-emerald-950",
  rejected: "border-zinc-200 bg-zinc-50 text-zinc-800",
};

export function ReportContent({
  sessionId,
  session: propSession,
  candidateView = false,
  onBack,
  embedded = false,
  onReviewUpdated,
  onNextCandidate,
  fullReportPath,
}: {
  sessionId?: string;
  session?: InterviewSession | null;
  candidateView?: boolean;
  onBack?: () => void;
  embedded?: boolean;
  onReviewUpdated?: (review: InterviewReview) => void;
  onNextCandidate?: () => void;
  fullReportPath?: string;
}) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const basePath = getStaffBasePath(user?.role);
  const [tab, setTab] = useState("Tổng quan");
  const hasExplicitSessionId = Boolean(sessionId && sessionId !== "latest");
  const [session, setSession] = useState<InterviewSession | null>(() => {
    if (propSession) return propSession;
    if (hasExplicitSessionId) return null;
    return loadInterviewSession(sessionId);
  });
  const [loadingSession, setLoadingSession] = useState<boolean>(
    () => !propSession && hasExplicitSessionId,
  );
  const [sessionError, setSessionError] = useState<{
    status: number;
    message: string;
  } | null>(null);

  // HR Review state (persisted in PostgreSQL)
  const [shortlisted, setShortlisted] = useState<boolean>(
    Boolean(propSession?.review?.shortlisted),
  );
  const [decision, setDecision] = useState<InterviewReview["decision"]>(
    propSession?.review?.decision || "pending",
  );
  const [hrNotes, setHrNotes] = useState<string>(
    propSession?.review?.hr_notes || "",
  );
  const [overrideScore, setOverrideScore] = useState<string>(
    propSession?.review?.override_score != null
      ? String(propSession.review.override_score)
      : "",
  );
  const [overrideReason, setOverrideReason] = useState<string>(
    propSession?.review?.override_reason || "",
  );
  const [showOverrideEditor, setShowOverrideEditor] = useState<boolean>(
    Boolean(
      propSession?.review?.override_score != null ||
      propSession?.review?.override_reason,
    ),
  );
  const [savingReview, setSavingReview] = useState(false);

  const explicitSessionId =
    sessionId && sessionId !== "latest" ? sessionId : undefined;
  const effectiveSessionId = explicitSessionId || session?.session_id;

  useEffect(() => {
    let mounted = true;
    setTab("Tổng quan");
    setSessionError(null);
    setShortlisted(Boolean(propSession?.review?.shortlisted));
    setDecision(propSession?.review?.decision || "pending");
    setHrNotes(propSession?.review?.hr_notes || "");
    setOverrideScore(
      propSession?.review?.override_score != null
        ? String(propSession.review.override_score)
        : "",
    );
    setOverrideReason(propSession?.review?.override_reason || "");
    setShowOverrideEditor(
      Boolean(
        propSession?.review?.override_score != null ||
        propSession?.review?.override_reason,
      ),
    );
    if (propSession) {
      if (
        candidateView &&
        user?.user_id_num != null &&
        propSession.user_id != null &&
        propSession.user_id !== user.user_id_num
      ) {
        setSession(null);
        setSessionError({
          status: 403,
          message: "Bạn không có quyền truy cập kết quả phỏng vấn này.",
        });
      } else {
        setSession(propSession);
      }
      setLoadingSession(false);
      return;
    }
    if (sessionId && sessionId !== "latest") {
      setSession(null);
      setLoadingSession(true);
      fetchInterviewSessionDetail(sessionId)
        .then((res) => {
          if (!mounted) return;
          if (!res.ok) {
            setSession(null);
            setSessionError({ status: res.status, message: res.error });
            return;
          }
          const fetched = res.session;
          if (
            candidateView &&
            user?.user_id_num != null &&
            fetched.user_id != null &&
            fetched.user_id !== user.user_id_num
          ) {
            setSession(null);
            setSessionError({
              status: 403,
              message: "Bạn không có quyền truy cập kết quả phỏng vấn này.",
            });
            return;
          }
          setSession(fetched);
          if (fetched.review) {
            setShortlisted(Boolean(fetched.review.shortlisted));
            setDecision(fetched.review.decision || "pending");
            setHrNotes(fetched.review.hr_notes || "");
            setOverrideScore(
              fetched.review.override_score != null
                ? String(fetched.review.override_score)
                : "",
            );
            setOverrideReason(fetched.review.override_reason || "");
            if (
              fetched.review.override_score != null ||
              fetched.review.override_reason
            ) {
              setShowOverrideEditor(true);
            }
          }
        })
        .finally(() => {
          if (mounted) setLoadingSession(false);
        });
    } else {
      const localSession = loadInterviewSession();
      if (!localSession) {
        setSession(null);
        setSessionError({
          status: 404,
          message: "Chưa có phiên phỏng vấn nào để hiển thị.",
        });
      } else if (
        candidateView &&
        user?.user_id_num != null &&
        localSession.user_id != null &&
        localSession.user_id !== user.user_id_num
      ) {
        setSession(null);
        setSessionError({
          status: 403,
          message: "Bạn không có quyền truy cập kết quả phỏng vấn này.",
        });
      } else {
        setSession(localSession);
      }
      setLoadingSession(false);
    }
    return () => {
      mounted = false;
    };
  }, [sessionId, propSession, candidateView, user?.user_id_num]);

  // Hydrate HR review from DB for Admin/Recruiter
  useEffect(() => {
    if (candidateView || !effectiveSessionId || !session || sessionError) return;
    let mounted = true;
    getSessionReview(effectiveSessionId).then((rev) => {
      if (!mounted || !rev) return;
      setShortlisted(Boolean(rev.shortlisted));
      setDecision(rev.decision || "pending");
      setHrNotes(rev.hr_notes || "");
      setOverrideScore(
        rev.override_score != null ? String(rev.override_score) : "",
      );
      setOverrideReason(rev.override_reason || "");
      if (rev.override_score != null || rev.override_reason) {
        setShowOverrideEditor(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [candidateView, effectiveSessionId, session, sessionError]);

  const notifyCandidateDecision = async (
    nextDecision: InterviewReview["decision"],
    overrideVal?: number | null,
  ) => {
    const targetUserId = session?.user_id;
    if (
      candidateView ||
      !effectiveSessionId ||
      typeof targetUserId !== "number" ||
      targetUserId <= 0
    ) {
      return false;
    }
    const notice = buildCandidateDecisionNotice(
      nextDecision,
      evalData.jobTitle,
      overrideVal,
      evalData.overallScore,
    );
    if (!notice) return false;
    const created = await createNotification({
      user_id: targetUserId,
      title: notice.title,
      message: notice.message,
      category: "interview",
      link: `/app/results/${effectiveSessionId}`,
    });
    return Boolean(created);
  };

  const handleSelectDecision = async (
    nextDecision: InterviewReview["decision"],
  ) => {
    if (!effectiveSessionId || savingReview || nextDecision === decision)
      return;
    const prevDecision = decision;
    setSavingReview(true);
    try {
      const updated = await updateSessionReview(effectiveSessionId, {
        decision: nextDecision,
        shortlisted: nextDecision === "shortlisted",
      });
      setShortlisted(Boolean(updated.shortlisted));
      setDecision(updated.decision);
      setSession((prev) => (prev ? { ...prev, review: updated } : prev));
      invalidateSessionsCache();
      onReviewUpdated?.(updated);

      const notified =
        updated.decision !== prevDecision && updated.decision !== "pending"
          ? await notifyCandidateDecision(
              updated.decision,
              updated.override_score ?? null,
            )
          : false;

      if (updated.decision === "pending") {
        toast.success("Đã chuyển trạng thái về Chưa đánh giá.");
      } else {
        const label = getHrDecisionLabel(updated.decision);
        toast.success(
          notified
            ? `Đã chuyển sang "${label}" và gửi thông báo cho ứng viên.`
            : `Đã cập nhật trạng thái "${label}".`,
        );
      }
    } catch (err: unknown) {
      toast.error(
        formatFriendlyError(err, "Không thể cập nhật trạng thái đánh giá."),
      );
    } finally {
      setSavingReview(false);
    }
  };

  const handleSaveHrReview = async () => {
    if (!effectiveSessionId) return;
    const prevOverride = session?.review?.override_score ?? null;
    setSavingReview(true);
    try {
      const parsedOverride =
        overrideScore.trim() !== ""
          ? Math.max(0, Math.min(100, Number(overrideScore)))
          : null;
      const safeOverride =
        parsedOverride !== null && !Number.isNaN(parsedOverride)
          ? parsedOverride
          : null;
      const updated = await updateSessionReview(effectiveSessionId, {
        shortlisted: decision === "shortlisted",
        decision,
        hr_notes: hrNotes,
        override_score: safeOverride,
        override_reason: overrideReason,
      });
      setShortlisted(Boolean(updated.shortlisted));
      setDecision(updated.decision);
      setHrNotes(updated.hr_notes || "");
      setOverrideScore(
        updated.override_score != null ? String(updated.override_score) : "",
      );
      setOverrideReason(updated.override_reason || "");
      setSession((prev) => (prev ? { ...prev, review: updated } : prev));
      invalidateSessionsCache();
      onReviewUpdated?.(updated);

      const overrideChanged = (updated.override_score ?? null) !== prevOverride;
      if (updated.decision !== "pending" && overrideChanged) {
        await notifyCandidateDecision(
          updated.decision,
          updated.override_score ?? null,
        );
      }
      toast.success("Đã lưu ghi chú.");
    } catch (err: unknown) {
      toast.error(formatFriendlyError(err, "Không thể lưu ghi chú."));
    } finally {
      setSavingReview(false);
    }
  };

  if (loadingSession) {
    return (
      <Card className="rounded-2xl border border-zinc-200 bg-white p-12 text-center text-sm text-zinc-500">
        Đang tải kết quả phỏng vấn...
      </Card>
    );
  }

  if (sessionError || !session) {
    const isForbidden = sessionError?.status === 403;
    return (
      <Card className="mx-auto my-8 max-w-lg rounded-2xl border border-zinc-200 bg-white p-8 text-center">
        <div
          className={`mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full border ${
            isForbidden
              ? "border-red-200 bg-red-50 text-red-600"
              : "border-zinc-200 bg-zinc-50 text-zinc-500"
          }`}
        >
          {isForbidden ? (
            <ShieldAlert className="h-5 w-5" />
          ) : (
            <FileSearch className="h-5 w-5" />
          )}
        </div>
        <h2 className="m-0 text-lg font-bold text-zinc-950">
          {isForbidden
            ? "Không có quyền truy cập"
            : "Không tìm thấy kết quả phỏng vấn"}
        </h2>
        <p className="m-0 mt-2 text-sm leading-relaxed text-zinc-600">
          {sessionError?.message ||
            "Phiên phỏng vấn không tồn tại hoặc đã bị xóa."}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {candidateView ? (
            <>
              <Button
                variant="default"
                onClick={() => navigate("/app", { replace: true })}
              >
                Về trang chủ
              </Button>
              <Button
                variant="outline"
                onClick={() => navigate("/app/results", { replace: true })}
              >
                Kết quả của tôi
              </Button>
            </>
          ) : (
            <Button
              variant="default"
              onClick={() =>
                onBack
                  ? onBack()
                  : navigate(`${basePath}/reports`, { replace: true })
              }
            >
              Quay lại
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const evalData = computeAiEvaluation(session);
  const companyName =
    (session?.job_profile_json as any)?.company ||
    (session?.job_profile_json as any)?.company_name ||
    "";
  const jobLabel = companyName
    ? `${evalData.jobTitle} · ${companyName}`
    : evalData.jobTitle;

  const renderDecisionIcon = (value: InterviewReview["decision"]) => {
    if (value === "shortlisted") {
      return (
        <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" />
      );
    }
    if (value === "interview_next" || value === "hired") {
      return <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />;
    }
    if (value === "rejected") {
      return <XCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />;
    }
    return <Clock3 className="h-3.5 w-3.5 shrink-0 text-zinc-500" />;
  };

  const decisionSelect = (compact = false) => (
    <Select
      value={decision}
      disabled={savingReview}
      onValueChange={(v) =>
        void handleSelectDecision(v as InterviewReview["decision"])
      }
    >
      <SelectTrigger
        aria-label="Quyết định tuyển dụng"
        className={`w-auto min-w-[152px] gap-1.5 rounded-full font-medium shadow-none transition-colors ${
          compact ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-[13px]"
        } ${DECISION_SELECT_STYLES[decision]}`}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {PRIMARY_HR_DECISION_OPTIONS.map((opt) => (
          <SelectItem key={opt.value} value={opt.value}>
            <span className="inline-flex items-center gap-2">
              {renderDecisionIcon(opt.value)}
              <span>{opt.label}</span>
            </span>
          </SelectItem>
        ))}
        {decision === "hired" && (
          <SelectItem value="hired">
            <span className="inline-flex items-center gap-2">
              {renderDecisionIcon("hired")}
              <span>{getHrDecisionLabel("hired")}</span>
            </span>
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );

  return (
    <>
      {embedded ? (
        <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-xs backdrop-blur">
          <div className="min-w-0">
            <h2 className="m-0 truncate text-[16px] font-bold tracking-tight text-zinc-950">
              {evalData.candidateName}
            </h2>
            <p className="m-0 mt-0.5 truncate text-xs text-zinc-500">
              {session?.candidate_email
                ? `${session.candidate_email} · ${jobLabel}`
                : jobLabel}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {!candidateView && effectiveSessionId && decisionSelect(true)}
            {fullReportPath && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1 rounded-full text-xs"
                onClick={() => navigate(fullReportPath)}
              >
                <ExternalLink className="h-3.5 w-3.5" /> Toàn màn hình
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 rounded-full text-xs"
              onClick={() => window.print()}
              title="In / Tải PDF"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" /> PDF
            </Button>
            {onNextCandidate && (
              <Button
                type="button"
                variant="default"
                size="sm"
                className="h-8 gap-1 rounded-full text-xs"
                onClick={onNextCandidate}
              >
                Tiếp theo <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      ) : (
        <PageHeader
          title={candidateView ? "Kết quả của tôi" : evalData.candidateName}
          description={
            candidateView
              ? `${evalData.candidateName ? `${evalData.candidateName} · ` : ""}${jobLabel}`
              : jobLabel
          }
          backButton={
            onBack ? { onClick: onBack, label: "Quay lại" } : undefined
          }
          showNotifications={false}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {!candidateView && effectiveSessionId && decisionSelect(false)}
              {!candidateView && evalData.jobTitle && (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() =>
                    navigate(
                      `${basePath}/candidates?job=${encodeURIComponent(evalData.jobTitle)}${shortlisted ? "&tab=shortlisted" : ""}`,
                    )
                  }
                >
                  <Users /> Ứng viên vị trí này
                </Button>
              )}
              <Button
                variant="outline"
                size="lg"
                onClick={() => window.print()}
              >
                <ArrowDownToLine /> Tải PDF
              </Button>
            </div>
          }
        />
      )}

      <div className="mb-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-10 border border-zinc-200 bg-white p-1">
            {["Tổng quan", "Đánh giá câu hỏi", "Phân tích hình ảnh"].map(
              (t) => (
                <TabsTrigger key={t} value={t} className="px-4">
                  {t}
                </TabsTrigger>
              ),
            )}
          </TabsList>
        </Tabs>
      </div>

      {tab === "Tổng quan" ? (
        <Overview
          session={session}
          candidateView={candidateView}
          hrNotes={hrNotes}
          onHrNotesChange={setHrNotes}
          overrideScore={overrideScore}
          onOverrideScoreChange={setOverrideScore}
          overrideReason={overrideReason}
          onOverrideReasonChange={setOverrideReason}
          showOverrideEditor={showOverrideEditor}
          onToggleOverrideEditor={() => setShowOverrideEditor((v) => !v)}
          savingReview={savingReview}
          onSaveReview={handleSaveHrReview}
        />
      ) : tab === "Đánh giá câu hỏi" ? (
        <QuestionReview session={session} />
      ) : (
        <VideoReport sessionId={effectiveSessionId} />
      )}
    </>
  );
}

function Overview({
  session,
  candidateView,
  hrNotes,
  onHrNotesChange,
  overrideScore,
  onOverrideScoreChange,
  overrideReason,
  onOverrideReasonChange,
  showOverrideEditor,
  onToggleOverrideEditor,
  savingReview,
  onSaveReview,
}: {
  session?: InterviewSession | null;
  candidateView: boolean;
  hrNotes: string;
  onHrNotesChange: (val: string) => void;
  overrideScore: string;
  onOverrideScoreChange: (val: string) => void;
  overrideReason: string;
  onOverrideReasonChange: (val: string) => void;
  showOverrideEditor: boolean;
  onToggleOverrideEditor: () => void;
  savingReview: boolean;
  onSaveReview: () => void;
}) {
  const currentSession = session || loadInterviewSession();
  const isCurrentActiveSession =
    !currentSession?.session_id ||
    currentSession.session_id === sessionStorage.getItem("current_session_id");
  const history: any[] = (() => {
    if (!isCurrentActiveSession) return [];
    try {
      const h = sessionStorage.getItem("interview_turns_history");
      return h ? JSON.parse(h) : [];
    } catch {
      return [];
    }
  })();

  const evalData = computeAiEvaluation(currentSession, history);
  const hrOverrideScore = currentSession?.review?.override_score;
  const effectiveOverallScore =
    hrOverrideScore != null
      ? Math.round(hrOverrideScore)
      : evalData.overallScore;

  const radarData = [
    { axis: "Chuyên môn", score: evalData.competencies[0]?.score ?? 0 },
    { axis: "Tư duy", score: evalData.competencies[1]?.score ?? 0 },
    { axis: "Dẫn chứng", score: evalData.competencies[2]?.score ?? 0 },
    { axis: "Giao tiếp", score: evalData.competencies[3]?.score ?? 0 },
    { axis: "Phù hợp vị trí", score: evalData.competencies[4]?.score ?? 0 },
  ];

  const scoreTone =
    effectiveOverallScore >= 80
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : effectiveOverallScore >= 50
        ? "border-amber-200 bg-amber-50 text-amber-700"
        : "border-red-200 bg-red-50 text-red-700";

  const candidateDecision = currentSession?.review?.decision;
  const isScoreOverridden =
    hrOverrideScore != null &&
    Math.round(hrOverrideScore) !== evalData.overallScore;
  const candidateNotice =
    candidateView && candidateDecision && candidateDecision !== "pending"
      ? buildCandidateDecisionNotice(
          candidateDecision,
          evalData.jobTitle,
          hrOverrideScore ?? null,
          evalData.overallScore,
        )
      : null;

  return (
    <div className="space-y-5">
      {/* Score Hero */}
      <Card className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          <div className="flex items-center justify-center lg:col-span-2">
            <div
              className={`flex h-28 w-28 flex-col items-center justify-center rounded-full border-4 ${scoreTone}`}
            >
              <span className="text-3xl font-bold leading-none tabular-nums">
                {effectiveOverallScore}
              </span>
              <span className="mt-1 text-xs font-medium opacity-75">/ 100</span>
            </div>
          </div>

          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="m-0 text-xl font-bold text-zinc-950">
                {evalData.levelText}
              </h2>
              {isScoreOverridden && (
                <Badge variant="secondary" className="text-xs">
                  Nhà tuyển dụng đã điều chỉnh (Điểm AI gốc: {evalData.overallScore})
                </Badge>
              )}
            </div>
            {/* Candidate-facing HR Decision Feedback (inline inside Score Hero, NEVER exposes hr_notes) */}
            {candidateNotice && candidateDecision && (
              <div
                className={`flex flex-wrap items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${CANDIDATE_BANNER_STYLES[candidateDecision]}`}
              >
                <Badge
                  variant={getHrDecisionTone(candidateDecision)}
                  className="rounded-full text-[11px]"
                >
                  {getHrDecisionLabel(candidateDecision)}
                </Badge>
                <span>
                  <span className="font-semibold">
                    Phản hồi từ Nhà tuyển dụng:{" "}
                  </span>
                  {candidateNotice.inlineMessage}
                </span>
              </div>
            )}
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <span className="font-semibold">Đề xuất của AI: </span>
                {evalData.recommendation}
              </div>
            </div>
            {currentSession?.review?.override_reason && (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs text-zinc-700">
                <span className="font-semibold text-zinc-900">
                  Lý do điều chỉnh điểm:{" "}
                </span>
                {currentSession.review.override_reason}
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 border-t border-zinc-100 pt-4 lg:col-span-3 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Số câu trả lời
              </div>
              <div className="mt-0.5 text-sm font-bold text-zinc-900 tabular-nums">
                {evalData.answeredCount} câu
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Độ tin cậy
              </div>
              <div className="mt-0.5 text-sm font-bold text-zinc-900 tabular-nums">
                {evalData.confidence}%
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Nguồn đánh giá
              </div>
              <div className="mt-0.5 text-sm font-bold text-zinc-900">
                {hrOverrideScore != null ? "HR & Hệ thống AI" : "Hệ thống AI"}
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Competency Bars + Recharts Radar */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-7">
          <h3 className="mb-4 text-base font-bold text-zinc-950">
            Điểm 5 nhóm năng lực cốt lõi
          </h3>
          <div className="space-y-4">
            {evalData.competencies.map((comp) => {
              const barColor =
                comp.score >= 80
                  ? "bg-emerald-500"
                  : comp.score >= 60
                    ? "bg-amber-500"
                    : "bg-red-500";
              return (
                <div key={comp.key}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold text-zinc-900">
                      {comp.label}
                    </span>
                    <span className="text-[13px] font-bold text-emerald-700 tabular-nums">
                      {comp.score}
                      <span className="text-[11px] font-normal text-zinc-400">
                        /100
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${barColor}`}
                      style={{ width: `${comp.score}%` }}
                    />
                  </div>

                  <div className="flex justify-between mt-1 text-[11px] text-zinc-500">
                    <span>{comp.desc}</span>
                    <span className="italic">{comp.level}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-5">
          <h3 className="mb-4 text-base font-bold text-zinc-950">
            Bản đồ năng lực
          </h3>
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} cx="50%" cy="50%" outerRadius="72%">
                <PolarGrid stroke="#e4e4e7" />
                <PolarAngleAxis
                  dataKey="axis"
                  tick={{ fill: "#3f3f46", fontSize: 12, fontWeight: 500 }}
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tickCount={5}
                  tick={{ fill: "#a1a1aa", fontSize: 10 }}
                />
                <Radar
                  name="Điểm năng lực"
                  dataKey="score"
                  stroke="#059669"
                  fill="#10b981"
                  fillOpacity={0.28}
                  strokeWidth={2}
                />
                <RechartsTooltip
                  formatter={(v) => [`${v}/100`, "Điểm"]}
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid #e4e4e7",
                    fontSize: 12,
                  }}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Strengths & Improvements */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <TrendingUp className="h-4 w-4" />
            </span>
            <h3 className="m-0 text-sm font-bold text-zinc-950">
              Điểm mạnh nổi bật
            </h3>
          </div>
          <ul className="m-0 space-y-2 pl-5 text-sm leading-relaxed text-zinc-700">
            {evalData.strengths.map((str, i) => (
              <li key={i}>{str}</li>
            ))}
          </ul>
        </Card>

        <Card className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Lightbulb className="h-4 w-4" />
            </span>
            <h3 className="m-0 text-sm font-bold text-zinc-950">
              Gợi ý cải thiện theo dữ liệu
            </h3>
          </div>
          <ul className="m-0 space-y-2 pl-5 text-sm leading-relaxed text-zinc-700">
            {evalData.improvements.map((imp, i) => (
              <li key={i}>{imp}</li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Internal HR Notes & Collapsible Score Override (Admin / Recruiter only) */}
      {!candidateView && currentSession?.session_id && (
        <Card className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="m-0 text-base font-bold text-zinc-950">
                Ghi chú của Nhà tuyển dụng
              </h3>
              <p className="m-0 mt-0.5 text-xs text-zinc-500">
                Chỉ hiển thị với Nhà tuyển dụng và Quản trị viên, không hiển thị
                cho ứng viên.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleOverrideEditor}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-500" />
              <span>
                {overrideScore.trim() !== ""
                  ? `Điểm điều chỉnh: ${overrideScore}/100`
                  : "Điều chỉnh điểm AI"}
              </span>
              {showOverrideEditor ? (
                <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>
          </div>

          {showOverrideEditor && (
            <div className="mb-4 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Điểm điều chỉnh (0–100)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={0.5}
                    value={overrideScore}
                    onChange={(e) => onOverrideScoreChange(e.target.value)}
                    placeholder="Để trống = dùng điểm AI"
                    className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    Lý do điều chỉnh
                  </label>
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => onOverrideReasonChange(e.target.value)}
                    placeholder="Ví dụ: Ứng viên trả lời đúng ý nhưng nhận diện giọng nói bị nhầm thuật ngữ..."
                    className="h-9 w-full rounded-lg border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                  />
                </div>
              </div>
              {(overrideScore.trim() !== "" ||
                overrideReason.trim() !== "") && (
                <div className="mt-2.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      onOverrideScoreChange("");
                      onOverrideReasonChange("");
                    }}
                    className="cursor-pointer border-0 bg-transparent p-0 text-xs font-medium text-zinc-500 hover:text-zinc-900 hover:underline"
                  >
                    Đặt lại về điểm AI
                  </button>
                </div>
              )}
            </div>
          )}

          <textarea
            rows={3}
            value={hrNotes}
            onChange={(e) => onHrNotesChange(e.target.value)}
            placeholder="Nhập nhận xét nội bộ về ứng viên, điểm cần hỏi sâu ở vòng sau..."
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 p-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:outline-none"
          />

          <div className="mt-3 flex justify-end">
            <Button
              type="button"
              size="sm"
              disabled={savingReview}
              onClick={onSaveReview}
            >
              <Save className="h-3.5 w-3.5" />
              {savingReview ? "Đang lưu..." : "Lưu ghi chú"}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}

const LEGACY_ANSWER_PLACEHOLDER =
  /^(Tôi xin phép bỏ qua câu hỏi này\.|Tôi chưa có câu trả lời cụ thể cho câu hỏi này\.)$/i;

function QuestionReview({
  session: propSession,
}: {
  session?: InterviewSession | null;
}) {
  const [activeTurn, setActiveTurn] = useState(0);
  const session = propSession || loadInterviewSession();
  const isCurrentActiveSession =
    !session?.session_id ||
    session.session_id === sessionStorage.getItem("current_session_id");

  const historyTurns: any[] = (() => {
    if (!isCurrentActiveSession) return [];
    try {
      const h = sessionStorage.getItem("interview_turns_history");
      return h ? JSON.parse(h) : [];
    } catch {
      return [];
    }
  })();

  const evalData = computeAiEvaluation(session, historyTurns);
  const totalExpected =
    session?.max_questions ||
    Math.max(session?.turns?.length || 0, historyTurns.length || 0, 1);

  const rawSessionTurns = session?.turns || [];
  const maxTurns = Math.max(rawSessionTurns.length, historyTurns.length);

  const turnsToDisplay = Array.from({ length: maxTurns }, (_, idx) => {
    const fromHistory = historyTurns[idx];
    const fromSession = rawSessionTurns[idx];

    const question =
      fromHistory?.question ||
      fromSession?.question ||
      (fromSession as any)?.question_text ||
      (idx === 0 ? sessionStorage.getItem("current_question_text") : null) ||
      `Câu hỏi ${idx + 1}`;

    const stage = fromHistory?.stage || fromSession?.stage || "technical";

    const criterion = fromHistory?.criterion || fromSession?.criterion || null;

    const recordedAnswer = fromSession
      ? fromSession.answer || (fromSession as any).answer_text || null
      : fromHistory?.answer || null;
    const answer =
      isAsrHallucination(recordedAnswer) ||
      LEGACY_ANSWER_PLACEHOLDER.test(recordedAnswer?.trim() || "")
        ? null
        : recordedAnswer;

    const evidenceObj =
      fromSession?.answer_evidence ||
      fromHistory?.answer_evidence ||
      (fromSession as any)?.answer_scores_json ||
      null;

    const rawScores =
      (evidenceObj?.scores && Object.keys(evidenceObj.scores).length > 0
        ? evidenceObj.scores
        : evidenceObj?.applicable_scores) ||
      fromHistory?.scores ||
      null;

    const applicableCriteria = evidenceObj?.applicable_criteria || null;

    // Fallback extraction from question_candidates if session came from older localStorage cache
    const selectedCand = Array.isArray(
      (fromSession as any)?.question_candidates,
    )
      ? (fromSession as any).question_candidates.find(
          (c: any) => c?.selected,
        ) || (fromSession as any).question_candidates[0]
      : null;

    const detail = explainTurnEvaluation({
      turnIndex: idx + 1,
      stage,
      criterion: criterion || selectedCand?.criterion || null,
      question,
      answer,
      expectedSignal:
        fromSession?.expected_signal ||
        fromHistory?.expected_signal ||
        selectedCand?.expected_signal ||
        null,
      requiredSignals:
        fromSession?.required_signals ||
        fromHistory?.required_signals ||
        selectedCand?.required_signals ||
        [],
      bonusSignals:
        fromSession?.bonus_signals ||
        fromHistory?.bonus_signals ||
        selectedCand?.bonus_signals ||
        [],
      rawScores,
      applicableCriteria,
      isNonAnswerFlag: Boolean(evidenceObj?.is_non_answer),
    });

    return {
      turnIndex: idx + 1,
      stage,
      criterion,
      question,
      answer,
      detail,
    };
  });

  if (turnsToDisplay.length === 0) {
    return (
      <Card className="rounded-2xl border border-zinc-200 bg-white px-6 py-14 text-center text-[15px] text-zinc-500">
        Chưa có câu hỏi nào được ghi nhận trong phiên phỏng vấn này.
      </Card>
    );
  }

  const safeIdx = Math.min(activeTurn, turnsToDisplay.length - 1);
  const current = turnsToDisplay[safeIdx] || turnsToDisplay[0];
  const d = current.detail;

  const toneBadgeClasses = {
    emerald: "border-emerald-200 bg-emerald-50 text-emerald-800",
    sky: "border-teal-200 bg-teal-50 text-teal-800",
    amber: "border-amber-200 bg-amber-50 text-amber-800",
    red: "border-red-200 bg-red-50 text-red-700",
  }[d.verdictTone];

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left Question Selector */}
      <Card className="h-fit rounded-2xl border border-zinc-200 bg-white p-3.5 lg:col-span-4">
        <div className="mb-2.5 flex items-center justify-between px-2">
          <span className="text-sm font-semibold text-zinc-950">
            Danh sách câu hỏi ({turnsToDisplay.length})
          </span>
          <span className="text-xs font-medium text-zinc-500 tabular-nums">
            TB: {evalData.overallScore}/100
          </span>
        </div>
        <div className="flex flex-col gap-1">
          {turnsToDisplay.map((t, idx) => {
            const isActive = safeIdx === idx;
            const sc = t.detail.turnScore100;
            const pillStyle =
              sc >= 80
                ? "bg-emerald-50 text-emerald-700"
                : sc >= 65
                  ? "bg-teal-50 text-teal-700"
                  : sc >= 50
                    ? "bg-amber-50 text-amber-700"
                    : "bg-red-50 text-red-700";
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveTurn(idx)}
                className={
                  isActive
                    ? "flex w-full items-center gap-3 rounded-xl bg-zinc-900 px-3 py-2.5 text-left text-white transition-colors cursor-pointer"
                    : "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-100/80 cursor-pointer"
                }
              >
                <span
                  className={
                    isActive
                      ? "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15 text-xs font-semibold text-white tabular-nums"
                      : "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-xs font-semibold text-zinc-600 tabular-nums"
                  }
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={
                        isActive
                          ? "truncate text-sm font-medium text-white"
                          : "truncate text-sm font-medium text-zinc-900"
                      }
                    >
                      Câu {idx + 1}
                    </span>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                        isActive ? "bg-white/20 text-white" : pillStyle
                      }`}
                    >
                      {sc}/100
                    </span>
                  </div>
                  <div
                    className={
                      isActive
                        ? "truncate text-xs text-zinc-300"
                        : "truncate text-xs text-zinc-500"
                    }
                  >
                    {t.detail.targetCompetencyLabel}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Right Detail & Evidence Breakdown */}
      <Card className="rounded-2xl border border-zinc-200 bg-white p-6 lg:col-span-8 space-y-5">
        {/* Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="text-xs font-semibold">
              Câu {safeIdx + 1} · {d.stageLabel}
            </Badge>
            <Badge variant="outline" className="text-xs text-zinc-600">
              {d.targetCompetencyLabel}
            </Badge>
          </div>
          <div
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1 text-sm font-bold tabular-nums ${toneBadgeClasses}`}
          >
            <span>{d.turnScore100}/100</span>
            <span className="text-xs font-medium opacity-80">
              · {d.verdictLabel.split("·")[0].trim()}
            </span>
          </div>
        </div>

        {/* Question */}
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Câu hỏi phỏng vấn
          </div>
          <h2 className="m-0 mt-1.5 text-base font-semibold leading-relaxed text-zinc-950">
            {current.question}
          </h2>
        </div>

        {/* Candidate Answer */}
        {current.answer && (
          <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
            <div className="mb-1.5 flex items-center justify-between text-xs text-zinc-500">
              <span className="font-semibold uppercase tracking-wide">
                Câu trả lời của ứng viên
              </span>
              {d.wordCount > 0 && (
                <span className="tabular-nums">{d.wordCount} từ</span>
              )}
            </div>
            <p className="m-0 text-sm leading-relaxed text-zinc-800">
              {current.answer}
            </p>
          </div>
        )}

        {/* AI Summary */}
        <div className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
            Nhận xét của AI
          </div>
          <p className="m-0 mt-1 text-sm leading-relaxed text-zinc-700">
            <span className="font-semibold text-zinc-950">
              {d.verdictLabel}:{" "}
            </span>
            {d.verdictSummary}
          </p>
        </div>

        {/* Strengths & Gaps */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-emerald-800">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Điểm cộng ({d.positiveEvidences.length})
            </div>
            {d.positiveEvidences.length === 0 ? (
              <p className="m-0 text-xs text-zinc-500">
                Chưa ghi nhận điểm cộng nổi bật ở câu này.
              </p>
            ) : (
              <ul className="m-0 space-y-2 pl-4 text-xs leading-relaxed text-zinc-700">
                {d.positiveEvidences.map((ev, i) => (
                  <li key={i}>
                    <span className="font-semibold text-zinc-900">
                      {ev.criterionTag}:{" "}
                    </span>
                    {ev.explanation}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-amber-200/80 bg-amber-50/30 p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              Cần cải thiện ({d.limitationEvidences.length})
            </div>
            {d.limitationEvidences.length === 0 ? (
              <p className="m-0 text-xs text-zinc-600">
                Câu trả lời đã đáp ứng tốt các yêu cầu trọng tâm.
              </p>
            ) : (
              <ul className="m-0 space-y-2 pl-4 text-xs leading-relaxed text-zinc-700">
                {d.limitationEvidences.map((ev, i) => (
                  <li key={i}>
                    <span className="font-semibold text-zinc-900">
                      {ev.criterionTag}:{" "}
                    </span>
                    {ev.explanation}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Collapsible Technical Details (Expected Signal + 7 Criteria) */}
        <details className="group rounded-xl border border-zinc-200 bg-zinc-50/50">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-semibold text-zinc-700 hover:text-zinc-950">
            <span>
              Xem chi tiết {d.criteriaBreakdown.length} tiêu chí chấm điểm & tín
              hiệu kỳ vọng
            </span>
            <span className="text-zinc-400 transition-transform group-open:rotate-90">
              <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </summary>

          <div className="space-y-4 border-t border-zinc-200 bg-white p-4 rounded-b-xl">
            {d.expectedSignalText && (
              <div className="rounded-lg bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-700">
                <span className="font-semibold text-zinc-900">
                  Tín hiệu kỳ vọng:{" "}
                </span>
                {d.expectedSignalText}
              </div>
            )}

            {d.signalChecklist.length > 0 && (
              <div className="space-y-1.5">
                {d.signalChecklist.map((chk, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-lg border border-zinc-100 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {chk.status === "matched" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : chk.status === "partial" ? (
                        <Info className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 shrink-0 text-red-500" />
                      )}
                      <span className="truncate font-medium text-zinc-800">
                        {chk.signal}
                      </span>
                    </div>
                    <span className="shrink-0 text-[11px] font-medium text-zinc-500">
                      {chk.statusLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {d.criteriaBreakdown.map((crit) => (
                <div
                  key={crit.key}
                  className="rounded-lg border border-zinc-200/80 p-3 text-xs"
                >
                  <div className="flex items-center justify-between font-semibold text-zinc-900">
                    <span>{crit.label}</span>
                    <span className="tabular-nums">
                      {crit.score5.toFixed(1)}/5,0
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
                    <div
                      className={`h-full rounded-full ${
                        crit.score5 >= 4.0
                          ? "bg-emerald-500"
                          : crit.score5 >= 3.0
                            ? "bg-amber-500"
                            : "bg-red-500"
                      }`}
                      style={{ width: `${Math.max(8, crit.score100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </details>
      </Card>
    </div>
  );
}
