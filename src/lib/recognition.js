import { supabase } from './supabase.js';

export const RECOGNITION_CATEGORIES = [
  { value: 'TEAMWORK', label: 'Teamwork' },
  { value: 'INNOVATION', label: 'Innovation' },
  { value: 'LEADERSHIP', label: 'Leadership' },
  { value: 'CUSTOMER_FOCUS', label: 'Customer Focus' },
  { value: 'INTEGRITY', label: 'Integrity' },
  { value: 'EXCELLENCE', label: 'Excellence' },
  { value: 'ADAPTABILITY', label: 'Adaptability' },
  { value: 'MENTORSHIP', label: 'Mentorship' },
];

const MANAGER_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'TEAM_LEADER',
]);

const POINTS_GIVER = 10;
const POINTS_RECEIVER = 25;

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

function mapRecognition(row, giverName, receiverName) {
  return {
    id: row.id,
    giverId: row.giver_id,
    giverName: giverName || 'Unknown',
    receiverId: row.receiver_id,
    receiverName: receiverName || 'Unknown',
    category: row.category,
    message: row.message,
    isManagerSpotlight: Boolean(row.is_manager_spotlight),
    pointsGiver: row.points_giver,
    pointsReceiver: row.points_receiver,
    createdAt: row.created_at,
  };
}

/**
 * Recognitions — PersolHR GET /recognitions
 */
export async function fetchRecognitions(
  tenantId,
  { giverId = null, receiverId = null, limit = 40 } = {},
) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('recognitions')
    .select(
      'id, tenant_id, giver_id, receiver_id, category, message, is_manager_spotlight, points_giver, points_receiver, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (giverId) q = q.eq('giver_id', giverId);
  if (receiverId) q = q.eq('receiver_id', receiverId);

  const { data, error } = await q;
  if (error) throw error;

  const empIds = [
    ...new Set(
      (data ?? []).flatMap((r) => [r.giver_id, r.receiver_id]).filter(Boolean),
    ),
  ];
  let nameMap = new Map();
  if (empIds.length) {
    const { data: emps, error: eErr } = await supabase
      .from('employees')
      .select('id, first_name, last_name')
      .in('id', empIds);
    if (eErr) throw eErr;
    nameMap = new Map(
      (emps ?? []).map((e) => [
        e.id,
        `${e.first_name} ${e.last_name}`.trim(),
      ]),
    );
  }

  return (data ?? []).map((row) =>
    mapRecognition(
      row,
      nameMap.get(row.giver_id),
      nameMap.get(row.receiver_id),
    ),
  );
}

export async function fetchRecognitionPeers(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const me = await resolveMyEmployee(tenantId, userId);

  const { data, error } = await supabase
    .from('employees')
    .select('id, first_name, last_name, employee_no, employment_status')
    .eq('tenant_id', tenantId)
    .neq('employment_status', 'RESIGNED')
    .order('last_name', { ascending: true })
    .limit(200);
  if (error) throw error;

  return {
    myEmployeeId: me?.id ?? null,
    peers: (data ?? [])
      .filter((e) => e.id !== me?.id)
      .map((e) => ({
        id: e.id,
        name: `${e.first_name} ${e.last_name}`.trim(),
        employeeNo: e.employee_no,
      })),
  };
}

async function bumpEmployeeTier(tenantId, employeeId, points) {
  const { data: existing, error: findErr } = await supabase
    .from('employee_tiers')
    .select('id, total_points')
    .eq('employee_id', employeeId)
    .maybeSingle();
  if (findErr) throw findErr;

  if (existing) {
    const { error } = await supabase
      .from('employee_tiers')
      .update({ total_points: Number(existing.total_points || 0) + points })
      .eq('id', existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('employee_tiers').insert({
    tenant_id: tenantId,
    employee_id: employeeId,
    total_points: points,
    tier: 'BRONZE',
  });
  if (error) throw error;
}

/**
 * Give recognition — PersolHR POST /recognitions
 * Also writes points ledger + bumps tiers (desktop stand-in for awardPoints).
 */
export async function createRecognition({
  tenantId,
  userId,
  tenantRole,
  receiverId,
  category,
  message,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!receiverId) throw new Error('Please choose a teammate.');
  if (!category) throw new Error('Category is required.');
  if (!message?.trim()) throw new Error('Message is required.');
  if (!RECOGNITION_CATEGORIES.some((c) => c.value === category)) {
    throw new Error('Invalid category.');
  }

  const giver = await resolveMyEmployee(tenantId, userId);
  if (!giver) throw new Error('Employee record not found.');
  if (receiverId === giver.id) {
    throw new Error('You cannot recognize yourself.');
  }

  const { data: receiver, error: rErr } = await supabase
    .from('employees')
    .select('id')
    .eq('id', receiverId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (rErr) throw rErr;
  if (!receiver) throw new Error('Receiver not found.');

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);

  const [{ count: givenToday, error: cErr }, { data: dup, error: dErr }] =
    await Promise.all([
      supabase
        .from('recognitions')
        .select('id', { count: 'exact', head: true })
        .eq('giver_id', giver.id)
        .gte('created_at', todayStart.toISOString()),
      supabase
        .from('recognitions')
        .select('id')
        .eq('giver_id', giver.id)
        .eq('receiver_id', receiverId)
        .gte('created_at', todayStart.toISOString())
        .maybeSingle(),
    ]);
  if (cErr) throw cErr;
  if (dErr) throw dErr;
  if ((givenToday ?? 0) >= 3) {
    throw new Error('You have reached the maximum of 3 recognitions per day.');
  }
  if (dup) {
    throw new Error('You have already recognized this person today.');
  }

  const { data: created, error } = await supabase
    .from('recognitions')
    .insert({
      tenant_id: tenantId,
      giver_id: giver.id,
      receiver_id: receiverId,
      category,
      message: message.trim(),
      is_manager_spotlight: MANAGER_ROLES.has(tenantRole),
      points_giver: POINTS_GIVER,
      points_receiver: POINTS_RECEIVER,
    })
    .select(
      'id, giver_id, receiver_id, category, message, is_manager_spotlight, points_giver, points_receiver, created_at',
    )
    .single();
  if (error) throw error;

  // Best-effort points (don't fail the recognition if ledger/tier write fails).
  try {
    const ledgerGiver = await supabase.from('points_ledger').insert({
      tenant_id: tenantId,
      employee_id: giver.id,
      points: POINTS_GIVER,
      source: 'RECOGNITION_GIVEN',
      reference_id: created.id,
    });
    if (ledgerGiver.error) throw ledgerGiver.error;

    const ledgerReceiver = await supabase.from('points_ledger').insert({
      tenant_id: tenantId,
      employee_id: receiverId,
      points: POINTS_RECEIVER,
      source: 'RECOGNITION_RECEIVED',
      reference_id: created.id,
    });
    if (ledgerReceiver.error) throw ledgerReceiver.error;

    await bumpEmployeeTier(tenantId, giver.id, POINTS_GIVER);
    await bumpEmployeeTier(tenantId, receiverId, POINTS_RECEIVER);
  } catch (ptsErr) {
    console.error('[recognition] points award failed', ptsErr);
  }

  return mapRecognition(
    created,
    `${giver.first_name} ${giver.last_name}`.trim(),
    null,
  );
}

export function categoryLabel(value) {
  return (
    RECOGNITION_CATEGORIES.find((c) => c.value === value)?.label ?? value
  );
}
