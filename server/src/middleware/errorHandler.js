export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'Route not found' });
}

export function errorHandler(err, _req, res, _next) {
  const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
  if (status < 500 && err?.payload && typeof err.payload === 'object') {
    return res.status(status).json(err.payload);
  }
  const message = status >= 500 ? 'Internal server error' : err.message || 'Request error';
  if (status >= 500) {
    console.error('[server error]', err);
  }
  return res.status(status).json({ error: message });
}
