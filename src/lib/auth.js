import { isSupabaseConfigured, supabase } from './supabase.js';
import { AuthDebugError, logAuth, serializeUnknown } from './auth-log.js';
import { resolveTenantSlug } from './tenant.js';

/** Tenant roles that use the HR Manager shell (mirrors persolhr HR-capable roles). */
const HR_SHELL_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'RECRUITER',
  'AUDITOR',
]);

/**
 * Map TenantMembership.role → desktop shell.
 * EMPLOYEE / TEAM_LEADER → employee ESS; HR-capable roles → HR shell.
 */
export function resolveAppRole(tenantRole) {
  if (!tenantRole) return 'employee';
  return HR_SHELL_ROLES.has(tenantRole) ? 'hr_manager' : 'employee';
}

function normalizeEmail(email) {
  return String(email ?? '')
    .trim()
    .toLowerCase();
}

function throwAuthError(message, details) {
  logAuth('error', { message, ...details }, 'error');
  throw new AuthDebugError(message, details);
}

/**
 * After Supabase Auth succeeds, resolve workspace access the same way
 * persolhr does: require an ACTIVE/INVITED tenant_memberships row.
 */
export async function resolveWorkspaceSession(user) {
  if (!supabase) {
    throwAuthError('Supabase is not configured.', { step: 'resolveWorkspaceSession' });
  }

  const tenantSlug = resolveTenantSlug();

  logAuth('resolveWorkspaceSession.start', {
    userId: user?.id ?? null,
    email: user?.email ?? null,
    tenantSlug,
  });

  if (!tenantSlug) {
    throwAuthError('Choose a workspace before signing in.', {
      step: 'tenant.missing',
      hint: 'Enter your company workspace ID on the previous screen (same as the PersolHR subdomain).',
    });
  }
  const { data: memberships, error: membershipError } = await supabase
    .from('tenant_memberships')
    .select('id, role, status, tenant_id, is_default')
    .eq('user_id', user.id)
    .in('status', ['ACTIVE', 'INVITED']);

  if (membershipError) {
    const isSchemaDenied =
      membershipError.code === '42501' ||
      /permission denied for schema/i.test(membershipError.message ?? '');
    const isRlsDenied =
      !isSchemaDenied &&
      (/permission/i.test(membershipError.message ?? '') ||
        membershipError.code === 'PGRST301');

    throwAuthError(
      isSchemaDenied
        ? 'Database role cannot access public schema. Run supabase/desktop-auth-grants.sql in the Supabase SQL Editor.'
        : isRlsDenied
          ? 'Unable to verify workspace access. Check Supabase RLS policies on tenant_memberships.'
          : `Unable to verify workspace access: ${membershipError.message}`,
      {
        step: 'tenant_memberships.select',
        userId: user.id,
        supabaseError: serializeUnknown(membershipError),
        hint: isSchemaDenied
          ? 'GRANT USAGE ON SCHEMA public + SELECT on tenant_memberships/tenants/profiles to authenticated.'
          : 'Authenticated users need SELECT on their own tenant_memberships rows (RLS).',
      },
    );
  }

  logAuth('resolveWorkspaceSession.memberships', {
    userId: user.id,
    count: memberships?.length ?? 0,
    memberships: memberships ?? [],
  });

  if (!memberships?.length) {
    await supabase.auth.signOut();
    throwAuthError('You do not have access to this workspace.', {
      step: 'tenant_memberships.empty',
      userId: user.id,
      email: user.email ?? null,
      tenantSlug,
      hint: 'No ACTIVE/INVITED row in tenant_memberships for this auth user.',
    });
  }

  const { data: tenants, error: tenantsError } = await supabase
    .from('tenants')
    .select('id, name, slug, status, setup_required')
    .eq('slug', tenantSlug)
    .maybeSingle();

  if (tenantsError) {
    throwAuthError(`Unable to load workspace: ${tenantsError.message}`, {
      step: 'tenants.select_by_slug',
      tenantSlug,
      supabaseError: serializeUnknown(tenantsError),
      hint: 'Authenticated users need SELECT on the tenants row for their workspace (RLS).',
    });
  }

  logAuth('resolveWorkspaceSession.tenantBySlug', {
    tenantSlug,
    tenant: tenants ?? null,
  });

  if (!tenants || tenants.status !== 'ACTIVE') {
    await supabase.auth.signOut();
    throwAuthError('Workspace not found or inactive.', {
      step: 'tenants.inactive_or_missing',
      tenantSlug,
      tenant: tenants ?? null,
    });
  }

  const matched = memberships.find((row) => row.tenant_id === tenants.id);
  if (!matched) {
    await supabase.auth.signOut();
    throwAuthError('You do not have access to this workspace.', {
      step: 'tenant_memberships.slug_mismatch',
      tenantSlug,
      tenantId: tenants.id,
      membershipTenantIds: memberships.map((row) => row.tenant_id),
    });
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('full_name, email')
    .eq('user_id', user.id)
    .maybeSingle();

  if (profileError) {
    logAuth('profiles.select_warning', {
      userId: user.id,
      supabaseError: serializeUnknown(profileError),
    }, 'warn');
  }

  const session = {
    userId: user.id,
    email: profile?.email ?? user.email ?? '',
    fullName: profile?.full_name ?? null,
    tenantRole: matched.role,
    role: resolveAppRole(matched.role),
    tenantId: tenants.id,
    tenantName: tenants.name,
    tenantSlug: tenants.slug,
    setupRequired: Boolean(tenants.setup_required),
  };

  logAuth('resolveWorkspaceSession.success', session);
  return session;
}

/**
 * PersolHR-equivalent login:
 * 1) supabase.auth.signInWithPassword
 * 2) verify tenant membership
 * 3) return app session for routing
 */
export async function signInWithPassword(email, password) {
  if (!isSupabaseConfigured || !supabase) {
    throwAuthError(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.',
      { step: 'signInWithPassword.config' },
    );
  }

  const normalizedEmail = normalizeEmail(email);

  logAuth('signInWithPassword.start', {
    email: normalizedEmail,
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL ?? null,
    tenantSlug: resolveTenantSlug(),
  });

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  });

  if (error || !data.user) {
    throwAuthError('Invalid email or password.', {
      step: 'supabase.auth.signInWithPassword',
      email: normalizedEmail,
      supabaseError: serializeUnknown(error),
      hasUser: Boolean(data?.user),
    });
  }

  logAuth('signInWithPassword.authSuccess', {
    userId: data.user.id,
    email: data.user.email ?? null,
  });

  try {
    return await resolveWorkspaceSession(data.user);
  } catch (err) {
    // Mirror persolhr: revoke auth session when membership check fails
    await supabase.auth.signOut();
    throw err;
  }
}

export async function signOut() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    logAuth('signOut.failed', { supabaseError: serializeUnknown(error) }, 'error');
  } else {
    logAuth('signOut.success', {});
  }
}

/**
 * Restore session on app launch (persisted by supabase-js in localStorage).
 */
export async function getRestoredSession() {
  if (!isSupabaseConfigured || !supabase) {
    return null;
  }

  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();

  if (error) {
    logAuth('getSession.failed', { supabaseError: serializeUnknown(error) }, 'error');
    return null;
  }

  if (!session?.user) {
    logAuth('getSession.empty', {});
    return null;
  }

  logAuth('getSession.restored', {
    userId: session.user.id,
    email: session.user.email ?? null,
  });

  return resolveWorkspaceSession(session.user);
}

export { isSupabaseConfigured, supabase };
