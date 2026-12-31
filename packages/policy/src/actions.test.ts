import { describe, expect, it } from 'vitest';
import { ROLES } from '@opshub/shared';
import { permissionsFor, ROLE_GRANTS, scopesFor } from './actions';
import { sanitizeForLog } from './sensitive';

describe('action grants', () => {
  it('has an entry for every role', () => {
    expect(Object.keys(ROLE_GRANTS).sort()).toEqual([...ROLES].sort());
  });

  it('only Admin manages users, teams and reads the audit log', () => {
    for (const role of ROLES) {
      const allowed = role === 'ADMIN';
      expect(scopesFor([role], 'user.manage').length > 0).toBe(allowed);
      expect(scopesFor([role], 'team.manage').length > 0).toBe(allowed);
      expect(scopesFor([role], 'audit.read').length > 0).toBe(allowed);
    }
  });

  it('Admin does not have MIS permissions', () => {
    expect(scopesFor(['ADMIN'], 'worklog.write')).toEqual(['ALL']);
    expect(scopesFor(['ADMIN'], 'mis.read')).toEqual([]);
  });

  it('HR has no client access', () => {
    expect(scopesFor(['HR'], 'client.read')).toEqual([]);
  });

  it('unions scopes across roles', () => {
    expect(scopesFor(['TEAM_MEMBER', 'TEAM_LEADER'], 'client.read').sort()).toEqual([
      'ASSIGNED',
      'OPEN_TEAMS',
      'OWN_TEAM',
    ]);
    expect(permissionsFor(['HR'])).toEqual(['user.read', 'team.read', 'worklog.write', 'leave.read', 'leave.manage', 'leave.request', 'leave.approve', 'holiday.manage', 'capacity.read', 'dashboard.hr', 'recruit.read', 'recruit.manage', 'pods.read', 'pods.book']);
  });
});

describe('pods (PRD 9)', () => {
  it('everyone sees and books; own bookings only, Admin any; only Admin manages spaces', () => {
    for (const role of ['PM', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const) {
      expect(scopesFor([role], 'pods.read'), role).toEqual(['ALL']);
      expect(scopesFor([role], 'pods.book'), role).toEqual(['ASSIGNED']);
      expect(scopesFor([role], 'pods.manage'), role).toEqual([]);
    }
    expect(scopesFor(['ADMIN'], 'pods.book')).toEqual(['ALL']);
    expect(scopesFor(['ADMIN'], 'pods.manage')).toEqual(['ALL']);
  });
});

describe('dashboards (PRD 6.1, 6.2)', () => {
  it('each role has its own dashboard; only Admin sees the business overview', () => {
    expect(scopesFor(['ADMIN'], 'dashboard.admin')).toEqual(['ALL']);
    expect(scopesFor(['PM'], 'dashboard.pm')).toEqual(['OWN_CLIENTS']);
    expect(scopesFor(['TEAM_LEADER'], 'dashboard.tl')).toEqual(['OWN_TEAM']);
    expect(scopesFor(['ACCOUNTS'], 'dashboard.accounts')).toEqual(['BILLING']);
    expect(scopesFor(['HR'], 'dashboard.hr')).toEqual(['PEOPLE']);
    for (const role of ['PM', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const) expect(scopesFor([role], 'dashboard.admin')).toEqual([]);
    expect(permissionsFor(['TEAM_MEMBER']).filter((a) => a.startsWith('dashboard.'))).toEqual([]);
  });
});

describe('department boards (22 Dec 2026)', () => {
  it('go to delivery roles with their project reach, never to Accounts or HR', () => {
    expect(scopesFor(['ADMIN'], 'board.read')).toEqual(['ALL']);
    expect(scopesFor(['PM'], 'board.read')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_LEADER'], 'board.read')).toEqual(['OWN_TEAM']);
    expect(scopesFor(['TEAM_MEMBER'], 'board.read')).toEqual(['ASSIGNED', 'OPEN_TEAMS']);
    expect(scopesFor(['ACCOUNTS'], 'board.read')).toEqual([]);
    expect(scopesFor(['HR'], 'board.read')).toEqual([]);
    // Accounts still reads projects for billing.
    expect(scopesFor(['ACCOUNTS'], 'project.read')).toEqual(['BILLING']);
  });
});

describe('billing (PRD access matrix: billing requests)', () => {
  it('PMs raise on their own clients, Accounts processes, TL and Members only flag tasks', () => {
    expect(scopesFor(['PM'], 'billing.create')).toEqual(['OWN_CLIENTS']);
    expect(scopesFor(['ACCOUNTS'], 'billing.create')).toEqual([]);
    expect(scopesFor(['ACCOUNTS'], 'billing.update')).toEqual(['BILLING']);
    for (const role of ['TEAM_LEADER', 'TEAM_MEMBER'] as const) expect(scopesFor([role], 'billing.read', ['SEO'])).toEqual([]);
    expect(scopesFor(['HR'], 'billing.read')).toEqual([]);
  });

  it('Pre-Sales asks for invoices on their own requests; no other team does (PRD 4.4)', () => {
    for (const role of ['TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      expect(scopesFor([role], 'billing.create', ['PRE_SALES'])).toEqual(['SALES_TEAM']);
      expect(scopesFor([role], 'billing.read', ['PRE_SALES'])).toEqual(['SALES_TEAM']);
      expect(scopesFor([role], 'billing.update', ['PRE_SALES'])).toEqual([]);
      expect(scopesFor([role], 'billing.create', ['CONTENT', 'WEB_DEV'])).toEqual([]);
    }
  });
});

describe('sales incentives (PRD 4.10)', () => {
  it('Admin sets the %, Accounts pays out, Pre-Sales reads its own, nobody else reaches them', () => {
    for (const role of ROLES) {
      expect(scopesFor([role], 'incentive.manage'), role).toEqual(role === 'ADMIN' ? ['ALL'] : []);
      expect(scopesFor([role], 'incentive.pay').length > 0, role).toBe(['ADMIN', 'ACCOUNTS'].includes(role));
    }
    for (const role of ['TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      expect(scopesFor([role], 'incentive.read', ['PRE_SALES'])).toEqual(['SALES_TEAM']);
      expect(scopesFor([role], 'incentive.read', ['SEO'])).toEqual([]);
    }
    for (const role of ['PM', 'HR'] as const) expect(scopesFor([role], 'incentive.read')).toEqual([]);
  });
});

describe('accounts module (PRD 4.11)', () => {
  it('is for Accounts and Admin only', () => {
    for (const role of ROLES) expect(scopesFor([role], 'accounts.manage'), role).toEqual(role === 'ADMIN' ? ['ALL'] : role === 'ACCOUNTS' ? ['BILLING'] : []);
  });
});

describe('inbox (PRD access matrix: client email and WhatsApp threads)', () => {
  it('HR has no inbox; only Admin manages mailboxes', () => {
    expect(scopesFor(['HR'], 'inbox.read')).toEqual([]);
    for (const role of ROLES) expect(scopesFor([role], 'mailbox.manage').length > 0).toBe(role === 'ADMIN');
  });

  it('reads: PM all, TL linked projects, Member linked tasks, Accounts billing threads', () => {
    expect(scopesFor(['PM'], 'inbox.read')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_LEADER'], 'inbox.read')).toEqual(['OWN_TEAM']);
    expect(scopesFor(['TEAM_MEMBER'], 'inbox.read', ['SOCIAL_MEDIA'])).toEqual(['ASSIGNED']);
    // SEO, Advanced SEO and Web have no Team Leader: their own team's client emails too (31 Dec 2026).
    expect(scopesFor(['TEAM_MEMBER'], 'inbox.read', ['SEO'])).toEqual(['ASSIGNED', 'OPEN_TEAMS']);
    expect(scopesFor(['TEAM_MEMBER'], 'inbox.send', ['SEO'])).toEqual(['ASSIGNED']);
    expect(scopesFor(['ACCOUNTS'], 'inbox.read')).toEqual(['BILLING']);
  });

  it('PM or TL confirm triage; only PMs and Admin link unmatched senders', () => {
    for (const role of ROLES) {
      expect(scopesFor([role], 'inbox.triage').length > 0).toBe(['ADMIN', 'PM', 'TEAM_LEADER'].includes(role));
      expect(scopesFor([role], 'inbox.link').length > 0).toBe(['ADMIN', 'PM'].includes(role));
    }
  });
});

describe('leave, capacity and planner (PRD access matrix)', () => {
  it('only HR and Admin reach recruitment (PRD 8)', () => {
    for (const action of ['recruit.read', 'recruit.manage'] as const) {
      expect(scopesFor(['ADMIN'], action)).toEqual(['ALL']);
      expect(scopesFor(['HR'], action)).toEqual(['PEOPLE']);
      for (const role of ['PM', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS'] as const) expect(scopesFor([role], action), role).toEqual([]);
    }
  });

  it('only HR and Admin record leave and holidays', () => {
    for (const role of ROLES) {
      const allowed = role === 'ADMIN' || role === 'HR';
      expect(scopesFor([role], 'leave.manage').length > 0).toBe(allowed);
      expect(scopesFor([role], 'holiday.manage').length > 0).toBe(allowed);
    }
  });

  it('leave: Admin and PM all, TL own team, Member and Accounts own', () => {
    expect(scopesFor(['PM'], 'leave.read')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_LEADER'], 'leave.read')).toEqual(['OWN_TEAM']);
    expect(scopesFor(['TEAM_MEMBER'], 'leave.read')).toEqual(['ASSIGNED']);
    // Accounts sees only their own leave and requests (22 Dec 2026).
    expect(scopesFor(['ACCOUNTS'], 'leave.read')).toEqual(['ASSIGNED']);
  });

  it('leave requests: everyone asks for their own; TL approves own team, HR and Admin approve all', () => {
    for (const role of ['ADMIN', 'PM', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const) {
      expect(scopesFor([role], 'leave.request').length > 0).toBe(true);
    }
    expect(scopesFor(['TEAM_MEMBER'], 'leave.request')).toEqual(['ASSIGNED']);
    expect(scopesFor(['ADMIN'], 'leave.approve')).toEqual(['ALL']);
    expect(scopesFor(['HR'], 'leave.approve')).toEqual(['PEOPLE']);
    expect(scopesFor(['TEAM_LEADER'], 'leave.approve')).toEqual(['OWN_TEAM']);
    for (const role of ['PM', 'TEAM_MEMBER', 'ACCOUNTS'] as const) expect(scopesFor([role], 'leave.approve')).toEqual([]);
  });

  it('capacity for everyone but Accounts; the weekly plan for PM and TL only', () => {
    expect(scopesFor(['ACCOUNTS'], 'capacity.read')).toEqual([]);
    expect(scopesFor(['TEAM_MEMBER'], 'capacity.read')).toEqual(['ASSIGNED']);
    expect(scopesFor(['HR'], 'capacity.read')).toEqual(['PEOPLE']);
    for (const role of ['TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const) {
      expect(scopesFor([role], 'planner.read')).toEqual([]);
      expect(scopesFor([role], 'planner.manage')).toEqual([]);
    }
    expect(scopesFor(['TEAM_LEADER'], 'planner.manage')).toEqual(['OWN_TEAM']);
  });
});

describe('sanitizeForLog', () => {
  it('drops sensitive keys and masks strings', () => {
    expect(
      sanitizeForLog({
        userId: 'u1',
        email: 'priya@demo.example.com',
        nested: { password: 'x', note: 'call +91 98200 12345' },
      }),
    ).toEqual({ userId: 'u1', nested: { note: 'call [phone hidden]' } });
  });
});

describe('teams without a Team Leader (PRD access matrix, 31 Dec 2026)', () => {
  it('opens own-team clients to SEO, Advanced SEO and Web members only', () => {
    for (const d of ['SEO', 'ADVANCED_SEO', 'WEB_DEV'] as const) {
      expect(scopesFor(['TEAM_MEMBER'], 'client.read', [d]), d).toEqual(['ASSIGNED', 'OPEN_TEAMS']);
      expect(scopesFor(['TEAM_MEMBER'], 'project.move', [d]), d).toEqual(['OPEN_TEAMS']);
    }
    for (const d of ['PRE_SALES', 'SOCIAL_MEDIA', 'CONTENT'] as const) {
      expect(scopesFor(['TEAM_MEMBER'], 'client.read', [d]), d).toEqual(['ASSIGNED']);
      expect(scopesFor(['TEAM_MEMBER', 'TEAM_LEADER'], 'project.move', [d]), d).toEqual([]);
    }
    expect(scopesFor(['PM'], 'project.move')).toEqual(['OWN_CLIENTS']);
    for (const role of ['ACCOUNTS', 'HR'] as const) expect(scopesFor([role], 'project.move'), role).toEqual([]);
    expect(scopesFor(['TEAM_MEMBER'], 'project.manage', ['SEO'])).toEqual([]);
  });
});

describe('inbox.whatsapp (PRD 2.6, 31 Dec 2026)', () => {
  it('is off for SEO, Advanced SEO and Web people, and on for everyone else who writes to clients', () => {
    for (const role of ['TEAM_MEMBER', 'TEAM_LEADER'] as const) {
      for (const d of ['SEO', 'ADVANCED_SEO', 'WEB_DEV'] as const) expect(permissionsFor([role], [d]), `${role} ${d}`).not.toContain('inbox.whatsapp');
      for (const d of ['SOCIAL_MEDIA', 'PRE_SALES', 'GOOGLE_ADS'] as const) expect(permissionsFor([role], [d]), `${role} ${d}`).toContain('inbox.whatsapp');
      expect(permissionsFor([role], ['SEO', 'SOCIAL_MEDIA'])).toContain('inbox.whatsapp');
    }
    expect(permissionsFor(['PM', 'TEAM_MEMBER'], ['SEO'])).toContain('inbox.whatsapp');
    for (const role of ['ADMIN', 'PM', 'ACCOUNTS'] as const) expect(permissionsFor([role]), role).toContain('inbox.whatsapp');
    expect(permissionsFor(['HR'])).not.toContain('inbox.whatsapp');
  });
});

describe('rankings.read (PRD 6.4)', () => {
  it('goes to Admin and PMs for every client, and to SEO and Advanced SEO teams only', () => {
    expect(scopesFor(['ADMIN'], 'rankings.read')).toEqual(['ALL']);
    expect(scopesFor(['PM'], 'rankings.read')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.read', ['SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['TEAM_LEADER'], 'rankings.read', ['ADVANCED_SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.read', ['WEB_DEV'])).toEqual([]);
    expect(scopesFor(['TEAM_LEADER'], 'rankings.read', [])).toEqual([]);
    expect(scopesFor(['ACCOUNTS'], 'rankings.read', ['SEO'])).toEqual([]);
    expect(scopesFor(['HR'], 'rankings.read', ['SEO'])).toEqual([]);
    expect(permissionsFor(['TEAM_MEMBER'], ['CONTENT'])).not.toContain('rankings.read');
    expect(permissionsFor(['TEAM_MEMBER'], ['SEO'])).toContain('rankings.read');
  });

  it('rankings.report (writing and sending the client email) goes to the same people', () => {
    expect(scopesFor(['ADMIN'], 'rankings.report')).toEqual(['ALL']);
    expect(scopesFor(['PM'], 'rankings.report')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.report', ['SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.report', ['WEB_DEV'])).toEqual([]);
    expect(scopesFor(['ACCOUNTS'], 'rankings.report', ['SEO'])).toEqual([]);
    expect(scopesFor(['HR'], 'rankings.report', ['SEO'])).toEqual([]);
    expect(scopesFor(['TEAM_LEADER'], 'rankings.book', ['ADVANCED_SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.book', ['WEB_DEV'])).toEqual([]);
    expect(scopesFor(['ACCOUNTS'], 'rankings.book', ['SEO'])).toEqual([]);
    expect(scopesFor(['PM'], 'rankings.manage')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.manage', ['SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['HR'], 'rankings.manage', ['SEO'])).toEqual([]);
    expect(scopesFor(['PM'], 'rankings.run')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_LEADER'], 'rankings.run', ['ADVANCED_SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['TEAM_MEMBER'], 'rankings.run', ['WEB_DEV'])).toEqual([]);
    expect(scopesFor(['ACCOUNTS'], 'rankings.run')).toEqual([]);
    expect(scopesFor(['ADMIN'], 'rankings.status')).toEqual(['ALL']);
  });

  it('Content Tracker: SEO teams by role, anyone else only when Admin gives it to them', () => {
    expect(scopesFor(['ADMIN'], 'content.tracker')).toEqual(['ALL']);
    expect(scopesFor(['TEAM_MEMBER'], 'content.tracker', ['ADVANCED_SEO'])).toEqual(['SEO_TEAMS']);
    expect(scopesFor(['TEAM_MEMBER'], 'content.tracker', ['CONTENT'])).toEqual([]);
    expect(scopesFor(['TEAM_MEMBER'], 'content.tracker', ['CONTENT'], ['content.tracker'])).toEqual(['ALL']);
    expect(scopesFor(['PM'], 'content.tracker', [], ['content.tracker'])).toEqual(['ALL']);
    for (const role of ['PM', 'ACCOUNTS', 'HR'] as const) expect(scopesFor([role], 'content.tracker', ['SEO']), role).toEqual([]);
    // Only actions in EXTRA_ACCESS can be given to a person.
    expect(scopesFor(['TEAM_MEMBER'], 'billing.read', [], ['billing.read'])).toEqual([]);
    expect(permissionsFor(['HR'], [], ['content.tracker'])).toContain('content.tracker');
    for (const role of ['PM', 'TEAM_LEADER', 'TEAM_MEMBER', 'ACCOUNTS', 'HR'] as const) expect(scopesFor([role], 'rankings.status', ['SEO']), role).toEqual([]);
  });

  it('Social Media Tracker: Admin, PMs on own clients, the Social Media team, and people given it', () => {
    expect(scopesFor(['ADMIN'], 'social.tracker')).toEqual(['ALL']);
    expect(scopesFor(['PM'], 'social.tracker', [])).toEqual(['OWN_CLIENTS']);
    for (const role of ['TEAM_LEADER', 'TEAM_MEMBER'] as const) {
      expect(scopesFor([role], 'social.tracker', ['SOCIAL_MEDIA']), role).toEqual(['SOCIAL_TEAM']);
      expect(scopesFor([role], 'social.tracker', ['GRAPHIC_DESIGN']), role).toEqual([]);
    }
    // A designer in another team gets it from Admin > Users > Extra access.
    expect(scopesFor(['TEAM_MEMBER'], 'social.tracker', ['GRAPHIC_DESIGN'], ['social.tracker'])).toEqual(['ALL']);
    for (const role of ['ACCOUNTS', 'HR'] as const) expect(scopesFor([role], 'social.tracker', ['SOCIAL_MEDIA']), role).toEqual([]);
  });
});
