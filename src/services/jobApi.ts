import { getAuthHeaders, notifyUnauthorized } from "./authStorage";

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_BE_URL ||
  "http://127.0.0.1:8000"
).replace(/\/$/, "");

export type DbJob = {
  id: number;
  title: string;
  company: string;
  location: string;
  level?: string | null;
  status?: "active" | "closed" | "draft";
  employment_type?: string | null;
  skills: string[];
  accent: string;
  created_by_user_id?: number | null;
  interview_max_questions?: number;
  interview_time_limit_sec?: number;
  gaze_tracking_enabled?: boolean;
  max_attempts?: number;
};

export type JobDetail = {
  job_id: number;
  title: string;
  company_name?: string | null;
  location?: string | null;
  level?: string | null;
  employment_type?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;
  currency?: string | null;
  status?: "active" | "closed" | "draft" | string | null;
  job_description?: string | null;
  role_responsibilities?: string | null;
  skills_qualifications?: string | null;
  benefits?: string | null;
  job_requirements?: string[];
  source_website?: string | null;
  source_url?: string | null;
  created_at?: string | null;
  created_by_user_id?: number | null;
  interview_max_questions?: number;
  interview_time_limit_sec?: number;
  gaze_tracking_enabled?: boolean;
  max_attempts?: number;
};

export type ManagedJobPayload = {
  title: string;
  company_name: string;
  location?: string;
  level?: string;
  employment_type?: string;
  salary_min?: number | null;
  salary_max?: number | null;
  currency?: string;
  description: string;
  role_responsibilities?: string;
  skills_qualifications?: string;
  benefits?: string;
  status?: "active" | "closed" | "draft";
  interview_max_questions?: number;
  interview_time_limit_sec?: number;
  gaze_tracking_enabled?: boolean;
  max_attempts?: number;
};

export type JobReportSessionRow = {
  session_id: string;
  user_id?: number | null;
  candidate_name?: string | null;
  candidate_email?: string | null;
  status: string;
  ai_score?: number | null;
  override_score?: number | null;
  effective_score?: number | null;
  integrity_score?: number | null;
  integrity_rank?: string | null;
  decision: string;
  shortlisted: boolean;
  created_at: string;
  completed_at?: string | null;
};

export type JobReportResponse = {
  job_id: number;
  title: string;
  company_name?: string | null;
  status: string;
  total_sessions: number;
  completed_sessions: number;
  active_sessions: number;
  avg_score?: number | null;
  avg_integrity_score?: number | null;
  decisions: Record<string, number>;
  sessions: JobReportSessionRow[];
};

const ACCENT_COLORS = [
  "#5b5bd6",
  "#12805c",
  "#d97745",
  "#0284c7",
  "#7c3aed",
  "#db2777",
  "#ca8a04",
  "#0d9488",
];

const JOBS_CACHE_TTL_MS = 60_000;
let cachedJobs: DbJob[] | null = null;
let cachedAt = 0;
let inFlightJobs: Promise<DbJob[]> | null = null;

export function invalidateJobOptionsCache(): void {
  cachedJobs = null;
  cachedAt = 0;
}

function mapJobs(rawJobs: any[]): DbJob[] {
  return rawJobs.map((item: any, idx: number) => {
    const realSkills = Array.isArray(item.skills)
      ? item.skills.filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
      : [];
    return {
      id: item.job_id,
      title: item.title,
      company: item.company_name || "Doanh nghiệp Công nghệ",
      location: item.location || "Việt Nam",
      level: item.level || null,
      status: item.status || "active",
      employment_type: item.employment_type || null,
      accent: ACCENT_COLORS[idx % ACCENT_COLORS.length],
      created_by_user_id: item.created_by_user_id ?? null,
      interview_max_questions: item.interview_max_questions ?? 8,
      interview_time_limit_sec: item.interview_time_limit_sec ?? 120,
      gaze_tracking_enabled: item.gaze_tracking_enabled ?? true,
      max_attempts: item.max_attempts ?? 0,
      skills:
        realSkills.length > 0
          ? realSkills
          : [
              item.level ? `Level: ${String(item.level).toUpperCase()}` : "Toàn thời gian",
              item.location || "Việt Nam",
            ],
    };
  });
}

export function getCachedRealJobs(): DbJob[] {
  return cachedJobs || [];
}

export async function fetchRealJobs(forceRefresh = false): Promise<DbJob[]> {
  const now = Date.now();
  if (!forceRefresh && cachedJobs && now - cachedAt < JOBS_CACHE_TTL_MS) {
    return cachedJobs;
  }

  if (inFlightJobs) {
    return inFlightJobs;
  }

  inFlightJobs = (async () => {
    try {
      const res = await fetch(`${API_BASE}/api/v1/jobs/?limit=100&status_filter=active`, {
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        notifyUnauthorized();
        return [];
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const jobs = Array.isArray(data.jobs) ? mapJobs(data.jobs) : [];
      cachedJobs = jobs;
      cachedAt = Date.now();
      return jobs;
    } catch (err) {
      console.warn("Cannot fetch real jobs:", err);
      return cachedJobs || [];
    } finally {
      inFlightJobs = null;
    }
  })();

  return inFlightJobs;
}

// ============================================================================
// Admin Job CRUD APIs
// ============================================================================

async function parseJson<T>(res: Response): Promise<T> {
  if (res.status === 401) notifyUnauthorized();
  if (res.ok) return res.json() as Promise<T>;
  let msg = `HTTP ${res.status}`;
  try {
    const body = await res.json();
    if (body.detail) msg = body.detail;
  } catch {}
  throw new Error(msg);
}

export async function listManagedJobs(limit = 100, mineOnly = false): Promise<DbJob[]> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (mineOnly) qs.set("mine_only", "true");
  const res = await fetch(`${API_BASE}/api/v1/jobs/?${qs.toString()}`, {
    headers: getAuthHeaders(),
  });
  const data = await parseJson<{ jobs: any[] }>(res);
  return Array.isArray(data.jobs) ? mapJobs(data.jobs) : [];
}

export async function createManagedJob(
  payload: ManagedJobPayload,
): Promise<DbJob> {
  const res = await fetch(`${API_BASE}/api/v1/jobs/`, {
    method: "POST",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  const raw = await parseJson<any>(res);
  invalidateJobOptionsCache();
  return mapJobs([raw])[0];
}

export async function uploadManagedJobFile(payload: {
  file: File;
  title?: string;
  company_name?: string;
  location?: string;
  level?: string;
  employment_type?: string;
  status?: "active" | "closed" | "draft";
  interview_max_questions?: number;
  interview_time_limit_sec?: number;
  gaze_tracking_enabled?: boolean;
  max_attempts?: number;
}): Promise<DbJob> {
  const form = new FormData();
  form.append("file", payload.file);
  if (payload.title?.trim()) form.append("title", payload.title.trim());
  if (payload.company_name?.trim()) {
    form.append("company_name", payload.company_name.trim());
  }
  if (payload.location?.trim()) form.append("location", payload.location.trim());
  if (payload.level?.trim()) form.append("level", payload.level.trim());
  if (payload.employment_type?.trim()) {
    form.append("employment_type", payload.employment_type.trim());
  }
  form.append("status", payload.status || "active");
  if (payload.interview_max_questions !== undefined) {
    form.append("interview_max_questions", String(payload.interview_max_questions));
  }
  if (payload.interview_time_limit_sec !== undefined) {
    form.append("interview_time_limit_sec", String(payload.interview_time_limit_sec));
  }
  if (payload.gaze_tracking_enabled !== undefined) {
    form.append("gaze_tracking_enabled", String(payload.gaze_tracking_enabled));
  }
  if (payload.max_attempts !== undefined) {
    form.append("max_attempts", String(payload.max_attempts));
  }

  const res = await fetch(`${API_BASE}/api/v1/jobs/upload`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: form,
  });
  const raw = await parseJson<any>(res);
  invalidateJobOptionsCache();
  return mapJobs([raw])[0];
}

export async function updateManagedJob(
  jobId: number,
  payload: Partial<ManagedJobPayload>,
): Promise<DbJob> {
  const res = await fetch(`${API_BASE}/api/v1/jobs/${jobId}`, {
    method: "PATCH",
    headers: getAuthHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(payload),
  });
  const raw = await parseJson<any>(res);
  invalidateJobOptionsCache();
  return mapJobs([raw])[0];
}

export async function deleteManagedJob(jobId: number): Promise<void> {
  const res = await fetch(`${API_BASE}/api/v1/jobs/${jobId}`, {
    method: "DELETE",
    headers: getAuthHeaders(),
  });
  await parseJson<{ status: string }>(res);
  invalidateJobOptionsCache();
}

export async function fetchJobDetail(jobId: number): Promise<JobDetail> {
  const res = await fetch(`${API_BASE}/api/v1/jobs/${jobId}`, {
    headers: getAuthHeaders(),
  });
  return parseJson<JobDetail>(res);
}

export async function fetchJobReport(jobId: number): Promise<JobReportResponse> {
  const res = await fetch(`${API_BASE}/api/v1/jobs/${jobId}/report`, {
    headers: getAuthHeaders(),
  });
  return parseJson<JobReportResponse>(res);
}
