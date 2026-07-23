import { supabase } from './supabase.js';

export const DEFAULT_TIER_THRESHOLDS = {
  BRONZE: 0,
  SILVER: 500,
  GOLD: 2000,
  PLATINUM: 5000,
  DIAMOND: 10000,
};

const TIER_ORDER = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND'];

export const POINTS_SOURCE_LABELS = {
  RECOGNITION_GIVEN: 'Recognition Given',
  RECOGNITION_RECEIVED: 'Recognition Received',
  BADGE_EARNED: 'Badge Earned',
  QUIZ_COMPLETED: 'Quiz Completed',
  SURVEY_COMPLETED: 'Survey Completed',
  EOTM_WINNER: 'EotM Winner',
  REDEMPTION: 'Redeemed',
  MANUAL_ADJUSTMENT: 'Manual Adjustment',
  REFERRAL_BONUS: 'Referral Bonus',
  GOAL_COMPLETED: 'Goal Completed',
  ONBOARDING_QUIZ: 'Onboarding Quiz',
  COURSE_COMPLETED: 'Course Completed',
};

export function sourceLabel(source) {
  return (
    POINTS_SOURCE_LABELS[source] ??
    String(source || '')
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function resolveTier(totalPoints, thresholds = DEFAULT_TIER_THRESHOLDS) {
  let resolved = 'BRONZE';
  for (const tier of TIER_ORDER) {
    if (totalPoints >= (thresholds[tier] ?? 0)) resolved = tier;
  }
  return resolved;
}

async function resolveMyEmployee(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function fetchTierThresholds(tenantId) {
  const thresholds = { ...DEFAULT_TIER_THRESHOLDS };
  const { data, error } = await supabase
    .from('tier_configs')
    .select('tier, min_points')
    .eq('tenant_id', tenantId);
  if (error) {
    // Config table may be empty / ungated — fall back to defaults.
    console.error('[points] tier_configs', error);
    return thresholds;
  }
  for (const row of data ?? []) {
    thresholds[row.tier] = Number(row.min_points);
  }
  return thresholds;
}

/**
 * My points summary — PersolHR GET /points
 */
export async function fetchMyPoints(tenantId, userId, { ledgerLimit = 40 } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId || !userId) throw new Error('Missing tenant or user.');

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) {
    return {
      myEmployeeId: null,
      totalPoints: 0,
      tier: 'BRONZE',
      rank: null,
      ledger: [],
      thresholds: DEFAULT_TIER_THRESHOLDS,
    };
  }

  const [thresholds, tierRes, ledgerRes] = await Promise.all([
    fetchTierThresholds(tenantId),
    supabase
      .from('employee_tiers')
      .select('total_points, tier')
      .eq('employee_id', me.id)
      .maybeSingle(),
    supabase
      .from('points_ledger')
      .select('id, employee_id, points, source, reference_id, note, created_at')
      .eq('employee_id', me.id)
      .order('created_at', { ascending: false })
      .limit(ledgerLimit),
  ]);

  if (tierRes.error) throw tierRes.error;
  if (ledgerRes.error) throw ledgerRes.error;

  const totalPoints = Number(tierRes.data?.total_points ?? 0);
  const tier =
    tierRes.data?.tier || resolveTier(totalPoints, thresholds);

  return {
    myEmployeeId: me.id,
    myName: `${me.first_name} ${me.last_name}`.trim(),
    totalPoints,
    tier,
    ledger: (ledgerRes.data ?? []).map((row) => ({
      id: row.id,
      points: Number(row.points),
      source: row.source,
      note: row.note,
      createdAt: row.created_at,
    })),
    thresholds,
  };
}

/**
 * Leaderboard from employee_tiers (desktop stand-in for engagement ranking).
 */
export async function fetchPointsLeaderboard(tenantId, myEmployeeId, { limit = 25 } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data, error } = await supabase
    .from('employee_tiers')
    .select('employee_id, tier, total_points')
    .eq('tenant_id', tenantId)
    .order('total_points', { ascending: false })
    .limit(limit);
  if (error) throw error;

  const rows = data ?? [];
  const empIds = rows.map((r) => r.employee_id);
  let nameMap = new Map();
  if (empIds.length) {
    const { data: emps, error: eErr } = await supabase
      .from('employees')
      .select('id, first_name, last_name, employee_no')
      .in('id', empIds);
    if (eErr) throw eErr;
    nameMap = new Map(
      (emps ?? []).map((e) => [
        e.id,
        {
          name: `${e.first_name} ${e.last_name}`.trim(),
          employeeNo: e.employee_no,
        },
      ]),
    );
  }

  const leaderboard = rows.map((row, index) => {
    const meta = nameMap.get(row.employee_id);
    return {
      rank: index + 1,
      employeeId: row.employee_id,
      name: meta?.name || 'Unknown',
      employeeNo: meta?.employeeNo || null,
      tier: row.tier,
      totalPoints: Number(row.total_points || 0),
      isMe: Boolean(myEmployeeId && row.employee_id === myEmployeeId),
    };
  });

  let myRank = leaderboard.find((r) => r.isMe)?.rank ?? null;

  // If I'm outside the top N, compute rank from a head count.
  if (myEmployeeId && myRank == null) {
    const meTier = await supabase
      .from('employee_tiers')
      .select('total_points')
      .eq('employee_id', myEmployeeId)
      .maybeSingle();
    if (!meTier.error && meTier.data) {
      const pts = Number(meTier.data.total_points || 0);
      const { count, error: cErr } = await supabase
        .from('employee_tiers')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId)
        .gt('total_points', pts);
      if (!cErr) myRank = (count ?? 0) + 1;
    }
  }

  return { leaderboard, myRank };
}

export async function fetchPointsPage(tenantId, userId) {
  const summary = await fetchMyPoints(tenantId, userId);
  const { leaderboard, myRank } = await fetchPointsLeaderboard(
    tenantId,
    summary.myEmployeeId,
  );
  return {
    ...summary,
    rank: myRank,
    leaderboard,
  };
}
