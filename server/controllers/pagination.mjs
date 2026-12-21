export function pagination({ page = '1', limit = '50' }) {
  if (![page, limit].every(s => typeof s === 'string' && /^[1-9]\d{0,4}$/.test(s))
    || +page > 10000 || +limit > 50) {
    return { error: 'Use page 1–10000 and limit 1–50.' };
  }
  return { skip: (+page - 1) * +limit, limit: +limit };
}
