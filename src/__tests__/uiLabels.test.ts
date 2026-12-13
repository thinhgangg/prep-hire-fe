// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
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

    expect(getHrDecisionLabel("pending")).toBe("Chờ đánh giá");
    expect(getHrDecisionLabel("shortlisted")).toBe("Vào danh sách rút gọn");
    expect(getHrDecisionLabel("interview_next")).toBe("Mời vòng tiếp theo");
    expect(getHrDecisionLabel("hired")).toBe("Đề nghị tuyển dụng");
    expect(getHrDecisionLabel("rejected")).toBe("Chưa phù hợp");

    expect(getJobLevelLabel("intern")).toBe("Thực tập sinh");
    expect(getJobLevelLabel("Level: MID")).toBe("Trung cấp");
    expect(getJobLevelLabel("senior")).toBe("Cao cấp");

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
  });
});

