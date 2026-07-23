import { supabase } from './supabase.js';

export const REWARD_CATEGORY_LABELS = {
  GIFT_CARD: 'Gift Card',
  EXPERIENCE: 'Experience',
  WORK_PERK: 'Work Perk',
  MERCHANDISE: 'Merchandise',
  CASH_EQUIVALENT: 'Cash Equivalent',
  CHARITY: 'Charity',
};

async function resolveMyEmployee(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

async function fetchPointsBalance(employeeId) {
  const { data, error } = await supabase
    .from('employee_tiers')
    .select('total_points')
    .eq('employee_id', employeeId)
    .maybeSingle();
  if (error) throw error;
  return Number(data?.total_points ?? 0);
}

/**
 * Active rewards catalog — PersolHR GET /rewards?activeOnly=1
 */
export async function fetchRewardsPage(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const me = userId ? await resolveMyEmployee(tenantId, userId) : null;
  const balance = me ? await fetchPointsBalance(me.id) : 0;

  const [{ data: rewards, error }, redemptionsRes] = await Promise.all([
    supabase
      .from('rewards')
      .select(
        'id, name, description, category, points_cost, quantity, remaining, is_active, created_at',
      )
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('points_cost', { ascending: true })
      .limit(50),
    me
      ? supabase
          .from('reward_redemptions')
          .select('id, reward_id, points_spent, status, created_at')
          .eq('tenant_id', tenantId)
          .eq('employee_id', me.id)
          .order('created_at', { ascending: false })
          .limit(20)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (error) throw error;
  if (redemptionsRes.error) throw redemptionsRes.error;

  const rewardNameById = new Map((rewards ?? []).map((r) => [r.id, r.name]));

  return {
    myEmployeeId: me?.id ?? null,
    balance,
    rewards: (rewards ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      category: row.category,
      pointsCost: row.points_cost,
      quantity: row.quantity,
      remaining: row.remaining,
      outOfStock: row.remaining != null && row.remaining <= 0,
    })),
    redemptions: (redemptionsRes.data ?? []).map((row) => ({
      id: row.id,
      rewardId: row.reward_id,
      rewardName: rewardNameById.get(row.reward_id) || 'Reward',
      pointsSpent: row.points_spent,
      status: row.status,
      createdAt: row.created_at,
    })),
  };
}

/**
 * Redeem reward — PersolHR POST /rewards/[id]/redeem
 */
export async function redeemReward(rewardId, tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { data: reward, error: rErr } = await supabase
    .from('rewards')
    .select('id, points_cost, remaining, is_active, name')
    .eq('id', rewardId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!reward || !reward.is_active) {
    throw new Error('Reward not found or inactive.');
  }
  if (reward.remaining != null && reward.remaining <= 0) {
    throw new Error('This reward is out of stock.');
  }

  const balance = await fetchPointsBalance(me.id);
  if (balance < reward.points_cost) {
    throw new Error('Insufficient points balance.');
  }

  const { data: redemption, error: createErr } = await supabase
    .from('reward_redemptions')
    .insert({
      tenant_id: tenantId,
      employee_id: me.id,
      reward_id: reward.id,
      points_spent: reward.points_cost,
      status: 'PENDING',
    })
    .select('id')
    .single();
  if (createErr) throw createErr;

  const ledger = await supabase.from('points_ledger').insert({
    tenant_id: tenantId,
    employee_id: me.id,
    points: -reward.points_cost,
    source: 'REDEMPTION',
    reference_id: redemption.id,
    note: `Reward redemption: ${reward.name}`,
  });
  if (ledger.error) {
    console.error('[rewards] ledger deduct failed', ledger.error);
  }

  const { data: tier } = await supabase
    .from('employee_tiers')
    .select('id, total_points')
    .eq('employee_id', me.id)
    .maybeSingle();
  if (tier) {
    await supabase
      .from('employee_tiers')
      .update({
        total_points: Math.max(0, Number(tier.total_points || 0) - reward.points_cost),
      })
      .eq('id', tier.id);
  }

  if (reward.remaining != null) {
    await supabase
      .from('rewards')
      .update({ remaining: Math.max(0, reward.remaining - 1) })
      .eq('id', reward.id)
      .eq('tenant_id', tenantId);
  }

  return redemption;
}
