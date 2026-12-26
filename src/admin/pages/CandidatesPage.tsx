import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Mail,
  Star,
  Users,
  Video,
  X,
} from "lucide-react";
import type { Page } from "@/App";
import {
  AppShell,
  FilterToolbar,
  PageHeader,
  ScoreBadge,
  SearchInput,
  StatusBadge,
} from "@/components/shared";
import { useAuth } from "@/auth/AuthContext";
import { getStaffBasePath } from "@/auth/types";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { listAdminUsers, type AdminUserRecord } from "@/services/adminApi";
import {
  getAllSessions,
  getSessionCandidateEmail,
  getSessionCandidateName,
  getSessionJobTitle,
  saveInterviewSession,
  type InterviewReview,
  type InterviewSession,
} from "@/services/interviewApi";
import { computeAiEvaluation } from "@/utils/aiEvaluation";
import { isSessionCompleted } from "@/utils/dashboardMetrics";
import { getAvatarInitials } from "@/utils/scoreMeta";
import {
  getHrDecisionLabel,
  getHrDecisionTone,
  matchesVietnameseSearch,
} from "@/utils/uiLabels";

type Props = { go: (page: Page) => void };

type CandidateSessionEntry = {
  session: InterviewSession;
  jobTitle: string;
  completed: boolean;
  score: number | null;
  shortlisted: boolean;
  decision: InterviewReview["decision"];
  timestamp: number;
  dateLabel: string;
};

type CandidateProfile = {
  key: string;
  name: string;
  initial: string;
  role: string;
  email: string;
  hasCompleted: boolean;
  completedCount: number;
  bestScore: number | null;
  avgScore: number | null;
  shortlisted: boolean;
  sessionCount: number;
  latestTimestamp: number;
  latestDateLabel: string;
  sessions: CandidateSessionEntry[];
};

type QuickTab = "all" | "pending" | "shortlisted" | "next_stage" | "rejected";
type SortOption = "score_desc" | "recent" | "sessions_desc" | "name_asc";

export function CandidatesPage({ go }: Props) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const basePath = getStaffBasePath(user?.role);
  const isAdmin = user?.role === "ADMIN";
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortOption>("score_desc");
  const rawTab = searchParams.get("tab") || "all";
  const activeTab: QuickTab =
    rawTab === "pending" ||
    rawTab === "shortlisted" ||
    rawTab === "next_stage" ||
    rawTab === "rejected"
      ? rawTab
      : "all";
  const jobFilter = searchParams.get("job") || "all";
  const currentPage = Math.max(
    1,
    parseInt(searchParams.get("page") || "1", 10) || 1,
  );
  const updateQueryParams = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(patch).forEach(([key, val]) => {
      if (!val || val === "all") next.delete(key);
      else next.set(key, val);
    });
    setSearchParams(next, { replace: false });
  };
  const setCurrentPage = (page: number) => {
    updateQueryParams({ page: page <= 1 ? null : String(page) });
  };
  const pageSize = 8;

  const [candidates, setCandidates] = useState<CandidateProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCandidate, setSelectedCandidate] =
    useState<CandidateProfile | null>(null);
  const [drawerFilter, setDrawerFilter] = useState<
    "all" | "completed" | "incomplete"
  >("all");

  useEffect(() => {
    const fetchUsers = isAdmin
      ? listAdminUsers({ limit: 200 })
          .then((r) => r.users || [])
          .catch(() => [] as AdminUserRecord[])
      : Promise.resolve([] as AdminUserRecord[]);

    Promise.all([getAllSessions(100, true), fetchUsers])
      .then(([res, userRows]) => {
        const usersById = new Map<number, AdminUserRecord>();
        userRows.forEach((u) => usersById.set(u.user_id_num, u));

        if (Array.isArray(res) && res.length > 0) {
          const map = new Map<
            string,
            {
              key: string;
              name: string;
              initial: string;
              role: string;
              email: string;
              bestScore: number | null;
              shortlisted: boolean;
              entries: CandidateSessionEntry[];
            }
          >();

          res.forEach((s) => {
            const dbUser =
              typeof s.user_id === "number"
                ? usersById.get(s.user_id)
                : undefined;

            // Exclude internal staff accounts (ADMIN / HR) from the Candidates recruiting roster
            if (dbUser && dbUser.role !== "CANDIDATE") {
              return;
            }

            const resolvedName =
              dbUser?.name?.trim() || getSessionCandidateName(s);
            const resolvedEmail =
              dbUser?.email?.trim() || getSessionCandidateEmail(s);

            if (s.user_id == null && resolvedName === "Chưa gắn tài khoản") {
              return;
            }

            const key =
              s.user_id != null
                ? `uid-${s.user_id}`
                : resolvedName.toLowerCase();

            const completed = isSessionCompleted(s);
            const evalData = computeAiEvaluation(s);
            const overrideScore = s.review?.override_score;
            const score = completed
              ? typeof overrideScore === "number" &&
                Number.isFinite(overrideScore)
                ? Math.round(Math.max(0, Math.min(100, overrideScore)))
                : evalData.overallScore
              : null;
            const decision: InterviewReview["decision"] =
              s.review?.decision || "pending";
            const jobTitle = getSessionJobTitle(s);
            const ts = s.created_at ? new Date(s.created_at).getTime() : 0;
            const dateLabel = s.created_at
              ? new Date(s.created_at).toLocaleString("vi-VN", {
                  day: "2-digit",
                  month: "2-digit",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "Gần đây";

            const entry: CandidateSessionEntry = {
              session: s,
              jobTitle,
              completed,
              score,
              shortlisted:
                Boolean(s.review?.shortlisted) || decision === "shortlisted",
              decision,
              timestamp: ts,
              dateLabel,
            };

            if (!map.has(key)) {
              map.set(key, {
                key,
                name: resolvedName,
                initial: getAvatarInitials(resolvedName, "UV"),
                role: jobTitle,
                email: resolvedEmail,
                bestScore: score,
                shortlisted: entry.shortlisted,
                entries: [entry],
              });
            } else {
              const existing = map.get(key)!;
              existing.entries.push(entry);
              if (entry.shortlisted) existing.shortlisted = true;
              if (
                score !== null &&
                (existing.bestScore === null || score > existing.bestScore)
              ) {
                existing.bestScore = score;
                existing.role = jobTitle;
              }
            }
          });

          const profiles: CandidateProfile[] = Array.from(map.values()).map(
            (item) => {
              const sortedEntries = [...item.entries].sort(
                (a, b) => b.timestamp - a.timestamp,
              );
              const completedScores = sortedEntries
                .filter((e) => e.completed && e.score !== null)
                .map((e) => e.score as number);
              const avgScore =
                completedScores.length > 0
                  ? Math.round(
                      completedScores.reduce((acc, v) => acc + v, 0) /
                        completedScores.length,
                    )
                  : null;
              const latest = sortedEntries[0];

              return {
                key: item.key,
                name: item.name,
                initial: item.initial,
                role: item.role,
                email: item.email,
                hasCompleted: completedScores.length > 0,
                completedCount: completedScores.length,
                bestScore: item.bestScore,
                avgScore,
                shortlisted: item.shortlisted,
                sessionCount: sortedEntries.length,
                latestTimestamp: latest?.timestamp ?? 0,
                latestDateLabel: latest?.session.created_at
                  ? new Date(latest.session.created_at).toLocaleDateString(
                      "vi-VN",
                    )
                  : "Gần đây",
                sessions: sortedEntries,
              };
            },
          );

          setCandidates(profiles);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isAdmin]);

  useEffect(() => {
    if (!selectedCandidate) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedCandidate(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCandidate]);

  const availableJobs = useMemo(() => {
    const titles = new Set<string>();
    candidates.forEach((c) => {
      c.sessions.forEach((e) => {
        if (e.jobTitle) titles.add(e.jobTitle);
      });
    });
    const list = Array.from(titles).sort((a, b) => a.localeCompare(b, "vi"));
    if (jobFilter !== "all" && !titles.has(jobFilter)) {
      list.unshift(jobFilter);
    }
    return list;
  }, [candidates, jobFilter]);

  const scopedCandidates = useMemo(() => {
    if (jobFilter === "all") return candidates;
    const scoped: CandidateProfile[] = [];
    candidates.forEach((c) => {
      const matching = c.sessions.filter((e) => e.jobTitle === jobFilter);
      if (matching.length === 0) return;
      const completedScores = matching
        .filter((e) => e.completed && e.score !== null)
        .map((e) => e.score as number);
      const bestScore =
        completedScores.length > 0 ? Math.max(...completedScores) : null;
      const avgScore =
        completedScores.length > 0
          ? Math.round(
              completedScores.reduce((acc, v) => acc + v, 0) /
                completedScores.length,
            )
          : null;
      const latest = matching[0];
      scoped.push({
        ...c,
        role: jobFilter,
        hasCompleted: completedScores.length > 0,
        completedCount: completedScores.length,
        bestScore,
        avgScore,
        shortlisted: matching.some(
          (e) => e.shortlisted || e.decision === "shortlisted",
        ),
        sessionCount: matching.length,
        latestTimestamp: latest?.timestamp ?? 0,
        latestDateLabel: latest?.session.created_at
          ? new Date(latest.session.created_at).toLocaleDateString("vi-VN")
          : "Gần đây",
        sessions: matching,
      });
    });
    return scoped;
  }, [candidates, jobFilter]);

  const tabCounts = useMemo(() => {
    let pending = 0;
    let shortlisted = 0;
    let next_stage = 0;
    let rejected = 0;
    scopedCandidates.forEach((c) => {
      if (c.sessions.some((e) => e.completed && e.decision === "pending")) {
        pending += 1;
      }
      if (
        c.sessions.some(
          (e) =>
            e.decision === "shortlisted" ||
            (e.shortlisted && e.decision === "pending"),
        )
      ) {
        shortlisted += 1;
      }
      if (
        c.sessions.some(
          (e) => e.decision === "interview_next" || e.decision === "hired",
        )
      ) {
        next_stage += 1;
      }
      if (c.sessions.some((e) => e.decision === "rejected")) {
        rejected += 1;
      }
    });
    return {
      all: scopedCandidates.length,
      pending,
      shortlisted,
      next_stage,
      rejected,
    };
  }, [scopedCandidates]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim();
    const list = scopedCandidates.filter((c) => {
      if (
        activeTab === "pending" &&
        !c.sessions.some((e) => e.completed && e.decision === "pending")
      ) {
        return false;
      }
      if (
        activeTab === "shortlisted" &&
        !c.sessions.some(
          (e) =>
            e.decision === "shortlisted" ||
            (e.shortlisted && e.decision === "pending"),
        )
      ) {
        return false;
      }
      if (
        activeTab === "next_stage" &&
        !c.sessions.some(
          (e) => e.decision === "interview_next" || e.decision === "hired",
        )
      ) {
        return false;
      }
      if (
        activeTab === "rejected" &&
        !c.sessions.some((e) => e.decision === "rejected")
      ) {
        return false;
      }
      if (!q) return true;
      return (
        matchesVietnameseSearch(c.name, q) ||
        matchesVietnameseSearch(c.role, q) ||
        matchesVietnameseSearch(c.email, q) ||
        c.sessions.some((s) => matchesVietnameseSearch(s.jobTitle, q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "recent") return b.latestTimestamp - a.latestTimestamp;
      if (sortBy === "sessions_desc") {
        if (b.sessionCount !== a.sessionCount) {
          return b.sessionCount - a.sessionCount;
        }
        return (b.bestScore ?? -1) - (a.bestScore ?? -1);
      }
      if (sortBy === "name_asc") return a.name.localeCompare(b.name, "vi");
      const sa = a.bestScore ?? -1;
      const sb = b.bestScore ?? -1;
      if (sb !== sa) return sb - sa;
      return b.sessionCount - a.sessionCount;
    });
  }, [scopedCandidates, search, activeTab, sortBy]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAndSorted.length / pageSize),
  );
  const safePage = Math.min(currentPage, totalPages);
  const paginated = filteredAndSorted.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const openCandidateDrawer = (profile: CandidateProfile) => {
    setDrawerFilter("all");
    setSelectedCandidate(profile);
  };

  const openSessionReport = (session: InterviewSession) => {
    saveInterviewSession(session);
    const qs = searchParams.toString();
    navigate(`${basePath}/reports/${session.session_id}`, {
      state: {
        returnTo: qs
          ? `${basePath}/candidates?${qs}`
          : `${basePath}/candidates`,
      },
    });
  };

  const drawerSessions = useMemo(() => {
    if (!selectedCandidate) return [];
    if (drawerFilter === "completed") {
      return selectedCandidate.sessions.filter((s) => s.completed);
    }
    if (drawerFilter === "incomplete") {
      return selectedCandidate.sessions.filter((s) => !s.completed);
    }
    return selectedCandidate.sessions;
  }, [selectedCandidate, drawerFilter]);

  const hasActiveFilter =
    Boolean(search.trim()) || activeTab !== "all" || jobFilter !== "all";

  return (
    <AppShell
      role="admin"
      activeKey="candidates"
      onNavigate={(p) => go(p as Page)}
    >
      <PageHeader
        title="Ứng viên"
        description="So sánh kết quả phỏng vấn và xem toàn bộ lịch sử phiên của từng ứng viên."
      />

      <Card className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="border-b border-zinc-100 p-4">
          <FilterToolbar
            left={
              <SearchInput
                placeholder="Tìm tên, email hoặc vị trí..."
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  setCurrentPage(1);
                }}
                size="sm"
                surface="muted"
                className="max-w-sm"
              />
            }
            right={
              <>
                <Select
                  value={activeTab}
                  onValueChange={(v) =>
                    updateQueryParams({ tab: v, page: null })
                  }
                >
                  <SelectTrigger
                    aria-label="Lọc kết quả đánh giá"
                    className="h-9 w-48 rounded-full bg-white text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      Tất cả đánh giá ({tabCounts.all})
                    </SelectItem>
                    <SelectItem value="pending">
                      Chưa đánh giá ({tabCounts.pending})
                    </SelectItem>
                    <SelectItem value="shortlisted">
                      Tiềm năng ({tabCounts.shortlisted})
                    </SelectItem>
                    <SelectItem value="next_stage">
                      Mời vòng tiếp ({tabCounts.next_stage})
                    </SelectItem>
                    <SelectItem value="rejected">
                      Chưa phù hợp ({tabCounts.rejected})
                    </SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={jobFilter}
                  onValueChange={(v) =>
                    updateQueryParams({ job: v, page: null })
                  }
                >
                  <SelectTrigger
                    aria-label="Lọc theo vị trí tuyển dụng"
                    className="h-9 w-52 rounded-full bg-white text-xs"
                  >
                    <BriefcaseBusiness className="mr-1.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
                    <SelectValue placeholder="Tất cả vị trí" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Tất cả vị trí</SelectItem>
                    {availableJobs.map((title) => (
                      <SelectItem key={title} value={title}>
                        {title}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={sortBy}
                  onValueChange={(v) => {
                    setSortBy(v as SortOption);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="Sắp xếp ứng viên"
                    className="h-9 w-40 rounded-full bg-white text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="score_desc">Điểm cao nhất</SelectItem>
                    <SelectItem value="recent">Phỏng vấn gần nhất</SelectItem>
                    <SelectItem value="sessions_desc">
                      Nhiều phiên nhất
                    </SelectItem>
                    <SelectItem value="name_asc">Tên A → Z</SelectItem>
                  </SelectContent>
                </Select>

                <span className="whitespace-nowrap text-xs font-medium text-zinc-500 tabular-nums">
                  {filteredAndSorted.length} ứng viên
                </span>
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-zinc-500">
            Đang tải danh sách ứng viên...
          </div>
        ) : paginated.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-zinc-200 bg-zinc-50 text-zinc-400">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="m-0 text-[15px] font-semibold text-zinc-900">
              {hasActiveFilter
                ? "Không tìm thấy ứng viên phù hợp"
                : "Chưa có hồ sơ ứng viên"}
            </h3>
            <p className="m-0 mt-1.5 max-w-md text-[13px] text-zinc-500">
              {hasActiveFilter
                ? "Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái."
                : "Hồ sơ ứng viên sẽ tự động hiển thị sau khi ứng viên tải lên CV và tham gia phỏng vấn."}
            </p>
            {hasActiveFilter && (
              <Button
                variant="outline"
                size="sm"
                className="mt-4 rounded-full"
                onClick={() => {
                  setSearch("");
                  updateQueryParams({ tab: null, job: null, page: null });
                }}
              >
                Xóa bộ lọc
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-100 bg-zinc-50/70 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="whitespace-nowrap px-5 py-3">Ứng viên</th>
                    <th className="whitespace-nowrap px-5 py-3">
                      Vị trí nổi bật
                    </th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">
                      Hoàn thành
                    </th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">
                      Điểm AI
                    </th>
                    <th className="whitespace-nowrap px-5 py-3">Trạng thái</th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">
                      Chi tiết
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {paginated.map((p) => {
                    const isSelected = selectedCandidate?.key === p.key;
                    const showAvgSub =
                      p.completedCount >= 2 &&
                      p.avgScore !== null &&
                      p.avgScore !== p.bestScore;
                    return (
                      <tr
                        key={p.key}
                        onClick={() => openCandidateDrawer(p)}
                        className={`group cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-emerald-50/50"
                            : "hover:bg-zinc-50/70"
                        }`}
                      >
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-9 w-9 shrink-0">
                              <AvatarFallback className="bg-zinc-900 text-[11px] font-semibold text-white">
                                {p.initial}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-semibold text-zinc-950 transition-colors group-hover:text-emerald-700">
                                <span>{p.name}</span>
                                {p.shortlisted && (
                                  <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" />
                                )}
                              </div>
                              {p.email && (
                                <div className="text-[12px] text-zinc-500">
                                  {p.email}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="max-w-[260px] px-5 py-3.5">
                          <div
                            className="truncate text-[13px] font-medium text-zinc-800"
                            title={p.role}
                          >
                            {p.role}
                          </div>
                          <div className="mt-0.5 text-[11px] text-zinc-400">
                            Gần nhất {p.latestDateLabel}
                          </div>
                        </td>
                        <td
                          className="whitespace-nowrap px-5 py-3.5 text-right text-[13px] text-zinc-700 tabular-nums"
                          title={`${p.completedCount} phiên hoàn thành trên tổng ${p.sessionCount} phiên`}
                        >
                          <span className="font-semibold text-zinc-950">
                            {p.completedCount}
                          </span>
                          <span className="text-zinc-400">
                            /{p.sessionCount} phiên
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5 text-right">
                          {p.hasCompleted && p.bestScore !== null ? (
                            <div className="inline-flex flex-col items-end gap-0.5">
                              <ScoreBadge score={p.bestScore} mode="pill" />
                            </div>
                          ) : (
                            <span className="text-zinc-400">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3.5">
                          <StatusBadge
                            status={p.hasCompleted ? "completed" : "incomplete"}
                          />
                        </td>
                        <td
                          className="whitespace-nowrap px-5 py-3.5 text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => openCandidateDrawer(p)}
                            className="inline-flex items-center gap-1 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-emerald-700 cursor-pointer"
                          >
                            Lịch sử <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              totalItems={filteredAndSorted.length}
              pageSize={pageSize}
              itemLabel="ứng viên"
              onPageChange={(p) => {
                setCurrentPage(p);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="mt-0 rounded-none border-0 border-t border-zinc-100 bg-transparent px-5 py-3.5"
            />
          </>
        )}
      </Card>

      {/* Right Slide-Over Drawer: Full Interview History of Selected Candidate */}
      {selectedCandidate && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Lịch sử phỏng vấn của ${selectedCandidate.name}`}
        >
          <div
            className="fixed inset-0 bg-zinc-950/40 backdrop-blur-[1px]"
            onClick={() => setSelectedCandidate(null)}
            aria-hidden="true"
          />

          <aside className="relative z-10 flex h-full w-full max-w-[560px] flex-col border-l border-zinc-200 bg-white shadow-2xl">
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-100 px-6 py-3.5">
              <div className="flex items-center gap-2">
                <StatusBadge
                  status={
                    selectedCandidate.hasCompleted ? "completed" : "incomplete"
                  }
                />
                {selectedCandidate.shortlisted && (
                  <Badge
                    variant="warning"
                    className="gap-1 rounded-full text-[11px]"
                  >
                    <Star className="h-3 w-3 fill-current" /> Tiềm năng
                  </Badge>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedCandidate(null)}
                aria-label="Đóng hồ sơ ứng viên"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-6">
              <div className="flex items-start gap-3.5">
                <Avatar className="h-12 w-12 shrink-0">
                  <AvatarFallback className="bg-zinc-900 text-sm font-semibold text-white">
                    {selectedCandidate.initial}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <h2 className="m-0 text-[20px] font-bold leading-snug tracking-tight text-zinc-950">
                    {selectedCandidate.name}
                  </h2>
                  {selectedCandidate.email && (
                    <div className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-zinc-500">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      <span className="truncate">
                        {selectedCandidate.email}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3">
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Tổng phiên
                  </div>
                  <div className="mt-1 text-lg font-bold text-zinc-950 tabular-nums">
                    {selectedCandidate.sessionCount}
                    <span className="ml-1 text-xs font-normal text-zinc-500">
                      ({selectedCandidate.completedCount} xong)
                    </span>
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Điểm cao nhất
                  </div>
                  <div className="mt-1 text-lg font-bold text-zinc-950 tabular-nums">
                    {selectedCandidate.bestScore !== null ? (
                      <ScoreBadge
                        score={selectedCandidate.bestScore}
                        mode="inline"
                      />
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-3">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Điểm trung bình
                  </div>
                  <div className="mt-1 text-lg font-bold text-zinc-950 tabular-nums">
                    {selectedCandidate.avgScore !== null ? (
                      <ScoreBadge
                        score={selectedCandidate.avgScore}
                        mode="inline"
                      />
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="my-5 border-t border-zinc-100" />

              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-zinc-900">
                  <Video className="h-4 w-4 text-emerald-600" />
                  Tất cả phiên phỏng vấn ({selectedCandidate.sessionCount})
                </div>
                <div className="inline-flex items-center rounded-lg border border-zinc-200 bg-zinc-100/80 p-0.5">
                  {(
                    [
                      {
                        id: "all",
                        label: `Tất cả (${selectedCandidate.sessionCount})`,
                      },
                      {
                        id: "completed",
                        label: `Xong (${selectedCandidate.completedCount})`,
                      },
                      {
                        id: "incomplete",
                        label: `Chưa xong (${selectedCandidate.sessionCount - selectedCandidate.completedCount})`,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = drawerFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDrawerFilter(tab.id)}
                        className={
                          active
                            ? "rounded-md border-0 bg-white px-2.5 py-1 text-[11px] font-semibold text-zinc-950 shadow-2xs cursor-pointer"
                            : "rounded-md border-0 bg-transparent px-2.5 py-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950 cursor-pointer"
                        }
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {drawerSessions.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-4 py-8 text-center text-xs text-zinc-500">
                  Không có phiên phỏng vấn nào trong bộ lọc này.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {drawerSessions.map((entry, idx) => (
                    <div
                      key={entry.session.session_id || idx}
                      className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 transition-colors hover:border-zinc-300"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[13.5px] font-semibold text-zinc-950">
                            {entry.jobTitle}
                          </span>
                          {entry.shortlisted && (
                            <Star className="h-3.5 w-3.5 shrink-0 fill-amber-500 text-amber-500" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11.5px] text-zinc-500">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <CalendarDays className="h-3 w-3 text-zinc-400" />
                            {entry.dateLabel}
                          </span>
                          <StatusBadge
                            status={
                              entry.completed ? "completed" : "incomplete"
                            }
                          />
                        </div>
                        <Badge
                          variant={getHrDecisionTone(entry.decision)}
                          className="rounded-full text-[10.5px]"
                        >
                          {getHrDecisionLabel(entry.decision, {
                            short: true,
                          })}
                        </Badge>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {entry.completed && entry.score !== null && (
                          <ScoreBadge score={entry.score} mode="pill" />
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 rounded-full px-3 text-xs"
                          onClick={() => openSessionReport(entry.session)}
                        >
                          Xem báo cáo <ArrowRight className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
