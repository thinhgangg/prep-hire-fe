import { useEffect, useMemo, useState } from "react";
import {
  BriefcaseBusiness,
  Check,
  Copy,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import type { Page } from "@/App";
import {
  AppShell,
  FilterToolbar,
  PageHeader,
  SearchInput,
  StatCard,
} from "@/components/shared";
import { useAuth } from "@/auth/AuthContext";
import type { UserRole } from "@/auth/types";
import {
  USER_ROLE_LABELS,
  formatFriendlyError,
  getUserRoleLabel,
} from "@/utils/uiLabels";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "@/components/ui/toast";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pagination } from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createAdminUser,
  deleteAdminUser,
  listAdminUsers,
  resetAdminUserPassword,
  updateAdminUser,
  updateAdminUserRole,
  updateAdminUserStatus,
  type AdminUserRecord,
  type AdminUserSortOption,
} from "@/services/adminApi";
import { getAvatarInitials } from "@/utils/scoreMeta";

type Props = { go: (page: Page) => void };

function generateStrongPassword(length = 10): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const special = "@#$!";
  const all = upper + lower + digits + special;
  const required = [
    upper[Math.floor(Math.random() * upper.length)],
    lower[Math.floor(Math.random() * lower.length)],
    digits[Math.floor(Math.random() * digits.length)],
    special[Math.floor(Math.random() * special.length)],
  ];
  while (required.length < length) {
    required.push(all[Math.floor(Math.random() * all.length)]);
  }
  for (let i = required.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [required[i], required[j]] = [required[j], required[i]];
  }
  return required.join("");
}

const ROLE_ORDER: Record<UserRole, number> = {
  ADMIN: 0,
  HR: 1,
  CANDIDATE: 2,
};

const ROLE_LABEL: Record<UserRole, string> = {
  CANDIDATE: USER_ROLE_LABELS.CANDIDATE,
  HR: USER_ROLE_LABELS.HR,
  ADMIN: USER_ROLE_LABELS.ADMIN,
};

export function AccountsPage({ go }: Props) {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<AdminUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
  const [sortBy, setSortBy] = useState<AdminUserSortOption>("newest");
  const [page, setPage] = useState(1);
  const pageSize = 8;

  // Create Account Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newUserForm, setNewUserForm] = useState<{
    name: string;
    email: string;
    password: string;
    role: UserRole;
  }>({ name: "", email: "", password: "", role: "HR" });
  const [creating, setCreating] = useState(false);

  // Edit Account Dialog
  const [editTarget, setEditTarget] = useState<AdminUserRecord | null>(null);
  const [editForm, setEditForm] = useState<{
    name: string;
    email: string;
    phone: string;
    current_role: string;
    location: string;
    role: UserRole;
  }>({
    name: "",
    email: "",
    phone: "",
    current_role: "",
    location: "",
    role: "CANDIDATE",
  });
  const [savingEdit, setSavingEdit] = useState(false);

  // Reset Password Dialog
  const [resetTarget, setResetTarget] = useState<AdminUserRecord | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [copiedPw, setCopiedPw] = useState(false);
  const [resettingPw, setResettingPw] = useState(false);

  // Delete Account Dialog
  const [deleteTarget, setDeleteTarget] = useState<AdminUserRecord | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  // Lock/Unlock & Role Elevation Confirm Dialogs
  const [statusTarget, setStatusTarget] = useState<{
    user: AdminUserRecord;
    nextActive: boolean;
  } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [roleConfirmTarget, setRoleConfirmTarget] = useState<{
    user: AdminUserRecord;
    nextRole: UserRole;
  } | null>(null);
  const [updatingRole, setUpdatingRole] = useState(false);

  const showNotice = (type: "ok" | "err", text: string) => {
    if (type === "ok") toast.success(text);
    else toast.error(text);
  };

  useEffect(() => {
    setLoading(true);
    listAdminUsers({ limit: 300, sort_by: "newest" })
      .then((res) => setAccounts(res.users || []))
      .catch((err: unknown) =>
        showNotice(
          "err",
          formatFriendlyError(err, "Không thể tải danh sách tài khoản."),
        ),
      )
      .finally(() => setLoading(false));
  }, []);

  const stats = useMemo(() => {
    let admin = 0;
    let hr = 0;
    let candidate = 0;
    for (const acc of accounts) {
      if (acc.role === "ADMIN") admin += 1;
      else if (acc.role === "HR") hr += 1;
      else candidate += 1;
    }
    return { total: accounts.length, admin, hr, candidate };
  }, [accounts]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = accounts.filter((acc) => {
      if (roleFilter !== "ALL" && acc.role !== roleFilter) return false;
      if (!q) return true;
      return (
        acc.name.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        (acc.phone || "").toLowerCase().includes(q) ||
        (acc.current_role || "").toLowerCase().includes(q) ||
        (acc.location || "").toLowerCase().includes(q)
      );
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "oldest") return a.user_id_num - b.user_id_num;
      if (sortBy === "name_asc") return a.name.localeCompare(b.name, "vi");
      if (sortBy === "name_desc") return b.name.localeCompare(a.name, "vi");
      if (sortBy === "role") {
        const diff = (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9);
        return diff !== 0 ? diff : a.name.localeCompare(b.name, "vi");
      }
      return b.user_id_num - a.user_id_num;
    });
  }, [accounts, search, roleFilter, sortBy]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredAndSorted.length / pageSize),
  );
  const safePage = Math.min(page, totalPages);
  const paginated = filteredAndSorted.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const executeRoleChange = async (
    target: AdminUserRecord,
    nextRole: UserRole,
  ) => {
    setUpdatingRole(true);
    try {
      const updated = await updateAdminUserRole(target.user_id_num, nextRole);
      setAccounts((prev) =>
        prev.map((u) => (u.user_id_num === updated.user_id_num ? updated : u)),
      );
      setRoleConfirmTarget(null);
      showNotice(
        "ok",
        `Đã đổi vai trò của ${updated.email} sang ${ROLE_LABEL[updated.role] || updated.role}.`,
      );
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể thay đổi vai trò.");
    } finally {
      setUpdatingRole(false);
    }
  };

  const handleQuickRoleChange = (
    target: AdminUserRecord,
    nextRole: UserRole,
  ) => {
    if (nextRole === "ADMIN" && target.role !== "ADMIN") {
      setRoleConfirmTarget({ user: target, nextRole });
      return;
    }
    void executeRoleChange(target, nextRole);
  };

  const executeStatusChange = async (
    target: AdminUserRecord,
    nextActive: boolean,
  ) => {
    setUpdatingStatus(true);
    try {
      const updated = await updateAdminUserStatus(
        target.user_id_num,
        nextActive,
      );
      setAccounts((prev) =>
        prev.map((u) => (u.user_id_num === updated.user_id_num ? updated : u)),
      );
      setStatusTarget(null);
      showNotice(
        "ok",
        nextActive
          ? `Đã mở khóa tài khoản ${updated.email}.`
          : `Đã tạm khóa tài khoản ${updated.email}.`,
      );
    } catch (err: any) {
      showNotice(
        "err",
        err?.message || "Không thể cập nhật trạng thái tài khoản.",
      );
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleToggleAccountStatus = (target: AdminUserRecord) => {
    const nextActive = !(target.is_active ?? true);
    setStatusTarget({ user: target, nextActive });
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await createAdminUser(newUserForm);
      setAccounts((prev) => [created, ...prev]);
      setPage(1);
      setCreateOpen(false);
      setNewUserForm({ name: "", email: "", password: "", role: "HR" });
      showNotice(
        "ok",
        `Đã tạo tài khoản ${created.email} với vai trò ${ROLE_LABEL[created.role] || created.role}.`,
      );
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể tạo tài khoản mới.");
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (acc: AdminUserRecord) => {
    setEditTarget(acc);
    setEditForm({
      name: acc.name || "",
      email: acc.email || "",
      phone: acc.phone || "",
      current_role: acc.current_role || "",
      location: acc.location || "",
      role: acc.role,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      const updated = await updateAdminUser(editTarget.user_id_num, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        current_role: editForm.current_role.trim(),
        location: editForm.location.trim(),
        role:
          editTarget.user_id_num === user?.user_id_num
            ? editTarget.role
            : editForm.role,
      });
      setAccounts((prev) =>
        prev.map((u) => (u.user_id_num === updated.user_id_num ? updated : u)),
      );
      setEditTarget(null);
      showNotice("ok", `Đã cập nhật thông tin cho ${updated.email}.`);
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể cập nhật thông tin.");
    } finally {
      setSavingEdit(false);
    }
  };

  const openResetPasswordModal = (acc: AdminUserRecord) => {
    setResetTarget(acc);
    setNewPassword(generateStrongPassword(10));
    setCopiedPw(false);
  };

  const handleCopyPassword = async () => {
    if (!newPassword) return;
    try {
      await navigator.clipboard.writeText(newPassword);
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 2000);
    } catch {}
  };

  const handleConfirmResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 6) return;
    setResettingPw(true);
    try {
      const res = await resetAdminUserPassword(
        resetTarget.user_id_num,
        newPassword,
      );
      showNotice(
        "ok",
        res.message || `Đã cấp lại mật khẩu cho ${resetTarget.email}.`,
      );
      setResetTarget(null);
      setNewPassword("");
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể cấp lại mật khẩu.");
    } finally {
      setResettingPw(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteAdminUser(deleteTarget.user_id_num);
      setAccounts((prev) =>
        prev.filter((u) => u.user_id_num !== deleteTarget.user_id_num),
      );
      showNotice("ok", `Đã xóa tài khoản ${deleteTarget.email}.`);
      setDeleteTarget(null);
    } catch (err: any) {
      showNotice("err", err?.message || "Không thể xóa tài khoản này.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      role="admin"
      activeKey="accounts"
      onNavigate={(p) => go(p as Page)}
    >
      <PageHeader
        title="Quản lý tài khoản"
        description="Toàn quyền quản trị người dùng: tạo tài khoản, chỉnh sửa thông tin, cấp lại mật khẩu và xóa tài khoản."
        action={
          <Button size="lg" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Tạo tài khoản
          </Button>
        }
      />

      {/* Summary KPI Strip */}
      <section className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Tổng tài khoản"
          value={stats.total}
          icon={Users}
          onClick={() => {
            setRoleFilter("ALL");
            setPage(1);
          }}
        />
        <StatCard
          label="Ứng viên"
          value={stats.candidate}
          icon={UserCheck}
          onClick={() => {
            setRoleFilter("CANDIDATE");
            setPage(1);
          }}
        />
        <StatCard
          label="Nhà tuyển dụng"
          value={stats.hr}
          icon={BriefcaseBusiness}
          onClick={() => {
            setRoleFilter("HR");
            setPage(1);
          }}
        />
        <StatCard
          label="Quản trị viên"
          value={stats.admin}
          icon={Shield}
          onClick={() => {
            setRoleFilter("ADMIN");
            setPage(1);
          }}
        />
      </section>

      <Card className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
        <div className="border-b border-zinc-100 p-4">
          <FilterToolbar
            left={
              <SearchInput
                placeholder="Tìm theo tên, email, SĐT hoặc chức danh..."
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  setPage(1);
                }}
                size="sm"
                surface="muted"
                className="max-w-sm"
              />
            }
            right={
              <>
                <Select
                  value={roleFilter}
                  onValueChange={(v) => {
                    setRoleFilter(v as "ALL" | UserRole);
                    setPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="Lọc theo vai trò"
                    className="h-9 w-40 rounded-full bg-white text-xs"
                  >
                    <SelectValue placeholder="Tất cả vai trò" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">Tất cả vai trò</SelectItem>
                    <SelectItem value="CANDIDATE">Ứng viên</SelectItem>
                    <SelectItem value="HR">Nhà tuyển dụng</SelectItem>
                    <SelectItem value="ADMIN">Quản trị viên</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={sortBy}
                  onValueChange={(v) => {
                    setSortBy(v as AdminUserSortOption);
                    setPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="Sắp xếp tài khoản"
                    className="h-9 w-40 rounded-full bg-white text-xs"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Mới nhất trước</SelectItem>
                    <SelectItem value="oldest">Cũ nhất trước</SelectItem>
                    <SelectItem value="name_asc">Tên A → Z</SelectItem>
                    <SelectItem value="name_desc">Tên Z → A</SelectItem>
                    <SelectItem value="role">Theo vai trò</SelectItem>
                  </SelectContent>
                </Select>
              </>
            }
          />
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            Đang tải danh sách tài khoản...
          </div>
        ) : paginated.length === 0 ? (
          <div className="p-10 text-center text-sm text-zinc-500">
            Không có tài khoản nào phù hợp với bộ lọc hiện tại.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-zinc-100 bg-zinc-50/70 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                    <th className="whitespace-nowrap px-5 py-3">Người dùng</th>
                    <th className="whitespace-nowrap px-5 py-3">
                      Email & Liên hệ
                    </th>
                    <th className="whitespace-nowrap px-5 py-3">Ngày tạo</th>
                    <th className="whitespace-nowrap px-5 py-3">Trạng thái</th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">
                      Vai trò
                    </th>
                    <th className="whitespace-nowrap px-5 py-3 text-right">
                      Thao tác
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {paginated.map((acc) => {
                    const createdLabel = acc.created_at
                      ? new Date(acc.created_at).toLocaleDateString("vi-VN")
                      : null;
                    const isSelf = acc.user_id_num === user?.user_id_num;
                    const isActive = acc.is_active ?? true;

                    return (
                      <tr key={acc.user_id_num} className="hover:bg-zinc-50/60">
                        <td className="whitespace-nowrap px-5 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-8 w-8 shrink-0">
                              <AvatarFallback className="bg-zinc-900 text-[11px] font-semibold text-white">
                                {getAvatarInitials(acc.name, "U")}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 font-medium text-zinc-950">
                                <span>{acc.name}</span>
                                {isSelf && (
                                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                    Bạn
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3">
                          <div className="text-[13px] text-zinc-700">
                            {acc.email}
                          </div>
                          {acc.phone && (
                            <div className="text-[11px] text-zinc-400 tabular-nums">
                              {acc.phone}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-xs text-zinc-500 tabular-nums">
                          {createdLabel || "—"}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3">
                          <Badge
                            variant="outline"
                            className={
                              isActive
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : "border-rose-200 bg-rose-50 text-rose-700"
                            }
                          >
                            {isActive ? "Hoạt động" : "Đã khóa"}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="inline-block w-40">
                            <Select
                              value={acc.role}
                              disabled={isSelf}
                              onValueChange={(val) =>
                                handleQuickRoleChange(acc, val as UserRole)
                              }
                            >
                              <SelectTrigger className="h-8 bg-white text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="CANDIDATE">
                                  Ứng viên
                                </SelectItem>
                                <SelectItem value="HR">
                                  Nhà tuyển dụng
                                </SelectItem>
                                <SelectItem value="ADMIN">
                                  Quản trị viên
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(acc)}
                              title="Chỉnh sửa thông tin tài khoản"
                              aria-label={`Chỉnh sửa ${acc.email}`}
                              className="h-8 w-8 p-0 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openResetPasswordModal(acc)}
                              title="Cấp lại mật khẩu"
                              aria-label={`Cấp lại mật khẩu cho ${acc.email}`}
                              className="h-8 w-8 p-0 text-zinc-500 hover:bg-amber-50 hover:text-amber-700"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isSelf}
                              onClick={() => handleToggleAccountStatus(acc)}
                              title={
                                isSelf
                                  ? "Không thể tự khóa tài khoản đang đăng nhập"
                                  : isActive
                                    ? `Tạm khóa ${acc.email}`
                                    : `Mở khóa ${acc.email}`
                              }
                              aria-label={
                                isActive
                                  ? `Tạm khóa ${acc.email}`
                                  : `Mở khóa ${acc.email}`
                              }
                              className={
                                isActive
                                  ? "h-8 w-8 p-0 text-zinc-500 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30"
                                  : "h-8 w-8 p-0 text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-30"
                              }
                            >
                              {isActive ? (
                                <Lock className="h-3.5 w-3.5" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5" />
                              )}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={isSelf}
                              onClick={() => setDeleteTarget(acc)}
                              title={
                                isSelf
                                  ? "Không thể tự xóa tài khoản đang đăng nhập"
                                  : `Xóa tài khoản ${acc.email}`
                              }
                              aria-label={`Xóa tài khoản ${acc.email}`}
                              className="h-8 w-8 p-0 text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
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
              itemLabel="tài khoản"
              onPageChange={(p) => {
                setPage(p);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="mt-0 rounded-none border-0 border-t border-zinc-100 bg-transparent px-5 py-3.5"
            />
          </>
        )}
      </Card>

      {/* Create Account Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Tạo tài khoản mới</DialogTitle>
            <DialogDescription className="sr-only">
              Nhập thông tin để tạo tài khoản mới trên hệ thống.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateAccount} className="mt-2 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="acc-create-name">Họ và tên</Label>
              <Input
                id="acc-create-name"
                required
                value={newUserForm.name}
                onChange={(e) =>
                  setNewUserForm({ ...newUserForm, name: e.target.value })
                }
                placeholder="Nguyễn Văn A"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-create-email">Email</Label>
              <Input
                id="acc-create-email"
                type="email"
                required
                value={newUserForm.email}
                onChange={(e) =>
                  setNewUserForm({ ...newUserForm, email: e.target.value })
                }
                placeholder="hr@company.vn"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="acc-create-pw">Mật khẩu tạm</Label>
                <button
                  type="button"
                  onClick={() =>
                    setNewUserForm({
                      ...newUserForm,
                      password: generateStrongPassword(10),
                    })
                  }
                  className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-emerald-600 hover:text-emerald-700 cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" /> Tạo ngẫu nhiên
                </button>
              </div>
              <Input
                id="acc-create-pw"
                type="text"
                minLength={6}
                required
                value={newUserForm.password}
                onChange={(e) =>
                  setNewUserForm({ ...newUserForm, password: e.target.value })
                }
                placeholder="Tối thiểu 6 ký tự"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Vai trò</Label>
              <Select
                value={newUserForm.role}
                onValueChange={(v) =>
                  setNewUserForm({ ...newUserForm, role: v as UserRole })
                }
              >
                <SelectTrigger className="bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CANDIDATE">Ứng viên</SelectItem>
                  <SelectItem value="HR">Nhà tuyển dụng</SelectItem>
                  <SelectItem value="ADMIN">Quản trị viên</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={creating}>
                {creating ? "Đang tạo..." : "Tạo tài khoản"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Account Info Modal */}
      <Dialog
        open={Boolean(editTarget)}
        onOpenChange={(open) => {
          if (!open && !savingEdit) setEditTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Chỉnh sửa thông tin tài khoản</DialogTitle>
            <DialogDescription className="sr-only">
              Cập nhật thông tin hồ sơ và vai trò của tài khoản.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="mt-2 space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="acc-edit-name">Họ và tên</Label>
              <Input
                id="acc-edit-name"
                required
                value={editForm.name}
                onChange={(e) =>
                  setEditForm({ ...editForm, name: e.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="acc-edit-email">Email</Label>
              <Input
                id="acc-edit-email"
                type="email"
                required
                value={editForm.email}
                onChange={(e) =>
                  setEditForm({ ...editForm, email: e.target.value })
                }
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="acc-edit-phone">Số điện thoại</Label>
                <Input
                  id="acc-edit-phone"
                  value={editForm.phone}
                  onChange={(e) =>
                    setEditForm({ ...editForm, phone: e.target.value })
                  }
                  placeholder="09xx xxx xxx"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-edit-loc">Khu vực</Label>
                <Input
                  id="acc-edit-loc"
                  value={editForm.location}
                  onChange={(e) =>
                    setEditForm({ ...editForm, location: e.target.value })
                  }
                  placeholder="TP. Hồ Chí Minh"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="acc-edit-title">Chức danh</Label>
                <Input
                  id="acc-edit-title"
                  value={editForm.current_role}
                  onChange={(e) =>
                    setEditForm({ ...editForm, current_role: e.target.value })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <Label>Vai trò</Label>
                <Select
                  value={editForm.role}
                  disabled={editTarget?.user_id_num === user?.user_id_num}
                  onValueChange={(v) =>
                    setEditForm({ ...editForm, role: v as UserRole })
                  }
                >
                  <SelectTrigger className="bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CANDIDATE">Ứng viên</SelectItem>
                    <SelectItem value="HR">Nhà tuyển dụng</SelectItem>
                    <SelectItem value="ADMIN">Quản trị viên</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={savingEdit}
                onClick={() => setEditTarget(null)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={savingEdit}>
                {savingEdit ? "Đang lưu..." : "Lưu thay đổi"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Reset Password Modal */}
      <Dialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => {
          if (!open && !resettingPw) setResetTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cấp lại mật khẩu</DialogTitle>
            <DialogDescription className="sr-only">
              Đặt mật khẩu tạm thời mới cho tài khoản người dùng.
            </DialogDescription>
          </DialogHeader>
          {resetTarget && (
            <form
              onSubmit={handleConfirmResetPassword}
              className="mt-2 space-y-4"
            >
              <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-2.5 text-sm">
                <div className="font-semibold text-zinc-950">
                  {resetTarget.name}
                </div>
                <div className="text-xs text-zinc-500">{resetTarget.email}</div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="acc-reset-pw">Mật khẩu mới</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPassword(generateStrongPassword(10));
                      setCopiedPw(false);
                    }}
                    className="inline-flex items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-emerald-600 hover:text-emerald-700 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" /> Tạo mật khẩu khác
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    id="acc-reset-pw"
                    type="text"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      setCopiedPw(false);
                    }}
                    className="font-mono text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCopyPassword}
                    className="h-9 shrink-0 px-3"
                  >
                    {copiedPw ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Đã
                        sao chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" /> Sao chép
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={resettingPw}
                  onClick={() => setResetTarget(null)}
                >
                  Hủy
                </Button>
                <Button type="submit" disabled={resettingPw}>
                  {resettingPw ? "Đang cập nhật..." : "Cấp lại mật khẩu"}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleting) setDeleteTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xác nhận xóa tài khoản</DialogTitle>
            <DialogDescription>
              Hành động này sẽ xóa vĩnh viễn tài khoản khỏi hệ thống và không
              thể khôi phục.
            </DialogDescription>
          </DialogHeader>
          {deleteTarget && (
            <div className="mt-2 rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm">
              <div className="font-semibold text-zinc-950">
                {deleteTarget.name}
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">
                {deleteTarget.email} · {getUserRoleLabel(deleteTarget.role)}
              </div>
            </div>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              {deleting ? "Đang xóa..." : "Xóa tài khoản"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Lock / Unlock Confirmation Dialog */}
      <Dialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open && !updatingStatus) setStatusTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {statusTarget?.nextActive
                ? "Mở khóa tài khoản"
                : "Tạm khóa tài khoản"}
            </DialogTitle>
            <DialogDescription>
              {statusTarget?.nextActive
                ? "Người dùng sẽ có thể đăng nhập và sử dụng hệ thống trở lại."
                : "Người dùng sẽ bị chặn đăng nhập ngay lập tức, nhưng dữ liệu và lịch sử vẫn được giữ nguyên."}
            </DialogDescription>
          </DialogHeader>
          {statusTarget && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm">
              <div className="font-semibold text-zinc-950">
                {statusTarget.user.name}
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">
                {statusTarget.user.email} ·{" "}
                {getUserRoleLabel(statusTarget.user.role)}
              </div>
            </div>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={updatingStatus}
              onClick={() => setStatusTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant={statusTarget?.nextActive ? "default" : "destructive"}
              disabled={updatingStatus || !statusTarget}
              onClick={() => {
                if (statusTarget) {
                  void executeStatusChange(
                    statusTarget.user,
                    statusTarget.nextActive,
                  );
                }
              }}
            >
              {updatingStatus
                ? "Đang cập nhật..."
                : statusTarget?.nextActive
                  ? "Xác nhận mở khóa"
                  : "Xác nhận khóa"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Admin Role Elevation Confirmation Dialog */}
      <Dialog
        open={Boolean(roleConfirmTarget)}
        onOpenChange={(open) => {
          if (!open && !updatingRole) setRoleConfirmTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Cấp quyền Quản trị viên</DialogTitle>
            <DialogDescription>
              Tài khoản Quản trị viên có toàn quyền quản lý người dùng, dữ liệu
              và cấu hình hệ thống. Bạn có chắc chắn muốn nâng quyền?
            </DialogDescription>
          </DialogHeader>
          {roleConfirmTarget && (
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/80 px-4 py-3 text-sm">
              <div className="font-semibold text-zinc-950">
                {roleConfirmTarget.user.name}
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">
                {roleConfirmTarget.user.email} · Hiện tại:{" "}
                {getUserRoleLabel(roleConfirmTarget.user.role)}
              </div>
            </div>
          )}
          <div className="mt-2 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={updatingRole}
              onClick={() => setRoleConfirmTarget(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              disabled={updatingRole || !roleConfirmTarget}
              onClick={() => {
                if (roleConfirmTarget) {
                  void executeRoleChange(
                    roleConfirmTarget.user,
                    roleConfirmTarget.nextRole,
                  );
                }
              }}
            >
              {updatingRole ? "Đang cập nhật..." : "Xác nhận nâng quyền"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
