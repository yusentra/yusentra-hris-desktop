import { supabase } from './supabase.js';

/**
 * Tenant dashboard stats — same metrics as PersolHR
 * GET /api/v1/tenant/dashboard (Prisma employee.count).
 */

export function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getFormattedDate() {
  return new Date().toLocaleDateString('en-PH', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

async function countEmployees(tenantId, extraFilter) {
  let query = supabase
    .from('employees')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId);

  if (typeof extraFilter === 'function') {
    query = extraFilter(query);
  }

  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

/**
 * @param {string} tenantId
 * @returns {Promise<{ stats: Array<{ key: string, label: string, value: number }> }>}
 */
export async function fetchTenantDashboard(tenantId) {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }
  if (!tenantId) {
    throw new Error('Missing tenant id for dashboard.');
  }

  const [totalEmployees, activeEmployees, regularEmployees] = await Promise.all([
    countEmployees(tenantId),
    // PersolHR: employmentStatus: { not: 'RESIGNED' }
    countEmployees(tenantId, (q) => q.neq('employment_status', 'RESIGNED')),
    countEmployees(tenantId, (q) => q.eq('employment_status', 'REGULAR')),
  ]);

  return {
    stats: [
      {
        key: 'totalEmployees',
        label: 'Total Employees',
        value: totalEmployees,
      },
      {
        key: 'activeEmployees',
        label: 'Active Employees',
        value: activeEmployees,
      },
      {
        key: 'regularEmployees',
        label: 'Regular Employees',
        value: regularEmployees,
      },
    ],
  };
}
