// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  ApiHttpError,
  formatFriendlyError,
  formatFriendlyHttpError,
  getCompetencyLabel,
  getCvBreakdownLabel,
  getEmploymentTypeLabel,
  getGazeDirectionLabel,
  getHrDecisionLabel,
  getIntegrityRankLabel,
  getInterviewStageLabel,
  getJobLevelLabel,
  getSessionStatusLabel,
  getUserRoleLabel,
  isNetworkOrSystemError,
  matchesVietnameseSearch,
} from "../utils/uiLabels";

describe("Centralized UI Labels mapping", () => {
  it("maps internal interview stages to natural Vietnamese and hides unknown snake_case", () => {
    expect(getInterviewStageLabel("introduction")).toBe("Giới thiệu");
    expect(getInterviewStageLabel("cv_evidence")).toBe("Minh chứng từ CV");
    expect(getInterviewStageLabel("technical")).toBe("Chuyên môn kỹ thuật");
    expect(getInterviewStageLabel("problem_solving")).toBe("Giải quyết vấn đề");
    expect(getInterviewStageLabel("closing")).toBe("Tổng kết");
    expect(getInterviewStageLabel("unknown_internal_stage")).toBe("Phỏng vấn năng lực");
  });

  it("maps competencies, micro-criteria, and CV breakdown keys cleanly", () => {
    expect(getCompetencyLabel("technical_knowledge")).toBe("Kiến thức chuyên môn");
    expect(getCompetencyLabel("problem_solving")).toBe("Khả năng giải quyết vấn đề");
    expect(getCompetencyLabel("cv_evidence")).toBe("Minh chứng từ CV");
    expect(getCompetencyLabel("expected_signal_coverage")).toBe("Độ đầy đủ ý cốt lõi");
    expect(getCvBreakdownLabel("atsReadability")).toBe("Khả năng đọc hồ sơ tự động");
    expect(getCvBreakdownLabel("skillMatch")).toBe("Mức độ khớp kỹ năng");
  });

  it("maps roles, HR decisions, job levels, employment modes, statuses, integrity ranks, and gaze directions", () => {
    expect(getUserRoleLabel("CANDIDATE")).toBe("Ứng viên");
    expect(getUserRoleLabel("HR")).toBe("Nhà tuyển dụng");
    expect(getUserRoleLabel("ADMIN")).toBe("Quản trị viên");

    expect(getHrDecisionLabel("pending")).toBe("Chưa đánh giá");
    expect(getHrDecisionLabel("pending", { short: true })).toBe("Chưa đánh giá");
    expect(getHrDecisionLabel("shortlisted")).toBe("Tiềm năng");
    expect(getHrDecisionLabel("shortlisted", { short: true })).toBe("Tiềm năng");
    expect(getHrDecisionLabel("interview_next")).toBe("Mời vòng tiếp");
    expect(getHrDecisionLabel("hired")).toBe("Đề nghị tuyển dụng");
    expect(getHrDecisionLabel("rejected")).toBe("Chưa phù hợp");

    expect(getJobLevelLabel("intern")).toBe("Intern");
    expect(getJobLevelLabel("fresher")).toBe("Fresher");
    expect(getJobLevelLabel("junior")).toBe("Junior");
    expect(getJobLevelLabel("Level: MID")).toBe("Middle");
    expect(getJobLevelLabel("senior")).toBe("Senior");
    expect(getJobLevelLabel("lead")).toBe("Lead");

    expect(getEmploymentTypeLabel("Full-time")).toBe("Toàn thời gian");
    expect(getEmploymentTypeLabel("hybrid")).toBe("Kết hợp trực tiếp & từ xa");
    expect(getEmploymentTypeLabel("onsite")).toBe("Làm việc tại văn phòng");

    expect(getSessionStatusLabel("completed")).toBe("Hoàn thành");
    expect(getSessionStatusLabel("in_progress")).toBe("Đang thực hiện");

    expect(getIntegrityRankLabel("HIGH")).toBe("Cao");
    expect(getIntegrityRankLabel("MEDIUM")).toBe("Trung bình");
    expect(getIntegrityRankLabel("LOW")).toBe("Thấp");

    expect(getGazeDirectionLabel("NHIN TRAI")).toBe("Nhìn sang trái");
    expect(getGazeDirectionLabel("TAB_SWITCH")).toBe("Rời khỏi cửa sổ phỏng vấn");
  });

  it("converts raw HTTP status codes into friendly Vietnamese errors while preserving server details", () => {
    expect(formatFriendlyHttpError(500)).not.toContain("HTTP 500");
    expect(formatFriendlyHttpError(401, "HTTP 401")).toContain("Phiên đăng nhập");
    expect(formatFriendlyHttpError(403, "Bạn không có quyền truy cập.")).toBe(
      "Bạn không có quyền truy cập.",
    );
    expect(formatFriendlyHttpError(503, "Database unavailable")).not.toContain(
      "Database",
    );
    expect(formatFriendlyHttpError(503, "Database unavailable")).toContain(
      "tạm gián đoạn",
    );
  });

  it("formats raw network errors and classifies system errors accurately", () => {
    const netMsg = formatFriendlyError(
      new TypeError("Failed to fetch"),
      "Lỗi mặc định",
    );
    expect(netMsg).toContain("Không thể kết nối đến máy chủ");
    expect(netMsg).not.toContain("Failed to fetch");

    expect(isNetworkOrSystemError(new ApiHttpError("Gián đoạn", 503))).toBe(true);
    expect(isNetworkOrSystemError(new ApiHttpError("Mất mạng", 0))).toBe(true);
    expect(isNetworkOrSystemError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isNetworkOrSystemError(new ApiHttpError("Sai mật khẩu", 401))).toBe(
      false,
    );
  });

  it("matches Vietnamese search queries both with and without diacritics", () => {
    expect(matchesVietnameseSearch("Nguyễn Đình Duy", "nguyen dinh duy")).toBe(
      true,
    );
    expect(matchesVietnameseSearch("Nguyễn Đình Duy", "dinh")).toBe(true);
    expect(matchesVietnameseSearch("Nguyễn Đình Duy", "Đình")).toBe(true);
    expect(matchesVietnameseSearch("Nguyễn Đình Duy", "nguyễn")).toBe(true);
    expect(matchesVietnameseSearch("Thực tập sinh IT", "thuc tap")).toBe(true);
    expect(matchesVietnameseSearch("Nguyễn Đình Duy", "tran")).toBe(false);
  });
});

