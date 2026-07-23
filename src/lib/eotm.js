import { supabase } from './supabase.js';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function monthLabel(month, year) {
  return `${MONTH_NAMES[(month || 1) - 1] || month} ${year}`;
}

export function isNominationWindowOpen(date = new Date()) {
  return date.getDate() >= 26;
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

function mapWinner(row, employeeName, employeeNo) {
  if (!row) return null;
  return {
    id: row.id,
    employeeId: row.employee_id,
    employeeName: employeeName || 'Unknown',
    employeeNo: employeeNo || null,
    month: row.month,
    year: row.year,
    announcement: row.announcement,
    publishedAt: row.published_at,
  };
}

/**
 * EOTM page — winner + hall of fame + nomination state
 */
export async function fetchEotmPage(tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const me = userId ? await resolveMyEmployee(tenantId, userId) : null;

  const [winnerRes, hofRes, myNomRes, peersRes] = await Promise.all([
    supabase
      .from('eotm_winners')
      .select('id, employee_id, month, year, announcement, published_at')
      .eq('tenant_id', tenantId)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle(),
    supabase
      .from('eotm_winners')
      .select('id, employee_id, month, year, announcement, published_at')
      .eq('tenant_id', tenantId)
      .order('year', { ascending: false })
      .order('month', { ascending: false })
      .limit(24),
    me
      ? supabase
          .from('eotm_nominations')
          .select('id, nominee_id, reason, created_at')
          .eq('tenant_id', tenantId)
          .eq('nominator_id', me.id)
          .eq('month', month)
          .eq('year', year)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from('employees')
      .select('id, first_name, last_name, employee_no, employment_status')
      .eq('tenant_id', tenantId)
      .neq('employment_status', 'RESIGNED')
      .order('last_name', { ascending: true })
      .limit(200),
  ]);

  if (winnerRes.error) throw winnerRes.error;
  if (hofRes.error) throw hofRes.error;
  if (myNomRes.error) throw myNomRes.error;
  if (peersRes.error) throw peersRes.error;

  const empIds = [
    ...new Set(
      [winnerRes.data?.employee_id, ...(hofRes.data ?? []).map((w) => w.employee_id)].filter(
        Boolean,
      ),
    ),
  ];
  let nameMap = new Map();
  if (empIds.length) {
    const { data: emps, error } = await supabase
      .from('employees')
      .select('id, first_name, last_name, employee_no')
      .in('id', empIds);
    if (error) throw error;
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

  const winnerMeta = winnerRes.data
    ? nameMap.get(winnerRes.data.employee_id)
    : null;

  return {
    month,
    year,
    monthLabel: monthLabel(month, year),
    nominationOpen: isNominationWindowOpen(now),
    myEmployeeId: me?.id ?? null,
    myNomination: myNomRes.data
      ? {
          id: myNomRes.data.id,
          nomineeId: myNomRes.data.nominee_id,
          reason: myNomRes.data.reason,
          createdAt: myNomRes.data.created_at,
        }
      : null,
    winner: mapWinner(
      winnerRes.data,
      winnerMeta?.name,
      winnerMeta?.employeeNo,
    ),
    hallOfFame: (hofRes.data ?? []).map((row) => {
      const meta = nameMap.get(row.employee_id);
      return mapWinner(row, meta?.name, meta?.employeeNo);
    }),
    peers: (peersRes.data ?? [])
      .filter((e) => e.id !== me?.id)
      .map((e) => ({
        id: e.id,
        name: `${e.first_name} ${e.last_name}`.trim(),
        employeeNo: e.employee_no,
      })),
  };
}

export async function createEotmNomination({
  tenantId,
  userId,
  nomineeId,
  reason,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!nomineeId) throw new Error('Please choose a teammate.');
  if (!reason?.trim()) throw new Error('Reason is required.');

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');
  if (nomineeId === me.id) throw new Error('You cannot nominate yourself.');

  const now = new Date();
  if (!isNominationWindowOpen(now)) {
    throw new Error(
      'Nominations are only open during the last 5 days of the month (from the 26th).',
    );
  }

  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  const { data: nominee, error: nErr } = await supabase
    .from('employees')
    .select('id')
    .eq('id', nomineeId)
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (nErr) throw nErr;
  if (!nominee) throw new Error('Nominee not found.');

  const { data, error } = await supabase
    .from('eotm_nominations')
    .insert({
      tenant_id: tenantId,
      nominator_id: me.id,
      nominee_id: nomineeId,
      month,
      year,
      reason: reason.trim(),
    })
    .select('id')
    .single();

  if (error) {
    if (error.code === '23505') {
      throw new Error('You have already submitted a nomination this month.');
    }
    throw error;
  }
  return data;
}
