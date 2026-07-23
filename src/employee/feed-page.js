import { icons } from './icons.js';
import {
  FEED_POST_TYPE_LABELS,
  FEED_REACTION_EMOJI,
  FEED_REACTION_TYPES,
  addFeedComment,
  canPostAnnouncement,
  createFeedPost,
  deleteFeedComment,
  fetchFeedComments,
  fetchFeedPosts,
  toggleFeedReaction,
} from '../lib/feed.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const mins = Math.max(0, Math.floor((Date.now() - then) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function initials(name) {
  return String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function badge(label, variant = 'default') {
  return `<span class="badge badge--${variant}">${escapeHtml(label)}</span>`;
}

function countFor(post, type) {
  return post.reactionCounts?.find((r) => r.type === type)?.count ?? 0;
}

function renderPostCard(post) {
  const typeLabel = FEED_POST_TYPE_LABELS[post.type] ?? post.type;
  const my = new Set(post.myReactions || []);
  return `
    <article class="feed-card${post.isPinned ? ' feed-card--pinned' : ''}" data-feed-post="${escapeHtml(post.id)}">
      <div class="feed-card__head">
        <div class="avatar">${escapeHtml(initials(post.authorName))}</div>
        <div class="feed-card__meta">
          <strong>${escapeHtml(post.authorName)}</strong>
          <p>
            ${escapeHtml(formatRelativeTime(post.createdAt))}
            · ${escapeHtml(typeLabel)}
            ${post.isPinned ? ` · ${badge('Pinned', 'primary')}` : ''}
          </p>
        </div>
      </div>
      <p class="feed-card__body">${escapeHtml(post.content)}</p>
      <div class="feed-card__reactions">
        ${FEED_REACTION_TYPES.map((type) => {
          const count = countFor(post, type);
          const active = my.has(type) ? ' is-active' : '';
          return `
            <button type="button" class="feed-react${active}" data-feed-react="${escapeHtml(type)}" data-post-id="${escapeHtml(post.id)}" title="${escapeHtml(type)}">
              <span>${FEED_REACTION_EMOJI[type]}</span>
              ${count > 0 ? `<span>${count}</span>` : ''}
            </button>
          `;
        }).join('')}
        <button type="button" class="feed-react feed-react--comments" data-feed-comments="${escapeHtml(post.id)}">
          Comments${post.commentCount > 0 ? ` (${post.commentCount})` : ''}
        </button>
      </div>
      <div class="feed-comments" data-comments-panel="${escapeHtml(post.id)}" hidden></div>
    </article>
  `;
}

function renderComposer(canAnnounce) {
  return `
    <form class="feed-composer card" id="feed-composer">
      <label class="field">
        <span class="field__label">Share an update</span>
        <textarea name="content" rows="3" maxlength="2000" placeholder="What's happening with the team?" required></textarea>
      </label>
      <div class="feed-composer__row">
        <label class="field field--inline">
          <span class="field__label">Type</span>
          <select name="type">
            <option value="EVENT">Event / Update</option>
            <option value="MILESTONE">Milestone</option>
            ${canAnnounce ? '<option value="ANNOUNCEMENT">Announcement</option>' : ''}
          </select>
        </label>
        <button type="submit" class="ui-btn ui-btn--primary" id="feed-composer-submit">
          ${icons.plus}
          Post
        </button>
      </div>
      <p class="form-error" id="feed-composer-error" hidden></p>
    </form>
  `;
}

export function renderFeedPage({
  isLoading = false,
  error = null,
  posts = [],
  canCompose = false,
  canAnnounce = false,
} = {}) {
  let body = '';
  if (error) {
    body += `<div class="page-alert page-alert--error" role="alert"><p>${escapeHtml(error)}</p></div>`;
  }
  if (canCompose) {
    body += renderComposer(canAnnounce);
  }

  if (isLoading) {
    body += `
      <div class="list-stack">
        ${Array.from({ length: 3 })
          .map(
            () => `
          <div class="feed-card" aria-hidden="true">
            <div class="skeleton-line skeleton-line--title"></div>
            <div class="skeleton-line" style="margin-top:0.75rem"></div>
            <div class="skeleton-line skeleton-line--sm" style="margin-top:0.5rem"></div>
          </div>
        `,
          )
          .join('')}
      </div>
    `;
  } else if (!posts.length) {
    body += `
      <div class="card">
        <div class="empty-state">
          <p class="empty-state__title">No posts yet</p>
          <p class="empty-state__desc">Recognitions, announcements, and milestones will show up here.</p>
        </div>
      </div>
    `;
  } else {
    body += `<div class="list-stack">${posts.map(renderPostCard).join('')}</div>`;
  }

  return `
    <div class="page-stack page-stack--narrow">
      <div class="page-header">
        <div class="page-header__text">
          <h1 class="page-title">
            <span class="page-title__icon">${icons.newspaper}</span>
            Social Feed
          </h1>
          <p class="page-subtitle">Updates, celebrations, and team posts.</p>
        </div>
      </div>
      ${body}
    </div>
  `;
}

function renderCommentsPanel(comments, myEmployeeId) {
  if (!comments.length) {
    return `<p class="feed-comments__empty">No comments yet.</p>`;
  }
  return comments
    .map((c) => {
      const canDelete = myEmployeeId && c.authorId === myEmployeeId;
      return `
        <div class="feed-comment" data-comment-id="${escapeHtml(c.id)}">
          <div class="avatar avatar--sm">${escapeHtml(initials(c.authorName))}</div>
          <div class="feed-comment__bubble">
            <strong>${escapeHtml(c.authorName)}</strong>
            <p>${escapeHtml(c.content)}</p>
          </div>
          ${
            canDelete
              ? `<button type="button" class="icon-btn" data-comment-delete="${escapeHtml(c.id)}" aria-label="Delete comment">${icons.x}</button>`
              : ''
          }
        </div>
      `;
    })
    .join('');
}

export function bindFeedPage(
  root,
  { tenantId, userId, tenantRole, myEmployeeId, onRefresh },
) {
  if (!root) return () => {};

  const composer = root.querySelector('#feed-composer');
  const composerError = root.querySelector('#feed-composer-error');
  const submitBtn = root.querySelector('#feed-composer-submit');

  function setComposerError(message) {
    if (!composerError) return;
    if (message) {
      composerError.textContent = message;
      composerError.hidden = false;
    } else {
      composerError.textContent = '';
      composerError.hidden = true;
    }
  }

  async function loadComments(postId, panel) {
    panel.hidden = false;
    panel.innerHTML = `<p class="feed-comments__empty">Loading…</p>`;
    try {
      const comments = await fetchFeedComments(postId);
      panel.innerHTML = `
        <div class="feed-comments__list">${renderCommentsPanel(comments, myEmployeeId)}</div>
        <form class="feed-comment-form" data-comment-form="${escapeHtml(postId)}">
          <input name="content" maxlength="500" placeholder="Write a comment..." required />
          <button type="submit" class="ui-btn ui-btn--primary ui-btn--sm">Send</button>
        </form>
      `;
    } catch (err) {
      panel.innerHTML = `<p class="feed-comments__empty">${escapeHtml(err?.message || 'Failed to load comments.')}</p>`;
    }
  }

  const onClick = async (event) => {
    const reactBtn = event.target.closest('[data-feed-react]');
    if (reactBtn) {
      const postId = reactBtn.getAttribute('data-post-id');
      const type = reactBtn.getAttribute('data-feed-react');
      reactBtn.disabled = true;
      try {
        await toggleFeedReaction(postId, tenantId, userId, type);
        await onRefresh?.();
      } catch (err) {
        window.alert(err?.message || 'Failed to react.');
      } finally {
        reactBtn.disabled = false;
      }
      return;
    }

    const commentsBtn = event.target.closest('[data-feed-comments]');
    if (commentsBtn) {
      const postId = commentsBtn.getAttribute('data-feed-comments');
      const panel = root.querySelector(`[data-comments-panel="${postId}"]`);
      if (!panel) return;
      if (!panel.hidden && panel.querySelector('.feed-comment-form')) {
        panel.hidden = true;
        return;
      }
      await loadComments(postId, panel);
      return;
    }

    const deleteBtn = event.target.closest('[data-comment-delete]');
    if (deleteBtn) {
      const commentId = deleteBtn.getAttribute('data-comment-delete');
      const panel = deleteBtn.closest('[data-comments-panel]');
      const postId = panel?.getAttribute('data-comments-panel');
      try {
        await deleteFeedComment(commentId, tenantId, userId);
        if (postId && panel) await loadComments(postId, panel);
        await onRefresh?.();
      } catch (err) {
        window.alert(err?.message || 'Failed to delete comment.');
      }
    }
  };
  root.addEventListener('click', onClick);

  const onSubmit = async (event) => {
    const commentForm = event.target.closest('[data-comment-form]');
    if (!commentForm) return;
    event.preventDefault();
    const postId = commentForm.getAttribute('data-comment-form');
    const input = commentForm.querySelector('input[name="content"]');
    const content = input?.value || '';
    try {
      await addFeedComment(postId, tenantId, userId, content);
      const panel = root.querySelector(`[data-comments-panel="${postId}"]`);
      if (panel) await loadComments(postId, panel);
      await onRefresh?.();
    } catch (err) {
      window.alert(err?.message || 'Failed to post comment.');
    }
  };
  root.addEventListener('submit', onSubmit);

  const onComposerSubmit = async (event) => {
    event.preventDefault();
    setComposerError(null);
    const fd = new FormData(composer);
    if (submitBtn) submitBtn.disabled = true;
    try {
      await createFeedPost({
        tenantId,
        userId,
        tenantRole,
        content: String(fd.get('content') || ''),
        type: String(fd.get('type') || 'EVENT'),
      });
      composer.reset();
      await onRefresh?.();
    } catch (err) {
      setComposerError(err?.message || 'Failed to post.');
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  };
  composer?.addEventListener('submit', onComposerSubmit);

  return () => {
    root.removeEventListener('click', onClick);
    root.removeEventListener('submit', onSubmit);
    composer?.removeEventListener('submit', onComposerSubmit);
  };
}

export function createFeedLoader({
  getPageRoot,
  isActiveRoute,
  tenantId,
  userId,
  tenantRole,
}) {
  let requestId = 0;
  let unbind = null;
  let cache = null;
  const canAnnounce = canPostAnnouncement(tenantRole);

  async function load(force = false) {
    const pageRoot = getPageRoot();
    if (!pageRoot) return;
    unbind?.();
    unbind = null;
    const req = ++requestId;

    if (!force && cache) {
      pageRoot.innerHTML = renderFeedPage({
        ...cache,
        canCompose: Boolean(cache.myEmployeeId),
        canAnnounce,
      });
      unbind = bindFeedPage(pageRoot, {
        tenantId,
        userId,
        tenantRole,
        myEmployeeId: cache.myEmployeeId,
        onRefresh: () => load(true),
      });
      return;
    }

    pageRoot.innerHTML = renderFeedPage({
      isLoading: true,
      canCompose: false,
      canAnnounce,
    });

    try {
      const data = await fetchFeedPosts(tenantId, userId);
      if (req !== requestId || !isActiveRoute()) return;
      cache = { ...data, error: null };
      pageRoot.innerHTML = renderFeedPage({
        ...cache,
        canCompose: Boolean(cache.myEmployeeId),
        canAnnounce,
      });
      unbind = bindFeedPage(pageRoot, {
        tenantId,
        userId,
        tenantRole,
        myEmployeeId: cache.myEmployeeId,
        onRefresh: () => load(true),
      });
    } catch (err) {
      if (req !== requestId || !isActiveRoute()) return;
      const message =
        err?.message?.includes('permission') || err?.code === '42501'
          ? 'Unable to load feed. Re-run supabase/desktop-auth-grants.sql (feed_posts / reactions / comments).'
          : err?.message || 'Failed to load feed.';
      cache = { posts: [], myEmployeeId: null, error: message };
      pageRoot.innerHTML = renderFeedPage({
        ...cache,
        canCompose: false,
        canAnnounce,
      });
      console.error('[feed]', err);
    }
  }

  return {
    load,
    invalidate() {
      cache = null;
    },
    destroy() {
      requestId += 1;
      unbind?.();
      unbind = null;
      cache = null;
    },
  };
}
