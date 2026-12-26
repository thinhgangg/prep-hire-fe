import { describe, expect, it } from "vitest";
import {
  buildAverageCompetencies,
  buildHiringPipelineData,
  buildQualityDonutData,
  buildScoreHistogramData,
  buildSkillRadarData,
  buildUserScoreProgressData,
  fillMissingDates,
  getEffectiveSessionScore,
  getScoreMeta,
  getScoreThresholdColor,
  getScoreTier,
  getTopAndWeakestCompetency,
  type EvaluatedSessionItem,
} from "@/utils/dashboardMetrics";
import {
  deduplicateJobSkills,
  getAvatarInitials,
} from "@/utils/scoreMeta";
import {
  getSessionJobTitle,
  type InterviewSession,
} from "@/services/interviewApi";

function makeEvaluated(
  id: string,
  score: number,
  isCompleted: boolean,
  isoDate: string,
): EvaluatedSessionItem {
  const createdAt = `${isoDate}T10:00:00Z`;
  const session: InterviewSession = {
    session_id: id,
    status: isCompleted ? "completed" : "active",
    language: "vi",
    max_questions: 5,
    current_stage: isCompleted ? "completed" : "technical",
    current_question: null,
    created_at: createdAt,
    turns: [],
    job_profile_json: { title: "Software Engineer" },
  };
  return {
    session,
    eval: {
      overallScore: score,
      jobTitle: "Software Engineer",
      competencies: [
        { label: "Chuyên môn", score },
        { label: "Giải quyết VĐ", score },
        { label: "Kinh nghiệm", score },
        { label: "Giao tiếp", score },
      ],
    },
    candidateName: "Ứng viên 1",
    jobTitle: "Software Engineer",
    answeredTurns: isCompleted ? 5 : 1,
    timestamp: new Date(createdAt).getTime(),
    isCompleted,
  };
}

describe("dashboardMetrics utilities", () => {
  it("fills missing dates continuously with zero counts", () => {
    const items = [
      makeEvaluated("s1", 85, true, "2026-11-20"),
      makeEvaluated("s2", 40, false, "2026-11-20"),
      makeEvaluated("s3", 72, true, "2026-11-22"),
    ];
    const series = fillMissingDates(items, "2026-11-20", "2026-11-22");
    expect(series).toHaveLength(3);
    expect(series[0]).toMatchObject({
      isoDate: "2026-11-20",
      completed: 1,
      incomplete: 1,
      total: 2,
    });
    expect(series[1]).toMatchObject({
      isoDate: "2026-11-21",
      completed: 0,
      incomplete: 0,
      total: 0,
    });
    expect(series[2]).toMatchObject({
      isoDate: "2026-11-22",
      completed: 1,
      incomplete: 0,
      total: 1,
    });
  });

  it("charts only completed sessions on user progress with sequential #1..#N labels", () => {
    const items = [
      makeEvaluated("s1", 60, true, "2026-11-18"),
      makeEvaluated("s2", 0, false, "2026-11-19"),
      makeEvaluated("s3", 86, true, "2026-11-20"),
    ];
    const progress = buildUserScoreProgressData(items);
    expect(progress.points).toHaveLength(2);
    expect(progress.points.map((p) => p.orderLabel)).toEqual(["#1", "#2"]);
    expect(progress.points[1].isLatest).toBe(true);
    expect(progress.averageScore).toBe(73);
  });

  it("buckets completed scores into 5 threshold-aligned histogram bins and 3 quality segments", () => {
    const items = [
      makeEvaluated("s1", 15, true, "2026-11-18"),
      makeEvaluated("s2", 55, true, "2026-11-19"),
      makeEvaluated("s3", 88, true, "2026-11-20"),
      makeEvaluated("s4", 42, false, "2026-11-21"), // incomplete: must NOT be counted
    ];
    const hist = buildScoreHistogramData(items);
    expect(hist.find((b) => b.min === 0 && b.max === 25)?.count).toBe(1);
    expect(hist.find((b) => b.min === 50 && b.max === 65)?.count).toBe(1);
    expect(hist.find((b) => b.min === 80 && b.max === 100)?.count).toBe(1);
    expect(hist.reduce((acc, b) => acc + b.count, 0)).toBe(3);

    const donut = buildQualityDonutData(items);
    expect(donut.totalScored).toBe(3);
    expect(donut.segments.reduce((acc, s) => acc + s.count, 0)).toBe(3);
    expect(donut.segments.map((s) => s.count)).toEqual([1, 1, 1]);
  });

  it("classifies score tiers consistently across labels, tones, and bar colors", () => {
    expect(getScoreMeta(85)).toMatchObject({
      label: "Tốt",
      hrLabel: "Phù hợp cao",
      badgeTone: "success",
      hex: "#10B981",
    });
    expect(getScoreMeta(52)).toMatchObject({
      label: "Khá",
      hrLabel: "Cần xem xét",
      badgeTone: "warning",
      hex: "#F59E0B",
    });
    expect(getScoreMeta(14)).toMatchObject({
      label: "Cần cải thiện",
      hrLabel: "Chưa phù hợp",
      badgeTone: "destructive",
      hex: "#EF4444",
    });
    expect(getScoreMeta(null)).toMatchObject({
      label: "—",
      badgeTone: "neutral",
    });
    expect(getScoreTier(52).label).toBe("Khá");
    expect(getScoreThresholdColor(52, true)).toBe(
      getScoreThresholdColor(52, false),
    );
    expect(getScoreThresholdColor(82, true)).toBe("#10B981");
  });

  it("avoids avatar collisions, deduplicates job tags, and humanizes Uploaded JD", () => {
    expect(getAvatarInitials("Ứng viên 1")).toBe("U1");
    expect(getAvatarInitials("Ứng viên 18")).toBe("U18");
    expect(getAvatarInitials("Ứng viên 1")).not.toBe(
      getAvatarInitials("Ứng viên 18"),
    );
    expect(getAvatarInitials("Nguyễn Đình Duy")).toBe("ND");

    expect(
      deduplicateJobSkills(
        ["React", "react", "Hồ Chí Minh", "Level: MID", "Dữ liệu thực", "TypeScript"],
        "Quận 1, Hồ Chí Minh",
        "mid",
      ),
    ).toEqual(["React", "TypeScript"]);

    expect(
      getSessionJobTitle({
        session_id: "s1",
        status: "completed",
        language: "vi",
        max_questions: 5,
        current_stage: "completed",
        current_question: null,
        turns: [],
        job_profile_json: { title: "Uploaded JD" },
      }),
    ).toBe("JD ứng viên tự tải lên");
  });

  it("builds 5-axis skill radar data and maps short competency labels", () => {
    const radar = buildSkillRadarData([
      { label: "Kiến thức chuyên môn & Nền tảng", score: 82 },
      { label: "Kỹ năng giải quyết vấn đề & Tư duy", score: 74 },
      { label: "Kinh nghiệm thực chiến & Dự án", score: 68 },
      { label: "Kỹ năng giao tiếp & Trình bày", score: 90 },
      { label: "Độ phù hợp công việc & Nhất quán", score: 77 },
      { label: "Nhóm thứ 6 (bỏ qua)", score: 50 },
    ]);
    expect(radar).toHaveLength(5);
    expect(radar.map((p) => p.skill)).toEqual([
      "Chuyên môn",
      "Giải quyết VĐ",
      "Kinh nghiệm",
      "Giao tiếp",
      "Phù hợp vị trí",
    ]);
    expect(radar[4]).toMatchObject({
      score: 77,
      fullMark: 100,
    });
  });

  it("identifies the true strongest and weakest competency instead of index 0", () => {
    const res = getTopAndWeakestCompetency([
      { label: "Kiến thức chuyên môn & Nền tảng", score: 70 },
      { label: "Kỹ năng giải quyết vấn đề & Tư duy", score: 45 },
      { label: "Kỹ năng giao tiếp & Trình bày", score: 92 },
    ]);
    expect(res.strongest).toMatchObject({
      shortLabel: "Giao tiếp",
      score: 92,
    });
    expect(res.weakest).toMatchObject({
      shortLabel: "Giải quyết VĐ",
      score: 45,
    });
    expect(getTopAndWeakestCompetency([])).toEqual({
      strongest: null,
      weakest: null,
    });
  });

  it("averages competencies across completed sessions only", () => {
    const s1 = makeEvaluated("s1", 60, true, "2026-11-18");
    s1.eval.competencies = [
      { label: "Kiến thức chuyên môn", score: 60 },
      { label: "Kỹ năng giao tiếp", score: 80 },
    ];
    const s2 = makeEvaluated("s2", 80, true, "2026-11-19");
    s2.eval.competencies = [
      { label: "Kiến thức chuyên môn", score: 90 },
      { label: "Kỹ năng giao tiếp", score: 70 },
    ];
    const incomplete = makeEvaluated("s3", 10, false, "2026-11-20");
    incomplete.eval.competencies = [
      { label: "Kiến thức chuyên môn", score: 10 },
      { label: "Kỹ năng giao tiếp", score: 10 },
    ];

    const averages = buildAverageCompetencies([s1, s2, incomplete]);
    expect(averages).toEqual([
      {
        label: "Kiến thức chuyên môn",
        shortLabel: "Chuyên môn",
        score: 75,
        count: 2,
      },
      {
        label: "Kỹ năng giao tiếp",
        shortLabel: "Giao tiếp",
        score: 75,
        count: 2,
      },
    ]);
  });

  it("builds hiring pipeline counts and orders pending reviews newest first", () => {
    const pOld = makeEvaluated("p-old", 72, true, "2026-11-10");
    const pNew = makeEvaluated("p-new", 78, true, "2026-11-20");
    const shortlisted = makeEvaluated("sh", 85, true, "2026-11-15");
    shortlisted.session.review = {
      session_id: "sh",
      shortlisted: true,
      decision: "shortlisted",
      updated_at: "2026-11-16T00:00:00Z",
    };
    const nextRound = makeEvaluated("nx", 88, true, "2026-11-16");
    nextRound.session.review = {
      session_id: "nx",
      shortlisted: true,
      decision: "interview_next",
      updated_at: "2026-11-17T00:00:00Z",
    };
    const hired = makeEvaluated("hi", 94, true, "2026-11-17");
    hired.session.review = {
      session_id: "hi",
      shortlisted: true,
      decision: "hired",
      updated_at: "2026-11-18T00:00:00Z",
    };
    const rejected = makeEvaluated("rj", 40, true, "2026-11-18");
    rejected.session.review = {
      session_id: "rj",
      shortlisted: false,
      decision: "rejected",
      updated_at: "2026-11-19T00:00:00Z",
    };
    const incomplete = makeEvaluated("inc", 0, false, "2026-11-21");

    const pipeline = buildHiringPipelineData([
      pOld,
      shortlisted,
      nextRound,
      hired,
      rejected,
      pNew,
      incomplete,
    ]);

    expect(pipeline.totalCompleted).toBe(6);
    expect(pipeline.pending).toBe(2);
    expect(pipeline.shortlisted).toBe(1);
    expect(pipeline.interview_next).toBe(1);
    expect(pipeline.hired).toBe(1);
    expect(pipeline.rejected).toBe(1);
    expect(pipeline.needsReviewSessions.map((i) => i.session.session_id)).toEqual([
      "p-new",
      "p-old",
    ]);
  });

  it("prefers review override_score over AI overallScore across score aggregations", () => {
    const overridden = makeEvaluated("s1", 62, true, "2026-11-20");
    overridden.session.review = {
      session_id: "s1",
      shortlisted: true,
      decision: "shortlisted",
      override_score: 88,
      updated_at: "2026-11-21T00:00:00Z",
    };
    const normal = makeEvaluated("s2", 45, true, "2026-11-19");

    expect(getEffectiveSessionScore(overridden)).toBe(88);
    expect(getEffectiveSessionScore(normal)).toBe(45);

    const hist = buildScoreHistogramData([overridden, normal]);
    expect(hist.find((b) => b.min === 80 && b.max === 100)?.count).toBe(1);
    expect(hist.find((b) => b.min === 50 && b.max === 65)?.count).toBe(0);

    const donut = buildQualityDonutData([overridden, normal]);
    expect(donut.segments.map((s) => s.count)).toEqual([1, 0, 1]);
  });
});
