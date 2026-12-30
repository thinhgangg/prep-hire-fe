export type UserRole = 'ADMIN' | 'HR' | 'CANDIDATE'

export type AuthUser = {
  id: string
  user_id_num?: number
  username?: string
  name: string
  email: string
  role: UserRole
  token?: string
  avatar?: string | null
  phone?: string | null
  current_role?: string | null
  location?: string | null
}

export const HOME_BY_ROLE: Record<UserRole, string> = {
  ADMIN: '/admin/dashboard',
  HR: '/hr/dashboard',
  CANDIDATE: '/app',
}

export function getPostAuthDestination(role: UserRole): string {
  return HOME_BY_ROLE[role]
}

export function getStaffBasePath(role?: UserRole | null): '/hr' | '/admin' {
  return role === 'HR' ? '/hr' : '/admin'
}
