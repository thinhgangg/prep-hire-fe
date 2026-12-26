/**
 * Centralized UI Terminology & Label Mapping (Display-Layer Only).
 *
 * Keeps all internal enum keys, backend contracts, database values, and API payloads
 * 100% unchanged while ensuring end users only see natural, consistent Vietnamese copy.
 */

function normalizeKey(value?: string | null): string {
  return (value || "").trim().toLowerCase().replace(/\s+/g, "_");
}

function isLikelyInternalKey(value: string): boolean {
  return /^[a-z0-9_:-]+$/i.test(value.trim()) && (value.includes("_") || value === value.toUpperCase());
}

// ---------------------------------------------------------------------------
// 1. Interview Stages
// ---------------------------------------------------------------------------

export const INTERVIEW_STAGE_LABELS: Record<string, string> = {
  introduction: "Giới thiệu",
  intro: "Giới thiệu",
  warmup: "Làm quen",
  cv_evidence: "Minh chứng từ CV",
  cv: "Minh chứng từ CV",
  technical: "Chuyên môn kỹ thuật",
  technical_depth: "Chuyên môn chuyên sâu",
  problem_solving: "Giải quyết vấn đề",
  system_design: "Thiết kế hệ thống",
  behavioral: "Tình huống & Giao tiếp",
  behavioural: "Tình huống & Giao tiếp",
  culture_fit: "Mức độ phù hợp văn hóa",
  follow_up: "Hỏi đào sâu",
  closing: "Tổng kết",
  wrap_up: "Tổng kết",
};

export function getInterviewStageLabel(
  stage?: string | null,
  fallback = "Phỏng vấn năng lực",
): string {
  const raw = (stage || "").trim();
  if (!raw) return fallback;
  const key = normalizeKey(raw);
  if (INTERVIEW_STAGE_LABELS[key]) return INTERVIEW_STAGE_LABELS[key];
  if (isLikelyInternalKey(raw)) return fallback;
  return raw;
}

// ---------------------------------------------------------------------------
// 2. Competencies & Micro-Criteria
// ---------------------------------------------------------------------------

export const COMPETENCY_LABELS: Record<string, string> = {
  technical_knowledge: "Kiến thức chuyên môn",
  technical: "Chuyên môn kỹ thuật",
  problem_solving: "Khả năng giải quyết vấn đề",
  experience_evidence: "Kinh nghiệm thực chiến",
  cv_evidence: "Minh chứng từ CV",
  communication: "Giao tiếp & Trình bày",
  role_relevance: "Mức độ phù hợp vị trí",
  learning_adaptability: "Tư duy học hỏi & Thích nghi",
  overall_readiness: "Mức độ sẵn sàng tổng thể",
  behavioral: "Ứng xử tình huống",
  introduction: "Giới thiệu bản thân",
  closing: "Tổng kết & Định hướng",
  // Micro-criteria
  answer_relevance: "Đúng trọng tâm câu hỏi",
  technical_correctness: "Độ chính xác chuyên môn",
  expected_signal_coverage: "Độ đầy đủ ý cốt lõi",
  reasoning_quality: "Lập luận & Tư duy phân tích",
  evidence_quality: "Dẫn chứng thực tế",
  clarity_conciseness: "Mạch lạc & Rõ ràng",
  consistency: "Tính nhất quán",
};

export const COMPETENCY_SHORT_LABELS: Record<string, string> = {
  technical_knowledge: "Chuyên môn",
  technical: "Chuyên môn",
  problem_solving: "Giải quyết vấn đề",
  experience_evidence: "Kinh nghiệm",
  cv_evidence: "Minh chứng CV",
  communication: "Giao tiếp",
  role_relevance: "Phù hợp vị trí",
  learning_adaptability: "Học hỏi",
  overall_readiness: "Tổng thể",
};

export function getCompetencyLabel(
  criterion?: string | null,
  options?: { short?: boolean; fallback?: string },
): string {
  const fallback = options?.fallback ?? "Đánh giá năng lực";
  const raw = (criterion || "").trim();
  if (!raw) return fallback;
  const key = normalizeKey(raw);
  if (options?.short && COMPETENCY_SHORT_LABELS[key]) {
    return COMPETENCY_SHORT_LABELS[key];
  }
  if (COMPETENCY_LABELS[key]) return COMPETENCY_LABELS[key];
  if (isLikelyInternalKey(raw)) return fallback;
  return raw;
}

// ---------------------------------------------------------------------------
// 3. CV Analysis Breakdown Keys
// ---------------------------------------------------------------------------

export const CV_BREAKDOWN_LABELS: Record<string, string> = {
  skillmatch: "Mức độ khớp kỹ năng",
  skill_match: "Mức độ khớp kỹ năng",
  experiencematch: "Mức độ phù hợp kinh nghiệm",
  experience_match: "Mức độ phù hợp kinh nghiệm",
  levelmatch: "Mức độ phù hợp cấp bậc",
  level_match: "Mức độ phù hợp cấp bậc",
  salarymatch: "Mức độ phù hợp mức lương",
  salary_match: "Mức độ phù hợp mức lương",
  locationmatch: "Mức độ phù hợp địa điểm",
  location_match: "Mức độ phù hợp địa điểm",
  keywordmatch: "Từ khóa chuyên môn",
  keyword_match: "Từ khóa chuyên môn",
  titlematch: "Độ phù hợp chức danh",
  title_match: "Độ phù hợp chức danh",
  projectrelevance: "Độ liên quan dự án",
  project_relevance: "Độ liên quan dự án",
  rolealignment: "Định hướng nghề nghiệp",
  role_alignment: "Định hướng nghề nghiệp",
  clarity: "Bố cục & Trình bày hồ sơ",
  atsreadability: "Khả năng đọc hồ sơ tự động",
  ats_readability: "Khả năng đọc hồ sơ tự động",
  educationmatch: "Học vấn & Chứng chỉ",
  education_match: "Học vấn & Chứng chỉ",
};

export function getCvBreakdownLabel(key?: string | null): string {
  const raw = (key || "").trim();
  if (!raw) return "Tiêu chí đánh giá";
  const norm = normalizeKey(raw);
  const compact = norm.replace(/_/g, "");
  return CV_BREAKDOWN_LABELS[norm] || CV_BREAKDOWN_LABELS[compact] || (isLikelyInternalKey(raw) ? "Tiêu chí đánh giá" : raw);
}

// ---------------------------------------------------------------------------
// 4. User Roles
// ---------------------------------------------------------------------------

export const USER_ROLE_LABELS: Record<string, string> = {
  CANDIDATE: "Ứng viên",
  HR: "Nhà tuyển dụng",
  ADMIN: "Quản trị viên",
};

export function getUserRoleLabel(role?: string | null): string {
  const key = (role || "").trim().toUpperCase();
  return USER_ROLE_LABELS[key] || "Thành viên";
}

// ---------------------------------------------------------------------------
// 5. HR Decisions
// ---------------------------------------------------------------------------

export type HrDecisionKey =
  | "pending"
  | "shortlisted"
  | "interview_next"
  | "hired"
  | "rejected";

export const HR_DECISION_OPTIONS: {
  value: HrDecisionKey;
  label: string;
  shortLabel: string;
  tone: "secondary" | "warning" | "success" | "destructive";
}[] = [
  { value: "pending", label: "Chưa đánh giá", shortLabel: "Chưa đánh giá", tone: "secondary" },
  { value: "shortlisted", label: "Tiềm năng", shortLabel: "Tiềm năng", tone: "warning" },
  { value: "interview_next", label: "Mời vòng tiếp", shortLabel: "Mời vòng tiếp", tone: "success" },
  { value: "hired", label: "Đề nghị tuyển dụng", shortLabel: "Đề nghị tuyển dụng", tone: "success" },
  { value: "rejected", label: "Chưa phù hợp", shortLabel: "Chưa phù hợp", tone: "destructive" },
];

export const PRIMARY_HR_DECISION_OPTIONS = HR_DECISION_OPTIONS.filter(
  (opt) => opt.value !== "hired",
);

export const HR_DECISION_LABELS: Record<string, string> = Object.fromEntries(
  HR_DECISION_OPTIONS.map((o) => [o.value, o.label]),
);

export function getHrDecisionLabel(
  decision?: string | null,
  options?: { short?: boolean },
): string {
  const key = normalizeKey(decision);
  const found = HR_DECISION_OPTIONS.find((o) => o.value === key);
  if (found) return options?.short ? found.shortLabel : found.label;
  return "Chưa đánh giá";
}

export function getHrDecisionTone(
  decision?: string | null,
): "secondary" | "warning" | "success" | "destructive" {
  const key = normalizeKey(decision);
  return HR_DECISION_OPTIONS.find((o) => o.value === key)?.tone || "secondary";
}

// ---------------------------------------------------------------------------
// 6. Job Levels & Roadmap Difficulty
// ---------------------------------------------------------------------------

export const JOB_LEVEL_OPTIONS: { value: string; label: string }[] = [
  { value: "intern", label: "Intern" },
  { value: "fresher", label: "Fresher" },
  { value: "junior", label: "Junior" },
  { value: "mid", label: "Middle" },
  { value: "senior", label: "Senior" },
  { value: "lead", label: "Lead" },
];

export const JOB_LEVEL_LABELS: Record<string, string> = {
  intern: "Intern",
  internship: "Intern",
  fresher: "Fresher",
  entry: "Fresher",
  junior: "Junior",
  mid: "Middle",
  middle: "Middle",
  senior: "Senior",
  lead: "Lead",
  principal: "Principal",
  manager: "Manager",
  beginner: "Cơ bản",
  intermediate: "Trung cấp",
  advanced: "Nâng cao",
};

export function getJobLevelLabel(
  level?: string | null,
  fallback = "Middle",
): string {
  const raw = (level || "").trim();
  if (!raw) return fallback;
  const cleaned = raw.replace(/^level\s*:\s*/i, "").trim();
  const key = normalizeKey(cleaned);
  if (JOB_LEVEL_LABELS[key]) return JOB_LEVEL_LABELS[key];
  if (isLikelyInternalKey(cleaned)) return fallback;
  return cleaned;
}

// ---------------------------------------------------------------------------
// 7. Employment / Work Modes
// ---------------------------------------------------------------------------

export const EMPLOYMENT_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "Full-time", label: "Toàn thời gian" },
  { value: "Part-time", label: "Bán thời gian" },
  { value: "Hybrid", label: "Kết hợp trực tiếp & từ xa" },
  { value: "Remote", label: "Làm việc từ xa" },
  { value: "Onsite", label: "Làm việc tại văn phòng" },
  { value: "Internship", label: "Thực tập" },
];

const EMPLOYMENT_TYPE_MAP: Record<string, string> = {
  "full-time": "Toàn thời gian",
  full_time: "Toàn thời gian",
  fulltime: "Toàn thời gian",
  "part-time": "Bán thời gian",
  part_time: "Bán thời gian",
  parttime: "Bán thời gian",
  remote: "Làm việc từ xa",
  hybrid: "Kết hợp trực tiếp & từ xa",
  onsite: "Làm việc tại văn phòng",
  "on-site": "Làm việc tại văn phòng",
  on_site: "Làm việc tại văn phòng",
  internship: "Thực tập",
  intern: "Thực tập",
  contract: "Hợp đồng",
  freelance: "Cộng tác viên",
};

export function getEmploymentTypeLabel(
  value?: string | null,
  fallback = "Toàn thời gian",
): string {
  const raw = (value || "").trim();
  if (!raw) return fallback;
  const key = raw.toLowerCase().replace(/\s+/g, "_");
  return EMPLOYMENT_TYPE_MAP[key] || EMPLOYMENT_TYPE_MAP[raw.toLowerCase()] || raw;
}

// ---------------------------------------------------------------------------
// 8. Job, Session & Account Statuses
// ---------------------------------------------------------------------------

export const JOB_STATUS_LABELS: Record<string, string> = {
  active: "Đang tuyển",
  open: "Đang tuyển",
  closed: "Đã đóng",
  draft: "Bản nháp",
};

export function getJobStatusLabel(status?: string | null): string {
  const key = normalizeKey(status);
  return JOB_STATUS_LABELS[key] || "Đang tuyển";
}

export const SESSION_STATUS_LABELS: Record<string, string> = {
  completed: "Hoàn thành",
  in_progress: "Đang thực hiện",
  incomplete: "Chưa hoàn thành",
  abandoned: "Chưa hoàn thành",
};

export function getSessionStatusLabel(status?: string | null): string {
  const key = normalizeKey(status);
  return SESSION_STATUS_LABELS[key] || "Đang thực hiện";
}

// ---------------------------------------------------------------------------
// 9. Integrity Ranks & Gaze Directions
// ---------------------------------------------------------------------------

export const INTEGRITY_RANK_LABELS: Record<string, string> = {
  HIGH: "Cao",
  MEDIUM: "Trung bình",
  LOW: "Thấp",
};

export function getIntegrityRankLabel(rank?: string | null): string {
  const key = (rank || "").trim().toUpperCase();
  return INTEGRITY_RANK_LABELS[key] || "Chưa đánh giá";
}

export const GAZE_DIRECTION_LABELS: Record<string, string> = {
  NHIN_THANG: "Nhìn thẳng",
  NHIN_TRAI: "Nhìn sang trái",
  NHIN_PHAI: "Nhìn sang phải",
  NHIN_LEN: "Nhìn lên trên",
  NHIN_XUONG: "Nhìn xuống dưới",
  NO_FACE: "Rời khỏi khung hình",
  OFF_SCREEN: "Rời khỏi khung hình",
  SECOND_PERSON: "Phát hiện người thứ hai",
  TAB_SWITCH: "Rời khỏi cửa sổ phỏng vấn",
  AWAY: "Nhìn lệch hướng",
};

export function getGazeDirectionLabel(direction?: string | null): string {
  const raw = (direction || "").trim();
  if (!raw) return "Nhìn lệch hướng";
  const key = raw.toUpperCase().replace(/\s+/g, "_");
  return GAZE_DIRECTION_LABELS[key] || "Nhìn lệch hướng";
}

// ---------------------------------------------------------------------------
// 10. Friendly HTTP & Network Fallback Errors (Never show raw "HTTP 500" or "Failed to fetch")
// ---------------------------------------------------------------------------

export class ApiHttpError extends Error {
  status: number;
  isSystemError: boolean;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
    this.isSystemError = status === 0 || status >= 500;
  }
}

const RAW_TECHNICAL_ERROR_PATTERNS = [
  /^HTTP\s+\d+$/i,
  /^TTS\s+HTTP\s+\d+$/i,
  /^Database unavailable$/i,
  /^Internal Server Error$/i,
  /^Bad Gateway$/i,
  /^Service Unavailable$/i,
  /^Gateway Timeout$/i,
  /^Not Found$/i,
  /^Unauthorized$/i,
  /^Forbidden$/i,
  /^Failed to fetch$/i,
  /^NetworkError/i,
  /^Load failed$/i,
];

const NETWORK_ERROR_KEYWORDS = [
  "failed to fetch",
  "networkerror",
  "load failed",
  "network request failed",
  "err_network",
  "err_connection",
  "aborterror",
  "the operation was aborted",
];

function isRawTechnicalDetail(value: string): boolean {
  return RAW_TECHNICAL_ERROR_PATTERNS.some((re) => re.test(value));
}

export function formatFriendlyHttpError(
  status: number,
  detail?: string | null,
): string {
  const cleaned = (detail || "").trim();
  if (cleaned && !isRawTechnicalDetail(cleaned)) {
    return cleaned;
  }
  switch (status) {
    case 400:
      return "Yêu cầu chưa hợp lệ. Vui lòng kiểm tra lại thông tin.";
    case 401:
      return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy dữ liệu yêu cầu.";
    case 409:
      return "Dữ liệu đã tồn tại hoặc không thể ghi đè.";
    case 413:
      return "Tệp tải lên vượt quá dung lượng cho phép.";
    case 422:
      return "Thông tin nhập vào chưa đúng định dạng.";
    case 429:
      return "Bạn thao tác quá nhanh. Vui lòng đợi vài giây rồi thử lại.";
    case 502:
    case 503:
    case 504:
      return "Hệ thống đang tạm gián đoạn. Vui lòng thử lại sau ít phút.";
    default:
      return "Hệ thống tạm thời gặp sự cố. Vui lòng thử lại sau.";
  }
}

export function isNetworkOrSystemError(err: unknown): boolean {
  if (err instanceof ApiHttpError) return err.isSystemError;
  if (err instanceof Error) {
    const lower = err.message.trim().toLowerCase();
    if (NETWORK_ERROR_KEYWORDS.some((kw) => lower.includes(kw))) return true;
    if (
      lower.includes("tạm gián đoạn") ||
      lower.includes("kết nối đến máy chủ") ||
      lower.includes("tạm thời gặp sự cố")
    ) {
      return true;
    }
  }
  return false;
}

export function formatFriendlyError(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    const cleaned = err.message.trim();
    const lower = cleaned.toLowerCase();
    if (NETWORK_ERROR_KEYWORDS.some((kw) => lower.includes(kw))) {
      return "Không thể kết nối đến máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.";
    }
    if (cleaned && !isRawTechnicalDetail(cleaned)) {
      return cleaned;
    }
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// 11. Accent-insensitive Vietnamese Search Helper
// ---------------------------------------------------------------------------

export function normalizeVietnameseText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesVietnameseSearch(
  haystack: string | null | undefined,
  query: string,
): boolean {
  const normalizedQuery = normalizeVietnameseText(query);
  if (!normalizedQuery) return true;
  if (!haystack) return false;
  return normalizeVietnameseText(haystack).includes(normalizedQuery);
}
