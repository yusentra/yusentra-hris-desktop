/**
 * Structured login/auth debug logs for troubleshooting.
 * Copy from DevTools console or from the on-screen error panel.
 */

const LOG_PREFIX = '[yusentro-auth]';

export function serializeUnknown(value) {
  if (value == null) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
      ...(value.details ? { details: value.details } : {}),
      ...(value.cause
        ? { cause: serializeUnknown(value.cause) }
        : {}),
    };
  }
  if (typeof value === 'object') {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch {
      return String(value);
    }
  }
  return value;
}

export function createAuthLog(step, payload = {}) {
  return {
    at: new Date().toISOString(),
    step,
    ...payload,
  };
}

export function logAuth(step, payload = {}, level = 'info') {
  const entry = createAuthLog(step, serializeUnknown(payload));
  if (level === 'error') {
    console.error(LOG_PREFIX, step, entry);
  } else if (level === 'warn') {
    console.warn(LOG_PREFIX, step, entry);
  } else {
    console.info(LOG_PREFIX, step, entry);
  }
  return entry;
}

export class AuthDebugError extends Error {
  /**
   * @param {string} message
   * @param {object} details
   */
  constructor(message, details = {}) {
    super(message);
    this.name = 'AuthDebugError';
    this.details = details;
  }

  toLogString() {
    return JSON.stringify(
      {
        message: this.message,
        ...this.details,
      },
      null,
      2,
    );
  }
}

export function formatAuthErrorForUi(err) {
  if (err instanceof AuthDebugError) {
    return {
      message: err.message,
      logText: err.toLogString(),
    };
  }

  if (err instanceof Error) {
    const details = err.details ?? serializeUnknown(err);
    return {
      message: err.message,
      logText: JSON.stringify(
        {
          message: err.message,
          details,
        },
        null,
        2,
      ),
    };
  }

  return {
    message: 'Something went wrong. Please try again.',
    logText: JSON.stringify({ error: String(err) }, null, 2),
  };
}
