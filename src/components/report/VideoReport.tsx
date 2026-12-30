import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  Download,
  Eye,
  EyeOff,
  Film,
  Play,
  ScanFace,
  ShieldAlert,
  ShieldCheck,
  Users,
  UserX,
} from "lucide-react";
import { KpiCard } from "@/components/dashboard/KpiCard";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  getLocalViolationClipPreviews,
  getSessionEvidenceVideo,
  type SessionViolationClip,
} from "@/services/evidenceApi";
import {
  buildPersistedGazePayload,
  persistedGazeToReportResult,
  type GazeEvent,
  type GazeReportResult,
} from "@/services/gazeTracker";
import {
  getSessionGazeReport,
  saveSessionGazeReport,
} from "@/services/interviewApi";
import {
  getIntegrityRankMeta,
  INTEGRITY_DISCLAIMER,
  INTEGRITY_RUBRIC,
  type IntegrityRank,
} from "@/utils/integrityRubric";
import {
  getIntegrityRankLabel,
  getInterviewStageLabel,
} from "@/utils/uiLabels";

function loadLocalSessionGaze(sessionId?: string): GazeReportResult | null {
  if (!sessionId || sessionId === "latest") return null;
  try {
    const byId = localStorage.getItem(`gaze_result_${sessionId}`);
    return byId ? (JSON.parse(byId) as GazeReportResult) : null;
  } catch {
    return null;
  }
}

function formatBytes(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function rankBadgeVariant(
  rank: IntegrityRank,
): "success" | "warning" | "destructive" {
  if (rank === "HIGH") return "success";
  if (rank === "MEDIUM") return "warning";
  return "destructive";
}

function rankCircleClasses(rank: IntegrityRank): string {
  if (rank === "HIGH") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (rank === "MEDIUM") {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-red-200 bg-red-50 text-red-700";
}

export function VideoReport({ sessionId }: { sessionId?: string }) {
  const [gazeData, setGazeData] = useState<GazeReportResult | null>(() =>
    loadLocalSessionGaze(sessionId),
  );
  const [loading, setLoading] = useState<boolean>(
    () =>
      Boolean(sessionId && sessionId !== "latest") &&
      !loadLocalSessionGaze(sessionId),
  );
  const [remoteClips, setRemoteClips] = useState<SessionViolationClip[]>([]);
  const [localClips, setLocalClips] = useState<SessionViolationClip[]>(() =>
    getLocalViolationClipPreviews(sessionId),
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [loadingClips, setLoadingClips] = useState<boolean>(
    () =>
      Boolean(sessionId && sessionId !== "latest") &&
      getLocalViolationClipPreviews(sessionId).length === 0,
  );
  const [selectedSnapshot, setSelectedSnapshot] = useState<GazeEvent | null>(
    null,
  );
  const [activeClipEvent, setActiveClipEvent] = useState<GazeEvent | null>(
    null,
  );
  const [filterMode, setFilterMode] = useState<"all" | "evidence">("all");

  const videoCardRef = useRef<HTMLDivElement | null>(null);
  const videoPlayerRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    let mounted = true;
    const local = loadLocalSessionGaze(sessionId);
    setGazeData(local);

    const cachedClips = getLocalViolationClipPreviews(sessionId);
    setLocalClips(cachedClips);
    setRemoteClips([]);
    setSelectedClipId(cachedClips[0]?.clip_id || null);
    setActiveClipEvent(null);

    if (!sessionId || sessionId === "latest") {
      setLoading(false);
      setLoadingClips(false);
      return;
    }

    setLoading(!local);
    setLoadingClips(cachedClips.length === 0);

    getSessionGazeReport(sessionId)
      .then((remote) => {
        if (!mounted) return;
        const localHasData = Boolean(
          local &&
            ((local.camera_active && local.face_frames > 0) ||
              local.events.length > 0),
        );
        if (remote) {
          const mapped = persistedGazeToReportResult(remote);
          const remoteHasData = Boolean(
            (mapped.camera_active && mapped.face_frames > 0) ||
              mapped.events.length > 0,
          );
          if (remoteHasData || !localHasData) {
            setGazeData(mapped);
            if (remoteHasData) {
              try {
                localStorage.setItem(
                  `gaze_result_${sessionId}`,
                  JSON.stringify(mapped),
                );
              } catch {}
            }
          } else if (local) {
            // Self-heal stale 0-frame stub left in DB by an earlier premature stop()
            void saveSessionGazeReport(
              sessionId,
              buildPersistedGazePayload(local),
            ).catch(() => {});
          }
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    getSessionEvidenceVideo(sessionId)
      .then((vid) => {
        if (!mounted) return;
        if (vid?.clips && vid.clips.length > 0) {
          setRemoteClips(vid.clips);
          setSelectedClipId((prev) => prev || vid.clips![0].clip_id);
        }
      })
      .finally(() => {
        if (mounted) setLoadingClips(false);
      });

    return () => {
      mounted = false;
    };
  }, [sessionId]);

  // Merge remote signed violation clips with local in-memory previews (remote takes precedence)
  const mergedClips: SessionViolationClip[] = (() => {
    const byId = new Map<string, SessionViolationClip>();
    for (const c of localClips) {
      byId.set(c.clip_id, c);
    }
    for (const c of remoteClips) {
      const existing = byId.get(c.clip_id);
      byId.set(c.clip_id, {
        ...existing,
        ...c,
        duration_sec: c.duration_sec ?? existing?.duration_sec ?? null,
        thumbnail_signed_url:
          c.thumbnail_signed_url || existing?.thumbnail_signed_url || null,
      });
    }
    return Array.from(byId.values()).sort((a, b) =>
      a.clip_id.localeCompare(b.clip_id),
    );
  })();

  const clipById = new Map<string, SessionViolationClip>();
  const clipByPath = new Map<string, SessionViolationClip>();
  for (const c of mergedClips) {
    clipById.set(c.clip_id, c);
    if (c.clip_path) clipByPath.set(c.clip_path, c);
  }

  const resolveEventClip = (ev: GazeEvent): SessionViolationClip | null => {
    if (ev.eventId && clipById.has(ev.eventId)) {
      return clipById.get(ev.eventId)!;
    }
    if (ev.clipPath && clipByPath.has(ev.clipPath)) {
      return clipByPath.get(ev.clipPath)!;
    }
    return null;
  };

  const resolveEventThumbnail = (ev: GazeEvent): string | null => {
    const clip = resolveEventClip(ev);
    if (clip?.thumbnail_signed_url) return clip.thumbnail_signed_url;
    return ev.snapshotUrl || null;
  };

  const hasClips = mergedClips.length > 0;
  const activeClip =
    mergedClips.find((c) => c.clip_id === selectedClipId) ||
    mergedClips[0] ||
    null;
  const activeClipUrl = activeClip?.signed_url || null;
  const totalClipsBytes = mergedClips.reduce(
    (sum, c) => sum + (c.size_bytes || 0),
    0,
  );
  const hasCameraData = Boolean(
    gazeData && (gazeData.camera_active ?? gazeData.face_presence_pct > 0),
  );
  const presencePct = hasCameraData ? `${gazeData!.face_presence_pct}%` : "--";
  const straightPct = hasCameraData
    ? `${gazeData!.looking_straight_pct}%`
    : "--";
  const awayPct = hasCameraData ? `${gazeData!.looking_away_pct}%` : "--";
  const notDetectedPct = hasCameraData
    ? `${gazeData!.not_detected_pct}%`
    : "--";

  const integrity = hasCameraData ? gazeData?.integrity || null : null;
  const events: GazeEvent[] = hasCameraData ? gazeData?.events || [] : [];
  const evidenceCount = events.filter((e) =>
    Boolean(resolveEventClip(e) || e.snapshotUrl),
  ).length;
  const displayedEvents =
    filterMode === "evidence"
      ? events.filter((e) => Boolean(resolveEventClip(e) || e.snapshotUrl))
      : events;

  const playViolationClip = (ev: GazeEvent, clip: SessionViolationClip) => {
    setSelectedClipId(clip.clip_id);
    setActiveClipEvent(ev);
    setSelectedSnapshot(null);

    videoCardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });

    const playFromStart = () => {
      const player = videoPlayerRef.current;
      if (!player) return;
      try {
        player.currentTime = 0;
        void player.play().catch(() => {});
      } catch {}
    };

    if (activeClip?.clip_id === clip.clip_id) {
      playFromStart();
    } else {
      setTimeout(playFromStart, 80);
    }
  };

  const handleOpenEventClip = (ev: GazeEvent) => {
    const matchedClip = resolveEventClip(ev);
    if (matchedClip && matchedClip.signed_url) {
      playViolationClip(ev, matchedClip);
    }
  };

  if (loading) {
    return (
      <Card className="rounded-2xl border border-zinc-200 bg-white p-10 text-center text-sm text-zinc-500">
        Đang tải dữ liệu phân tích ánh mắt & độ trung thực...
      </Card>
    );
  }

  const totalClipsSizeLabel = formatBytes(totalClipsBytes);

  return (
    <div className="space-y-5">
      {/* Integrity Rubric Scorecard */}
      {integrity && integrity.totalQuestionsScored > 0 && (
        <Card className="rounded-2xl border border-zinc-200 bg-white p-6">
          <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="flex items-center justify-center lg:col-span-2">
              <div
                className={`flex h-24 w-24 flex-col items-center justify-center rounded-full border-4 ${rankCircleClasses(integrity.rank)}`}
              >
                <span className="text-2xl font-bold leading-none tabular-nums">
                  {integrity.overallScore}
                </span>
                <span className="mt-1 text-[11px] font-medium opacity-75">
                  / 100
                </span>
              </div>
            </div>

            <div className="space-y-2 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="m-0 text-base font-bold text-zinc-950">
                  Điểm độ trung thực phiên phỏng vấn
                </h3>
                <Badge
                  variant={rankBadgeVariant(integrity.rank)}
                  className="rounded-full text-xs"
                >
                  {getIntegrityRankMeta(integrity.rank).label}
                </Badge>
                {integrity.hasSecondPerson && (
                  <Badge variant="destructive" className="rounded-full text-xs">
                    <Users className="mr-1 h-3 w-3" /> Có người thứ hai
                  </Badge>
                )}
              </div>
              <p className="m-0 text-sm text-zinc-600">
                {getIntegrityRankMeta(integrity.rank).guidance}
              </p>
              <p className="m-0 text-xs text-zinc-500">
                {integrity.disclaimer || INTEGRITY_DISCLAIMER}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-zinc-100 pt-4 lg:col-span-3 lg:grid-cols-1 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Số câu đã chấm
                </div>
                <div className="mt-0.5 text-sm font-bold text-zinc-900 tabular-nums">
                  {integrity.totalQuestionsScored} câu
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Phạt vi phạm
                </div>
                <div className="mt-0.5 text-sm font-bold text-red-600 tabular-nums">
                  -{integrity.totalPEvents} điểm
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Phạt liếc ngắn
                </div>
                <div className="mt-0.5 text-sm font-bold text-amber-600 tabular-nums">
                  -{integrity.totalPFocus} điểm
                </div>
              </div>
            </div>
          </div>

          {integrity.hasSecondPerson && (
            <Alert variant="destructive" className="mt-4">
              <ShieldAlert className="h-4 w-4" />
              <AlertDescription>
                Hệ thống phát hiện có từ 2 khuôn mặt trong khung hình kéo dài từ
                1,5 giây trở lên — xếp hạng tự động hạ xuống mức <b>Thấp</b> để
                nhà tuyển dụng ưu tiên kiểm tra lại mốc video bên dưới.
              </AlertDescription>
            </Alert>
          )}

          {/* Per-question rubric breakdown table (collapsible) */}
          <details className="mt-5 rounded-xl border border-zinc-200 bg-zinc-50/50">
            <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-zinc-700 hover:text-zinc-950">
              Xem chi tiết điểm tập trung theo từng câu (
              {integrity.questions.length} câu) & công thức tính
            </summary>
            <div className="border-t border-zinc-200 bg-white p-3 rounded-b-xl">
              <div className="overflow-x-auto rounded-lg border border-zinc-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      <th className="px-4 py-2.5">Câu hỏi</th>
                      <th className="px-4 py-2.5 text-right">Thời lượng</th>
                      <th className="px-4 py-2.5 text-right">Nhìn thẳng*</th>
                      <th className="px-4 py-2.5 text-right">Vi phạm</th>
                      <th className="px-4 py-2.5 text-right">Liếc ngắn</th>
                      <th className="px-4 py-2.5 text-right">Điểm câu</th>
                      <th className="px-4 py-2.5 text-right">Xếp hạng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {integrity.questions.map((q) => (
                      <tr key={q.questionIndex} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-2.5 font-medium text-zinc-900">
                          Câu {q.questionIndex}
                          {q.hasSecondPerson && (
                            <span className="ml-2 inline-flex items-center gap-0.5 rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                              <AlertTriangle className="h-2.5 w-2.5" /> 2 mặt
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right text-zinc-600 tabular-nums">
                          {q.totalDurationSec}s
                        </td>
                        <td className="px-4 py-2.5 text-right text-zinc-700 tabular-nums">
                          {Math.round(q.straightRatioOnUnpenalized * 100)}%
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-red-600 tabular-nums">
                          {q.pEvents > 0 ? `-${q.pEvents}` : "0"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium text-amber-600 tabular-nums">
                          {q.pFocus > 0 ? `-${q.pFocus}` : "0"}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold text-zinc-950 tabular-nums">
                          {q.score}/100
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <Badge
                            variant={rankBadgeVariant(q.rank)}
                            className="rounded-full text-[10px]"
                          >
                            {getIntegrityRankLabel(q.rank)}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="m-0 mt-2.5 text-[11px] text-zinc-400">
                * Tỷ lệ nhìn thẳng ở Bước 2 chỉ tính trên thời gian chưa bị phạt
                ở Bước 1 (tránh phạt 2 lần cùng một đoạn). Nếu dưới 80% sẽ phạt
                (0.80 − tỷ lệ) × 50.
              </p>
            </div>
          </details>
        </Card>
      )}

      {/* Raw Gaze KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Khuôn mặt hiện diện"
          value={presencePct}
          badgeText={
            hasCameraData
              ? gazeData!.face_presence_pct >= 85
                ? "Ổn định"
                : gazeData!.face_presence_pct >= 65
                  ? "Trung bình"
                  : "Thấp"
              : undefined
          }
          badgeTone={
            hasCameraData
              ? gazeData!.face_presence_pct >= 85
                ? "success"
                : gazeData!.face_presence_pct >= 65
                  ? "warning"
                  : "destructive"
              : "neutral"
          }
          icon={ScanFace}
        />
        <KpiCard
          label="Nhìn thẳng"
          value={straightPct}
          badgeText={
            hasCameraData
              ? gazeData!.looking_straight_pct >= 80
                ? "Tập trung"
                : gazeData!.looking_straight_pct >= 60
                  ? "Khá"
                  : "Thấp"
              : undefined
          }
          badgeTone={
            hasCameraData
              ? gazeData!.looking_straight_pct >= 80
                ? "success"
                : gazeData!.looking_straight_pct >= 60
                  ? "warning"
                  : "destructive"
              : "neutral"
          }
          icon={Eye}
        />
        <KpiCard
          label="Nhìn lệch hướng"
          value={awayPct}
          badgeText={
            hasCameraData
              ? gazeData!.looking_away_pct <= 15
                ? "Bình thường"
                : gazeData!.looking_away_pct <= 30
                  ? "Chú ý"
                  : "Cao"
              : undefined
          }
          badgeTone={
            hasCameraData
              ? gazeData!.looking_away_pct <= 15
                ? "success"
                : gazeData!.looking_away_pct <= 30
                  ? "warning"
                  : "destructive"
              : "neutral"
          }
          icon={EyeOff}
        />
        <KpiCard
          label="Không nhận diện"
          value={notDetectedPct}
          badgeText={
            hasCameraData
              ? gazeData!.not_detected_pct <= 10
                ? "Bình thường"
                : gazeData!.not_detected_pct <= 25
                  ? "Chú ý"
                  : "Cao"
              : undefined
          }
          badgeTone={
            hasCameraData
              ? gazeData!.not_detected_pct <= 10
                ? "success"
                : gazeData!.not_detected_pct <= 25
                  ? "warning"
                  : "destructive"
              : "neutral"
          }
          icon={UserX}
        />
      </section>

      {/* Event Timeline */}
      <Card className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="mb-4">
          <h3 className="m-0 text-base font-bold text-zinc-950">
            Dòng thời gian sự kiện hướng nhìn & vi phạm
          </h3>
        </div>

        {!hasCameraData && events.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-400">
              <CameraOff className="h-5 w-5" />
            </div>
            <h4 className="m-0 text-sm font-semibold text-zinc-900">
              Chưa có dữ liệu phân tích ánh mắt
            </h4>
            <p className="m-0 mt-1.5 max-w-md text-xs leading-relaxed text-zinc-500">
              Phiên phỏng vấn này được thực hiện khi camera tắt, chưa kịp đồng
              bộ dữ liệu theo dõi hướng nhìn lên hệ thống, hoặc trình duyệt
              không hỗ trợ nhận diện khuôn mặt.
            </p>
          </div>
        ) : (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-zinc-700">
                  Tổng số mốc gắn cờ:{" "}
                  <b className="text-emerald-700">{events.length}</b>
                </span>
                {evidenceCount > 0 && (
                  <Badge variant="warning" className="text-[11px]">
                    {hasClips
                      ? `${mergedClips.length} clip bằng chứng`
                      : `${evidenceCount} ảnh bằng chứng`}
                  </Badge>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={filterMode === "all" ? "default" : "outline"}
                  className="h-7 rounded-lg text-xs"
                  onClick={() => setFilterMode("all")}
                >
                  Tất cả ({events.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={filterMode === "evidence" ? "default" : "outline"}
                  className="h-7 rounded-lg text-xs"
                  onClick={() => setFilterMode("evidence")}
                >
                  {hasClips
                    ? `Có clip (${evidenceCount})`
                    : `Có ảnh chụp (${evidenceCount})`}
                </Button>
              </div>
            </div>

            {displayedEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-4 py-10 text-center text-sm text-zinc-500">
                {events.length === 0
                  ? "Ứng viên duy trì hướng nhìn tập trung ổn định, không có mốc nào vượt ngưỡng phạt."
                  : "Không có sự kiện nào phù hợp với bộ lọc hiện tại."}
              </div>
            ) : (
              <div className="relative my-3 max-h-[490px] overflow-y-auto pl-8 pr-2">
                <div className="absolute bottom-3.5 left-[11px] top-3.5 w-0.5 bg-zinc-200" />
                {displayedEvents.map((x, i) => {
                  const isSevere =
                    x.type === "second_person" || x.type === "off_screen";
                  const isLookUp = x.behavior === "LOOK_UP";
                  const dotClass = isSevere
                    ? "bg-red-500 ring-red-200"
                    : isLookUp
                      ? "bg-sky-500 ring-sky-200"
                      : "bg-amber-500 ring-amber-200";
                  const behaviorLabel =
                    x.direction === "TAB_SWITCH"
                      ? "Chuyển tab"
                      : x.behavior
                        ? INTEGRITY_RUBRIC.BEHAVIORS[x.behavior]?.label
                        : null;
                  const eventClip = resolveEventClip(x);
                  const eventThumb = resolveEventThumbnail(x);
                  const hasEventClip = Boolean(eventClip?.signed_url);
                  const isActiveEvent =
                    (eventClip &&
                      activeClip?.clip_id === eventClip.clip_id &&
                      activeClipEvent !== null) ||
                    (activeClipEvent?.timestamp === x.timestamp &&
                      activeClipEvent?.description === x.description);

                  return (
                    <div
                      key={`${x.eventId || x.timestamp}-${i}`}
                      className="relative mb-3.5 flex items-stretch"
                    >
                      <div
                        className={`absolute -left-[27px] top-4 z-[2] h-3.5 w-3.5 rounded-full border-2 border-white ring-2 ${dotClass}`}
                      />

                      <div
                        className={`flex flex-1 items-center justify-between gap-4 rounded-xl border bg-white px-4 py-3 shadow-2xs transition-colors ${
                          isActiveEvent
                            ? "border-emerald-400 ring-1 ring-emerald-200"
                            : "border-zinc-200 hover:border-zinc-300"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="mb-1.5 flex flex-wrap items-center gap-2">
                            {hasEventClip ? (
                              <button
                                type="button"
                                onClick={() => handleOpenEventClip(x)}
                                title={`Phát clip vi phạm tại mốc ${x.timestamp}`}
                                className="inline-flex items-center gap-1 rounded bg-zinc-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white transition-colors hover:bg-emerald-700 cursor-pointer border-0"
                              >
                                <Play className="h-2.5 w-2.5 fill-current" />
                                {x.timestamp}
                              </button>
                            ) : (
                              <span className="rounded bg-zinc-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                                {x.timestamp}
                              </span>
                            )}
                            {behaviorLabel && (
                              <Badge
                                variant={
                                  isSevere
                                    ? "destructive"
                                    : isLookUp
                                      ? "secondary"
                                      : "warning"
                                }
                                className="text-[11px]"
                              >
                                {behaviorLabel}
                              </Badge>
                            )}
                            {x.questionIndex && (
                              <Badge variant="outline" className="text-[11px]">
                                Câu {x.questionIndex}
                                {x.stage
                                  ? ` · ${getInterviewStageLabel(x.stage)}`
                                  : ""}
                              </Badge>
                            )}
                            <Badge variant="secondary" className="text-[11px]">
                              {x.duration}s
                            </Badge>
                            {typeof x.penalty === "number" && x.penalty > 0 && (
                              <Badge
                                variant="destructive"
                                className="text-[11px] tabular-nums"
                              >
                                -{x.penalty}đ
                              </Badge>
                            )}
                          </div>
                          <p className="m-0 text-[13px] font-semibold leading-snug text-zinc-900">
                            {x.description}
                          </p>
                          {x.questionText && (
                            <p className="m-0 mt-1.5 rounded-lg border-l-2 border-emerald-500 bg-zinc-50 px-2.5 py-1.5 text-xs italic text-zinc-600">
                              <span className="not-italic font-semibold text-zinc-800">
                                Câu hỏi lúc đó:{" "}
                              </span>
                              "{x.questionText}"
                            </p>
                          )}
                          {hasEventClip && eventClip && (
                            <div className="mt-2">
                              <button
                                type="button"
                                onClick={() => playViolationClip(x, eventClip)}
                                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 cursor-pointer"
                              >
                                <Play className="h-3 w-3 fill-current" />
                                Xem clip vi phạm
                                {eventClip.duration_sec || x.clipDurationSec
                                  ? ` (${Math.round(eventClip.duration_sec || x.clipDurationSec || 0)}s)`
                                  : ""}
                              </button>
                            </div>
                          )}
                        </div>

                        {eventThumb && (
                          <button
                            type="button"
                            onClick={() =>
                              hasEventClip && eventClip
                                ? playViolationClip(x, eventClip)
                                : setSelectedSnapshot(x)
                            }
                            title={
                              hasEventClip
                                ? `Bấm để phát clip vi phạm (${x.timestamp})`
                                : "Bấm để phóng to bằng chứng"
                            }
                            className="group relative h-[60px] w-[90px] shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-950 p-0 cursor-pointer"
                          >
                            <img
                              src={eventThumb}
                              alt="Ảnh xem trước mốc vi phạm"
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-zinc-950/50 opacity-0 transition-opacity group-hover:opacity-100">
                              {hasEventClip ? (
                                <Play className="h-4 w-4 fill-white text-white" />
                              ) : (
                                <Eye className="h-4 w-4 text-white" />
                              )}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        <div className="mt-5 flex items-start gap-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4 text-xs text-zinc-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          <div>
            <div className="font-semibold text-zinc-900">
              Lưu ý về tiêu chí đánh giá độ trung thực
            </div>
            <p className="m-0 mt-0.5 leading-relaxed text-zinc-500">
              {INTEGRITY_DISCLAIMER}
            </p>
          </div>
        </div>
      </Card>

      {/* Violation Clips Player (positioned right below Event Timeline) */}
      {(hasClips || loadingClips) && (
        <div ref={videoCardRef}>
          <Card className="overflow-hidden rounded-2xl border border-zinc-200 bg-white p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-800">
                  <Film className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-base font-bold text-zinc-950">
                      Clip bằng chứng vi phạm
                    </h3>
                  </div>
                </div>
              </div>

              {activeClipUrl && (
                <Button
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  asChild
                >
                  <a
                    href={activeClipUrl}
                    download={`clip-${activeClip?.clip_id || "violation"}.webm`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download className="h-3.5 w-3.5" /> Tải clip này
                  </a>
                </Button>
              )}
            </div>

            {loadingClips && !activeClipUrl ? (
              <div className="flex h-[240px] items-center justify-center rounded-xl border border-dashed border-zinc-200 bg-zinc-50 text-sm text-zinc-500">
                Đang tải danh sách clip bằng chứng...
              </div>
            ) : (
              <>
                <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-950">
                  <video
                    key={activeClip?.clip_id || "clip"}
                    ref={videoPlayerRef}
                    src={activeClipUrl || undefined}
                    poster={activeClip?.thumbnail_signed_url || undefined}
                    controls
                    playsInline
                    preload="metadata"
                    className="mx-auto max-h-[420px] w-full bg-zinc-950 object-contain"
                  />
                </div>

                {activeClipEvent && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2 text-xs text-emerald-900">
                    <span className="font-medium">
                      Đang xem mốc{" "}
                      <b className="font-mono">{activeClipEvent.timestamp}</b> :{" "}
                      {activeClipEvent.description}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenEventClip(activeClipEvent)}
                      className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                    >
                      <Play className="h-3 w-3" /> Phát lại đoạn này
                    </button>
                  </div>
                )}

                {mergedClips.length > 0 && (
                  <div className="mt-3.5">
                    <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-zinc-500">
                      <span>Chọn nhanh clip vi phạm để xem lại</span>
                      <span className="font-mono tabular-nums">
                        {mergedClips.length} clip đã lưu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {mergedClips.map((clip, idx) => {
                        const matchedEv = events.find(
                          (e) =>
                            e.eventId === clip.clip_id ||
                            e.clipPath === clip.clip_path,
                        );
                        const isSelected = activeClip?.clip_id === clip.clip_id;
                        const label = matchedEv
                          ? `${matchedEv.timestamp}`
                          : `Clip #${idx + 1}`;
                        return (
                          <button
                            key={clip.clip_id}
                            type="button"
                            onClick={() => {
                              if (matchedEv) {
                                playViolationClip(matchedEv, clip);
                              } else {
                                setSelectedClipId(clip.clip_id);
                                setActiveClipEvent(null);
                              }
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                                : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
                            }`}
                          >
                            <Play className="h-2.5 w-2.5 fill-current" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      <Dialog
        open={Boolean(selectedSnapshot)}
        onOpenChange={(open) => {
          if (!open) setSelectedSnapshot(null);
        }}
      >
        <DialogContent className="max-w-[740px] gap-0 overflow-hidden p-0">
          {selectedSnapshot && (
            <>
              <DialogHeader className="border-b border-zinc-200 px-6 py-4">
                <div className="flex items-center gap-3 pr-8">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600">
                    <Camera className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-[15px]">
                      Ảnh chụp bằng chứng hướng nhìn
                    </DialogTitle>
                    <DialogDescription asChild>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>
                          Thời điểm:{" "}
                          <b className="font-mono text-zinc-900">
                            {selectedSnapshot.timestamp}
                          </b>
                        </span>
                        <span>·</span>
                        <span>
                          Thời lượng:{" "}
                          <b className="text-zinc-900">
                            {selectedSnapshot.duration}s
                          </b>
                        </span>
                        {typeof selectedSnapshot.penalty === "number" &&
                          selectedSnapshot.penalty > 0 && (
                            <>
                              <span>·</span>
                              <Badge
                                variant="destructive"
                                className="text-[11px]"
                              >
                                -{selectedSnapshot.penalty} điểm
                              </Badge>
                            </>
                          )}
                        {selectedSnapshot.questionIndex && (
                          <>
                            <span>·</span>
                            <Badge variant="secondary" className="text-[11px]">
                              Câu {selectedSnapshot.questionIndex}
                              {selectedSnapshot.stage
                                ? ` · ${getInterviewStageLabel(selectedSnapshot.stage)}`
                                : ""}
                            </Badge>
                          </>
                        )}
                      </div>
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <div className="flex max-h-[60vh] min-h-[320px] items-center justify-center bg-zinc-950 p-4">
                {selectedSnapshot.snapshotUrl ? (
                  <img
                    src={selectedSnapshot.snapshotUrl}
                    alt="Bằng chứng vi phạm"
                    className="max-h-[56vh] max-w-full rounded-lg object-contain"
                  />
                ) : (
                  <div className="text-sm text-zinc-400">
                    Không có hình ảnh minh chứng
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-200 bg-zinc-50 px-6 py-4">
                <div className="min-w-[220px] flex-1">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Hành vi ghi nhận
                  </div>
                  <p className="m-0 mt-1 text-sm font-medium text-zinc-900">
                    {selectedSnapshot.description}
                  </p>
                  {selectedSnapshot.questionText && (
                    <p className="m-0 mt-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs italic text-zinc-600">
                      <span className="not-italic font-semibold text-zinc-800">
                        Đang trong câu hỏi:{" "}
                      </span>
                      "{selectedSnapshot.questionText}"
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {selectedSnapshot.snapshotUrl && (
                    <Button variant="outline" size="sm" asChild>
                      <a
                        href={selectedSnapshot.snapshotUrl}
                        download={`evidence-${selectedSnapshot.timestamp.replace(":", "-")}.jpg`}
                      >
                        <Download className="h-3.5 w-3.5" /> Tải ảnh
                      </a>
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
