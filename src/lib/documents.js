import { supabase } from './supabase.js';

const HR_DOC_ROLES = new Set(['OWNER', 'HR_ADMIN']);

export function canManageDocuments(tenantRole) {
  return HR_DOC_ROLES.has(tenantRole);
}

export const DOCUMENT_CATEGORIES = [
  'ALL',
  'POLICY',
  'HANDBOOK',
  'BENEFITS',
  'FORMS',
  'GENERAL',
  'ANNOUNCEMENT',
];

function mapDoc(row, uploaderName = null) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category || 'GENERAL',
    mimeType: row.mime_type,
    fileSize: row.file_size,
    fileKey: row.file_key,
    isPublished: row.is_published,
    publishedAt: row.published_at,
    uploadedBy: row.uploaded_by,
    uploaderName,
    createdAt: row.created_at,
  };
}

function formatBytes(bytes) {
  if (bytes == null) return null;
  const n = Number(bytes);
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export { formatBytes };

/**
 * Company documents — PersolHR GET /company-documents
 * Employees: published only. HR (OWNER/HR_ADMIN): include drafts when includeDrafts.
 */
export async function fetchCompanyDocuments(
  tenantId,
  { includeDrafts = false, category = null } = {},
) {
  if (!supabase) throw new Error('Supabase is not configured.');

  let q = supabase
    .from('company_documents')
    .select(
      'id, title, description, category, mime_type, file_size, file_key, is_published, published_at, uploaded_by, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (!includeDrafts) {
    q = q.eq('is_published', true);
  }
  if (category && category !== 'ALL') {
    q = q.eq('category', category);
  }

  const { data, error } = await q;
  if (error) throw error;

  const uploaderIds = [...new Set((data ?? []).map((d) => d.uploaded_by).filter(Boolean))];
  let nameMap = new Map();
  if (uploaderIds.length) {
    const { data: profiles, error: pErr } = await supabase
      .from('profiles')
      .select('user_id, full_name')
      .in('user_id', uploaderIds);
    if (!pErr) {
      nameMap = new Map((profiles ?? []).map((p) => [p.user_id, p.full_name]));
    }
  }

  return (data ?? []).map((row) =>
    mapDoc(row, nameMap.get(row.uploaded_by) ?? null),
  );
}

export async function setDocumentPublished(id, tenantId, isPublished) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('company_documents')
    .update({
      is_published: isPublished,
      published_at: isPublished ? new Date().toISOString() : null,
    })
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

export async function deleteCompanyDocument(id, tenantId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const { error } = await supabase
    .from('company_documents')
    .delete()
    .eq('id', id)
    .eq('tenant_id', tenantId);
  if (error) throw error;
}

/**
 * Create document metadata (PersolHR-style file key path).
 * Binary upload still lives in S3 via PersolHR; desktop stores the key + meta.
 */
export async function createCompanyDocument({
  tenantId,
  userId,
  title,
  description,
  category,
  fileKey,
  isPublished = true,
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!title?.trim()) throw new Error('Title is required.');
  if (!fileKey?.trim()) throw new Error('File key / path is required.');

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('company_documents')
    .insert({
      tenant_id: tenantId,
      title: title.trim(),
      description: description?.trim() || null,
      category: category || 'GENERAL',
      file_key: fileKey.trim(),
      is_published: Boolean(isPublished),
      published_at: isPublished ? now : null,
      uploaded_by: userId,
    })
    .select('id')
    .single();

  if (error) throw error;
  return data;
}
