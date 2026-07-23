import { supabase } from './supabase.js';

export const BADGE_RARITIES = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY'];

export function rarityLabel(rarity) {
  return String(rarity || 'COMMON')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

async function resolveMyEmployeeId(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

/**
 * Badge catalog — PersolHR GET /badges (system + tenant custom).
 */
export async function fetchBadgeCatalog(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  // System badges (tenant_id null) + this tenant's custom badges.
  const { data, error } = await supabase
    .from('badges')
    .select(
      'id, tenant_id, name, description, icon, rarity, is_custom, is_active, created_at',
    )
    .eq('is_active', true)
    .or(`tenant_id.is.null,tenant_id.eq.${tenantId}`)
    .order('is_custom', { ascending: true })
    .order('name', { ascending: true });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    name: row.name,
    description: row.description,
    icon: row.icon,
    rarity: row.rarity || 'COMMON',
    isCustom: Boolean(row.is_custom),
    createdAt: row.created_at,
  }));
}

export async function fetchMyEarnedBadges(tenantId, employeeId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!employeeId) return [];

  const { data, error } = await supabase
    .from('employee_badges')
    .select('id, badge_id, awarded_at')
    .eq('tenant_id', tenantId)
    .eq('employee_id', employeeId)
    .order('awarded_at', { ascending: false });
  if (error) throw error;

  return (data ?? []).map((row) => ({
    id: row.id,
    badgeId: row.badge_id,
    awardedAt: row.awarded_at,
  }));
}

/**
 * Catalog + earned overlay for the Badges page.
 */
export async function fetchBadgesPage(tenantId, userId) {
  const myEmployeeId = userId
    ? await resolveMyEmployeeId(tenantId, userId)
    : null;

  const [catalog, earned] = await Promise.all([
    fetchBadgeCatalog(tenantId),
    fetchMyEarnedBadges(tenantId, myEmployeeId),
  ]);

  const earnedMap = new Map(earned.map((e) => [e.badgeId, e.awardedAt]));

  const badges = catalog.map((b) => ({
    ...b,
    earned: earnedMap.has(b.id),
    awardedAt: earnedMap.get(b.id) ?? null,
  }));

  // Sort: earned first, then rarity weight, then name.
  const rarityRank = { LEGENDARY: 0, EPIC: 1, RARE: 2, COMMON: 3 };
  badges.sort((a, b) => {
    if (a.earned !== b.earned) return a.earned ? -1 : 1;
    const ra = rarityRank[a.rarity] ?? 9;
    const rb = rarityRank[b.rarity] ?? 9;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });

  return {
    myEmployeeId,
    badges,
    earnedCount: earned.length,
    total: badges.length,
  };
}
