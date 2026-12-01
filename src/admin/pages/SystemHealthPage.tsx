import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  Mic,
  RefreshCw,
  RotateCcw,
  Server,
  Volume2,
} from "lucide-react";
import type { Page } from "@/App";
import { AppShell, PageHeader, StatCard } from "@/components/shared";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  fetchSystemHealth,
  type SystemHealthResponse,
} from "@/services/adminApi";
import {
  checkSttHealth,
  getSttApiBase,
  setCustomSttUrl,
} from "@/services/sttApi";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";

type Props = { go: (page: Page) => void };

function StatusPill({ status }: { status: string }) {
  const ok = status === "ok";
  const degraded = status === "degraded";
  return (
    <Badge
      variant="outline"
      className={
        ok
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : degraded
            ? "border-amber-200 bg-amber-50 text-amber-700"
            : "border-rose-200 bg-rose-50 text-rose-700"
      }
    >
      {ok ? "Hoạt động bình thường" : degraded ? "Cảnh báo" : "Mất kết nối"}
    </Badge>
  );
}

export function SystemHealthPage({ go }: Props) {
  const [health, setHealth] = useState<SystemHealthResponse | null>(null);
  const [sttWorker, setSttWorker] = useState<{
    ok: boolean;
    model?: string;
    device?: string;
    url: string;
  } | null>(null);
  const [colabUrlInput, setColabUrlInput] = useState(() => getSttApiBase());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, sttRes] = await Promise.all([
        fetchSystemHealth(),
        checkSttHealth(),
      ]);
      setHealth(data);
      setSttWorker(sttRes);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Không thể kiểm tra trạng thái hệ thống.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  return (
    <AppShell role="admin" activeKey="system" onNavigate={(k) => go(k as Page)}>
      <div className="space-y-6">
        <PageHeader
          title="Giám sát & Bảo trì Hệ thống"
          subtitle="Theo dõi trạng thái hoạt động của Backend, Cơ sở dữ liệu, AI Service, STT và TTS"
          actions={
            <Button
              variant="outline"
              onClick={() => void loadHealth()}
              disabled={loading}
              className="gap-2"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              Kiểm tra lại
            </Button>
          }
        />

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {health &&
          (() => {
            const activeServicesCount = [
              health.database.status === "ok",
              health.ai_service.status === "ok",
              sttWorker?.ok || health.stt.status === "ok",
              health.tts.status === "ok",
            ].filter(Boolean).length;

            const getLatencyBadge = (ms: number | null | undefined) => {
              if (ms == null) return undefined;
              if (ms <= 150) return { text: "Nhanh", tone: "success" as const };
              if (ms <= 500)
                return { text: "Trung bình", tone: "warning" as const };
              return { text: "Chậm", tone: "destructive" as const };
            };

            const dbLatencyBadge = getLatencyBadge(health.database.latency_ms);
            const aiLatencyBadge = getLatencyBadge(
              health.ai_service.latency_ms,
            );

            return (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <StatCard
                    label="Dịch vụ hoạt động"
                    value={`${activeServicesCount}/4`}
                    badgeText={activeServicesCount === 4 ? "Ổn định" : "Có sự cố"}
                    badgeTone={
                      activeServicesCount === 4 ? "success" : "destructive"
                    }
                    icon={CheckCircle2}
                  />
                  <StatCard
                    label="Độ trễ Database"
                    value={
                      health.database.latency_ms != null
                        ? `${health.database.latency_ms} ms`
                        : "—"
                    }
                    badgeText={dbLatencyBadge?.text}
                    badgeTone={dbLatencyBadge?.tone}
                    icon={Database}
                  />
                  <StatCard
                    label="Độ trễ AI Service"
                    value={
                      health.ai_service.latency_ms != null
                        ? `${health.ai_service.latency_ms} ms`
                        : "—"
                    }
                    badgeText={aiLatencyBadge?.text}
                    badgeTone={aiLatencyBadge?.tone}
                    icon={Cpu}
                  />
                  <StatCard
                    label="Môi trường"
                    value={
                      health.env === "production" ? "Production" : "Development"
                    }
                    icon={Server}
                  />
                </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Card className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                      <Database className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-zinc-900">
                        PostgreSQL Database
                      </h3>
                      <p className="text-xs text-zinc-500">
                        Độ trễ truy vấn:{" "}
                        {health.database.latency_ms != null
                          ? `${health.database.latency_ms} ms`
                          : "—"}
                      </p>
                    </div>
                  </div>
                  <StatusPill status={health.database.status} />
                </div>
                {health.database.error && (
                  <p className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
                    {health.database.error}
                  </p>
                )}
              </Card>

              <Card className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                      <Cpu className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-zinc-900">
                        AI Interview & Scoring Service
                      </h3>
                      <p className="text-xs text-zinc-500">
                        {health.ai_service.url || "Chưa cấu hình"} · Độ trễ:{" "}
                        {health.ai_service.latency_ms != null
                          ? `${health.ai_service.latency_ms} ms`
                          : "—"}
                      </p>
                    </div>
                  </div>
                  <StatusPill status={health.ai_service.status} />
                </div>
                {health.ai_service.error && (
                  <p className="mt-3 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">
                    {health.ai_service.error}
                  </p>
                )}
              </Card>

              <Card className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                      <Mic className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-zinc-900">
                        Module Speech-to-Text (STT)
                      </h3>
                      <p className="text-xs text-zinc-500">
                        {sttWorker?.ok
                          ? `Đang dùng: ${sttWorker.device?.toUpperCase() === "CUDA" ? "Colab GPU (CUDA)" : "Local CPU"} · Model: ${sttWorker.model || health.stt.model_size}`
                          : `Model: ${health.stt.model_size} · Thiết bị: ${(health.stt.device || "cpu").toUpperCase()}`}
                      </p>
                    </div>
                  </div>
                  <StatusPill
                    status={sttWorker?.ok ? "ok" : health.stt.status}
                  />
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    value={colabUrlInput}
                    onChange={(e) => setColabUrlInput(e.target.value)}
                    placeholder="URL STT (mặc định local hoặc link ngrok Colab GPU)"
                    className="h-8 text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCustomSttUrl(colabUrlInput);
                      toast.success("Đã cập nhật địa chỉ STT worker.");
                      void loadHealth();
                    }}
                  >
                    Áp dụng
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    title="Khôi phục về STT mặc định (Local)"
                    onClick={() => {
                      setCustomSttUrl("");
                      setColabUrlInput(getSttApiBase());
                      toast.success("Đã chuyển STT về máy chủ mặc định.");
                      void loadHealth();
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Mặc định
                  </Button>
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                      <Volume2 className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-semibold text-zinc-900">
                        Module Text-to-Speech (TTS)
                      </h3>
                      <p className="text-xs text-zinc-500">
                        Số file audio đã cache: {health.tts.cached_clips}
                      </p>
                    </div>
                  </div>
                  <StatusPill status={health.tts.status} />
                </div>
              </Card>
            </div>

            <p className="text-xs text-zinc-400">
              Cập nhật lần cuối:{" "}
              {new Date(health.checked_at).toLocaleString("vi-VN")}
            </p>
              </>
            );
          })()}
      </div>
    </AppShell>
  );
}
