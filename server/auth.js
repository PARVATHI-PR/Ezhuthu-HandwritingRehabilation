import jwt from 'jsonwebtoken';

const secret = () => (process.env.JWT_SECRET || '').trim();

export function hasAuthSecret() {
  return Boolean(secret());
}

export function requireAuthConfig(_req, res, next) {
  if (!secret()) {
    return res.status(503).json({
      error: 'Authentication is not configured. Set JWT_SECRET in your server environment.',
    });
  }
  next();
}

export function sign(user) {
  const key = secret();
  if (!key) throw new Error('JWT_SECRET is not configured');
  return jwt.sign({ sub: user.id, role: user.role }, key, { expiresIn: '7d' });
}

export function auth(req, res, next) {
  const key = secret();
  if (!key) {
    return res.status(503).json({
      error: 'Authentication is not configured. Set JWT_SECRET in your server environment.',
    });
  }
  const header = req.headers.authorization || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
  try {
    req.auth = jwt.verify(token, key);
    next();
  } catch {
    return res.status(401).json({ error: 'Please sign in again.' });
  }
}
