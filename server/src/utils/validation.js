const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isPlainNonEmptyString(value, min = 1, max = 200) {
  return typeof value === 'string' && value.trim().length >= min && value.trim().length <= max;
}

export function isValidEmail(value) {
  return typeof value === 'string' && EMAIL_REGEX.test(value.trim());
}

export function parseSinceQuery(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: 0 };
  }
  if (typeof raw !== 'string' || !/^\d+$/.test(raw.trim())) {
    return { ok: false, error: 'Query parameter "since" must be a non-negative integer.' };
  }
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return { ok: false, error: 'Query parameter "since" is out of range.' };
  }
  return { ok: true, value: parsed };
}
