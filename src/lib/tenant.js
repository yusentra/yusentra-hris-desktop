const STORAGE_KEY = 'yusentro.tenant.slug';

/** Same slug rules as PersolHR tenant subdomains. */
export function normalizeTenantSlug(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .split('.')[0]; // allow pasting "acme.company.com" → "acme"
}

export function isValidTenantSlug(slug) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}

export function getSavedTenantSlug() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    const normalized = normalizeTenantSlug(saved);
    return isValidTenantSlug(normalized) ? normalized : null;
  } catch {
    return null;
  }
}

export function saveTenantSlug(slug) {
  const normalized = normalizeTenantSlug(slug);
  if (!isValidTenantSlug(normalized)) {
    throw new Error(
      'Enter a valid workspace ID (letters, numbers, and hyphens only).',
    );
  }
  localStorage.setItem(STORAGE_KEY, normalized);
  return normalized;
}

export function clearTenantSlug() {
  localStorage.removeItem(STORAGE_KEY);
}

/**
 * Active workspace for login (desktop stand-in for subdomain).
 * Priority: user-selected slug → VITE_TENANT_SLUG env fallback (auth only).
 *
 * Env fallback does NOT count as “user already chose a workspace” for first-screen routing.
 */
export function getEnvTenantSlug() {
  const value = import.meta.env.VITE_TENANT_SLUG?.trim();
  if (!value) return null;
  const normalized = normalizeTenantSlug(value);
  return isValidTenantSlug(normalized) ? normalized : null;
}

export function resolveTenantSlug() {
  return getSavedTenantSlug() || getEnvTenantSlug();
}
