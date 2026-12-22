// Response shapes as the browser receives them, after the Policy Serializer.
// Restricted fields are optional because the serializer omits them for viewers with `none`.
import type { Department, Role } from './enums';

export interface ApiError {
  error: { code: string; message: string; requestId: string };
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface UserView {
  id: string;
  email: string;
  name: string;
  roles: Role[];
  teamId: string | null;
  /** Teams the person also works in, besides the main team. Hours count under the main team. */
  extraTeamIds: string[];
  weeklyCapacityH: string;
  skills: string[];
  timezone: string;
  location: string;
  active: boolean;
  createdAt: string;
  /** Access given by Admin on top of the roles, e.g. 'content.tracker'. */
  extraAccess: string[];
  /** AUTH_MODE=password: none (cannot sign in yet), starting (Admin's starting password) or set. */
  passwordState: 'none' | 'starting' | 'set';
}

export interface MeView extends UserView {
  teamName: string | null;
  permissions: string[];
  /** AUTH_MODE=password: signed in with an Admin's starting password, so only a password change is allowed. */
  mustChangePassword: boolean;
}

/** An Admin's starting password for one person, shown once (AUTH_MODE=password). */
export interface StartingPasswordView {
  userId: string;
  password: string;
}

export interface TeamView {
  id: string;
  name: string;
  department: Department;
  leaderId: string | null;
  memberCount: number;
}

export interface AuditLogView {
  id: string;
  actorId: string;
  actorName: string | null;
  action: string;
  entity: string;
  entityId: string;
  meta: Record<string, unknown>;
  at: string;
}

export interface DevUserView {
  id: string;
  name: string;
  email: string;
  roles: Role[];
}

export interface PolicyPreviewView {
  viewerClasses: string[];
  client: {
    companyName?: string;
    website?: string;
    contractValue?: string;
    taxId?: string;
  };
  contacts: Array<{
    id: string;
    role: string;
    label: string;
    name?: string;
    email?: string;
    phone?: string;
  }>;
  message: { id: string; from?: string; body?: string };
  billingRequest: { id: string; reason: string; amount?: string; currency: string };
  leave: { id: string; userName: string; startDate: string; endDate: string; reason?: string };
}
