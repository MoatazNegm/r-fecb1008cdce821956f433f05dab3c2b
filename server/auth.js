'use strict';
// STUB (do not edit). Sign-in guards. The sign-in itself (setting req.user) is done by the harness middleware
// (contracts/signIn.md). requireAuth: 401 without a signed-in user. requireRole(list): 403 unless the user's role is in
// the list; the role 'Admin' always passes.
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Unauthorized: Authentication required. Please provide a valid Bearer token via the Authorization header.' });
  next();
}
function requireRole(roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    if (req.user.role === 'Admin' || (roles || []).includes(req.user.role)) return next();
    return res.status(403).json({ error: `Forbidden: role ${req.user.role} may not do this.` });
  };
}
module.exports = { requireAuth, requireRole };
