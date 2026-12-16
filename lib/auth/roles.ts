/** Roles and who may do what. Client-safe (no server imports). */
export const ROLES = ['OWNER', 'MANAGER', 'STAFF'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = { OWNER: 'মালিক', MANAGER: 'ম্যানেজার', STAFF: 'স্টাফ' };
export const ROLE_HELP: Record<Role, string> = {
  OWNER: 'সব কিছু: ইউজার তৈরি, মাস বন্ধ, সব হিসাব',
  MANAGER: 'অর্ডার, পণ্য, স্টক, ক্রয়, উৎপাদন, খরচ ও রিপোর্ট (ইউজার ও মাস বন্ধ ছাড়া)',
  STAFF: 'শুধু অর্ডার দেখা ও অবস্থা বদলানো',
};

export const EVERYONE: readonly Role[] = ROLES;
export const MANAGEMENT: readonly Role[] = ['OWNER', 'MANAGER'];
export const OWNER_ONLY: readonly Role[] = ['OWNER'];

export const isRole = (value: unknown): value is Role => ROLES.includes(value as Role);
