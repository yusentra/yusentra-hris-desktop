import { supabase } from './supabase.js';

const HR_ANNOUNCEMENT_ROLES = new Set(['OWNER', 'HR_ADMIN']);

export function canManageAnnouncements(tenantRole) {
  return HR_ANNOUNCEMENT_ROLES.has(tenantRole);
}

function mapAnnouncement(row, deptNameById = new Map(), authorById = new Map()) {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    isPublished: row.is_published,
    isPinned: row.is_pinned,
    publishedAt: row.published_at,
    expiresAt: row.expires_at,
    targetDepartmentId: row.target_department_id,
    targetDepartment:
      deptNameById.get(row.target_department_id) ?? null,
    author: authorById.get(row.created_by) ?? null,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchDepartmentNames(tenantId, departmentIds) {
  const ids = [...new Set(departmentIds.filter(Boolean))];
  if (!ids.length) return new Map();

  const { data, error } = await supabase
    .from('departments')
    .select('id, name')
    .eq('tenant_id', tenantId)
    .in('id', ids);

  if (error) throw error;
  return new Map((data ?? []).map((d) => [d.id, d.name]));
}

async function fetchAuthorNames(userIds) {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return new Map();

  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, full_name')
    .in('user_id', ids);

  if (error) {
    // Profiles RLS may block other users — fall back gracefully
    console.warn('[announcements] author lookup skipped', error.message);
    return new Map();
  }
  return new Map((data ?? []).map((p) => [p.user_id, p.full_name]));
}

async function getMyDepartmentId(tenantId, userId) {
  const { data, error } = await supabase
    .from('employees')
    .select('department_id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) throw error;
  return data?.department_id ?? null;
}

/**
 * List announcements for the tenant (PersolHR GET /announcements).
 * Applies published / expiry / department targeting in-app.
 */
export async function fetchAnnouncements({ tenantId, userId, limit = 20 }) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId || !userId) {
    throw new Error('Missing tenant or user for announcements.');
  }

  const nowIso = new Date().toISOString();
  const departmentId = await getMyDepartmentId(tenantId, userId);

  const { data, error } = await supabase
    .from('announcements')
    .select(
      'id, title, body, is_published, is_pinned, published_at, expires_at, target_department_id, created_by, created_at, updated_at',
    )
    .eq('tenant_id', tenantId)
    .eq('is_published', true)
    .lte('published_at', nowIso)
    .or(`expires_at.is.null,expires_at.gte.${nowIso}`)
    .order('is_pinned', { ascending: false })
    .order('published_at', { ascending: false })
    .limit(Math.max(limit * 2, 40));

  if (error) throw error;

  const rows = (data ?? []).filter(
    (row) =>
      !row.target_department_id || row.target_department_id === departmentId,
  );

  const sliced = rows.slice(0, limit);
  const deptMap = await fetchDepartmentNames(
    tenantId,
    sliced.map((r) => r.target_department_id),
  );
  const authorMap = await fetchAuthorNames(sliced.map((r) => r.created_by));

  const announcements = sliced.map((row) =>
    mapAnnouncement(row, deptMap, authorMap),
  );

  return {
    announcements,
    total: announcements.length,
    pinnedCount: announcements.filter((a) => a.isPinned).length,
    targetedCount: announcements.filter((a) => a.targetDepartmentId).length,
  };
}

export async function fetchDepartments(tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { data, error } = await supabase
    .from('departments')
    .select('id, name, status')
    .eq('tenant_id', tenantId)
    .order('name', { ascending: true });

  if (error) throw error;
  return (data ?? []).filter((d) => !d.status || d.status === 'ACTIVE');
}

export async function createAnnouncement({
  tenantId,
  userId,
  title,
  body,
  isPinned = false,
  expiresAt = null,
  targetDepartmentId = null,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!title?.trim()) throw new Error('Title is required.');
  if (!body?.trim()) throw new Error('Body is required.');

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('announcements')
    .insert({
      tenant_id: tenantId,
      title: title.trim(),
      body: body.trim(),
      is_published: true,
      is_pinned: Boolean(isPinned),
      published_at: now,
      expires_at: expiresAt || null,
      target_department_id: targetDepartmentId || null,
      created_by: userId,
    })
    .select('id')
    .single();

  if (error) throw error;
  return data;
}

export async function deleteAnnouncement(id, tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('announcements')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);

  if (error) throw error;
}
