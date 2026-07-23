import { supabase } from './supabase.js';

export const FEED_REACTION_TYPES = [
  'APPLAUSE',
  'CELEBRATE',
  'LOVE',
  'FIRE',
  'PERFECT',
];

export const FEED_REACTION_EMOJI = {
  APPLAUSE: '👏',
  CELEBRATE: '🎉',
  LOVE: '❤️',
  FIRE: '🔥',
  PERFECT: '✨',
};

export const FEED_POST_TYPE_LABELS = {
  RECOGNITION: 'Recognition',
  EOTM: 'Employee of the Month',
  BADGE: 'Badge',
  EVENT: 'Event',
  WORK_ANNIVERSARY: 'Work Anniversary',
  BIRTHDAY: 'Birthday',
  GOAL_COMPLETION: 'Goal Completion',
  QUIZ_CHAMPION: 'Quiz Champion',
  ANNOUNCEMENT: 'Announcement',
  NEW_HIRE_WELCOME: 'New Hire Welcome',
  MILESTONE: 'Milestone',
};

const MANAGER_ROLES = new Set([
  'OWNER',
  'HR_ADMIN',
  'PAYROLL_ADMIN',
  'MANAGER',
  'TEAM_LEADER',
]);

export function canPostAnnouncement(tenantRole) {
  return MANAGER_ROLES.has(tenantRole);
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

function mapPost(row, authorName, reactionCounts, myReactions, commentCount) {
  return {
    id: row.id,
    type: row.type,
    content: row.content,
    authorId: row.author_id,
    authorName: authorName || (row.is_system ? 'System' : 'Unknown'),
    isPinned: Boolean(row.is_pinned),
    isSystem: Boolean(row.is_system),
    status: row.status,
    reactionCounts,
    myReactions,
    commentCount,
    createdAt: row.created_at,
  };
}

/**
 * Company feed — PersolHR GET /feed
 * ACTIVE (+ due SCHEDULED), pinned first.
 */
export async function fetchFeedPosts(tenantId, userId, { limit = 30 } = {}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!tenantId) throw new Error('Missing tenant.');

  const me = userId ? await resolveMyEmployee(tenantId, userId) : null;
  const now = Date.now();

  const { data, error } = await supabase
    .from('feed_posts')
    .select(
      'id, tenant_id, author_id, type, content, is_pinned, is_system, status, scheduled_at, created_at',
    )
    .eq('tenant_id', tenantId)
    .in('status', ['ACTIVE', 'SCHEDULED'])
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(Math.max(limit * 2, 40));

  if (error) throw error;
  const posts = (data ?? []).filter((row) => {
    if (row.status === 'ACTIVE') return true;
    if (row.status === 'SCHEDULED' && row.scheduled_at) {
      return new Date(row.scheduled_at).getTime() <= now;
    }
    return false;
  }).slice(0, limit);
  if (!posts.length) {
    return { posts: [], myEmployeeId: me?.id ?? null };
  }

  const postIds = posts.map((p) => p.id);
  const authorIds = [...new Set(posts.map((p) => p.author_id).filter(Boolean))];

  const [authorsRes, reactionsRes, commentsRes] = await Promise.all([
    authorIds.length
      ? supabase
          .from('employees')
          .select('id, first_name, last_name')
          .in('id', authorIds)
      : Promise.resolve({ data: [], error: null }),
    supabase.from('feed_reactions').select('post_id, employee_id, type').in('post_id', postIds),
    supabase.from('feed_comments').select('post_id').in('post_id', postIds),
  ]);

  if (authorsRes.error) throw authorsRes.error;
  if (reactionsRes.error) throw reactionsRes.error;
  if (commentsRes.error) throw commentsRes.error;

  const authorMap = new Map(
    (authorsRes.data ?? []).map((e) => [
      e.id,
      `${e.first_name} ${e.last_name}`.trim(),
    ]),
  );

  const reactionByPost = new Map();
  const myByPost = new Map();
  for (const r of reactionsRes.data ?? []) {
    if (!reactionByPost.has(r.post_id)) reactionByPost.set(r.post_id, {});
    const counts = reactionByPost.get(r.post_id);
    counts[r.type] = (counts[r.type] || 0) + 1;
    if (me && r.employee_id === me.id) {
      if (!myByPost.has(r.post_id)) myByPost.set(r.post_id, new Set());
      myByPost.get(r.post_id).add(r.type);
    }
  }

  const commentCountByPost = new Map();
  for (const c of commentsRes.data ?? []) {
    commentCountByPost.set(c.post_id, (commentCountByPost.get(c.post_id) || 0) + 1);
  }

  return {
    myEmployeeId: me?.id ?? null,
    posts: posts.map((row) => {
      const counts = reactionByPost.get(row.id) || {};
      const reactionCounts = Object.entries(counts).map(([type, count]) => ({
        type,
        count,
      }));
      const mySet = myByPost.get(row.id);
      return mapPost(
        row,
        authorMap.get(row.author_id),
        reactionCounts,
        mySet ? [...mySet] : [],
        commentCountByPost.get(row.id) || 0,
      );
    }),
  };
}

export async function createFeedPost({
  tenantId,
  userId,
  tenantRole,
  content,
  type = 'EVENT',
}) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!content?.trim()) throw new Error('Content is required.');
  if (content.trim().length > 2000) {
    throw new Error('Content must be 2000 characters or fewer.');
  }
  if (type === 'ANNOUNCEMENT' && !canPostAnnouncement(tenantRole)) {
    throw new Error('Only managers and HR can post announcements.');
  }

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { data, error } = await supabase
    .from('feed_posts')
    .insert({
      tenant_id: tenantId,
      author_id: me.id,
      type,
      content: content.trim(),
      status: 'ACTIVE',
      is_pinned: false,
      is_system: false,
    })
    .select('id')
    .single();

  if (error) throw error;
  return data;
}

/** Toggle reaction — PersolHR POST /feed/[id]/react */
export async function toggleFeedReaction(postId, tenantId, userId, type) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!FEED_REACTION_TYPES.includes(type)) {
    throw new Error('Invalid reaction type.');
  }

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { data: existing, error: findErr } = await supabase
    .from('feed_reactions')
    .select('id')
    .eq('post_id', postId)
    .eq('employee_id', me.id)
    .eq('type', type)
    .maybeSingle();
  if (findErr) throw findErr;

  if (existing) {
    const { error } = await supabase
      .from('feed_reactions')
      .delete()
      .eq('id', existing.id);
    if (error) throw error;
    return { added: false };
  }

  const { error } = await supabase.from('feed_reactions').insert({
    post_id: postId,
    employee_id: me.id,
    type,
  });
  if (error) throw error;
  return { added: true };
}

export async function fetchFeedComments(postId) {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data, error } = await supabase
    .from('feed_comments')
    .select('id, post_id, author_id, content, created_at')
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(50);
  if (error) throw error;

  const authorIds = [...new Set((data ?? []).map((c) => c.author_id))];
  let nameMap = new Map();
  if (authorIds.length) {
    const { data: authors, error: aErr } = await supabase
      .from('employees')
      .select('id, first_name, last_name')
      .in('id', authorIds);
    if (aErr) throw aErr;
    nameMap = new Map(
      (authors ?? []).map((e) => [
        e.id,
        `${e.first_name} ${e.last_name}`.trim(),
      ]),
    );
  }

  return (data ?? []).map((c) => ({
    id: c.id,
    postId: c.post_id,
    authorId: c.author_id,
    authorName: nameMap.get(c.author_id) || 'Unknown',
    content: c.content,
    createdAt: c.created_at,
  }));
}

export async function addFeedComment(postId, tenantId, userId, content) {
  if (!supabase) throw new Error('Supabase is not configured.');
  if (!content?.trim()) throw new Error('Comment is required.');

  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { data, error } = await supabase
    .from('feed_comments')
    .insert({
      post_id: postId,
      author_id: me.id,
      content: content.trim(),
    })
    .select('id')
    .single();
  if (error) throw error;
  return data;
}

export async function deleteFeedComment(commentId, tenantId, userId) {
  if (!supabase) throw new Error('Supabase is not configured.');
  const me = await resolveMyEmployee(tenantId, userId);
  if (!me) throw new Error('Employee record not found.');

  const { error } = await supabase
    .from('feed_comments')
    .delete()
    .eq('id', commentId)
    .eq('author_id', me.id);
  if (error) throw error;
}
