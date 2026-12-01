import type { UserRole } from '../auth/types'

export type RouteAccess = { path:string; roles:UserRole[]; label:string }

export const ACCESS_MATRIX: RouteAccess[] = [
  { path:'/admin/dashboard', roles:['ADMIN'], label:'Tổng quan quản trị' },
  { path:'/admin/interviews', roles:['ADMIN'], label:'Quản lý phỏng vấn' },
  { path:'/admin/candidates', roles:['ADMIN'], label:'Quản lý ứng viên' },
  { path:'/admin/jobs', roles:['ADMIN'], label:'Quản lý công việc' },
  { path:'/admin/jobs/:id/edit', roles:['ADMIN'], label:'Chỉnh sửa vị trí tuyển dụng' },
  { path:'/admin/reports', roles:['ADMIN'], label:'Báo cáo toàn hệ thống' },
  { path:'/admin/accounts', roles:['ADMIN'], label:'Quản lý tài khoản' },
  { path:'/admin/system', roles:['ADMIN'], label:'Giám sát hệ thống' },
  { path:'/admin/settings', roles:['ADMIN'], label:'Cài đặt hệ thống' },
  { path:'/hr/dashboard', roles:['HR'], label:'Tổng quan tuyển dụng' },
  { path:'/hr/interviews', roles:['HR'], label:'Quản lý phỏng vấn' },
  { path:'/hr/candidates', roles:['HR'], label:'Quản lý ứng viên' },
  { path:'/hr/jobs', roles:['HR'], label:'Quản lý công việc' },
  { path:'/hr/jobs/new', roles:['HR'], label:'Tạo vị trí tuyển dụng' },
  { path:'/hr/jobs/:id/edit', roles:['HR'], label:'Chỉnh sửa vị trí tuyển dụng' },
  { path:'/hr/reports', roles:['HR'], label:'Báo cáo tuyển dụng' },
  { path:'/hr/settings', roles:['HR'], label:'Cài đặt tài khoản HR' },
  { path:'/app', roles:['CANDIDATE'], label:'Trang cá nhân ứng viên' },
  { path:'/app/jobs', roles:['CANDIDATE'], label:'Xem công việc' },
  { path:'/app/interviews/new', roles:['CANDIDATE'], label:'Tạo phiên phỏng vấn' },
  { path:'/app/interviews/:id/*', roles:['CANDIDATE'], label:'Thực hiện phỏng vấn cá nhân' },
  { path:'/app/results', roles:['CANDIDATE'], label:'Kết quả cá nhân' },
  { path:'/app/results/:id', roles:['CANDIDATE'], label:'Chi tiết kết quả cá nhân' },
]
