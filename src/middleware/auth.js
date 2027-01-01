const { AppError } = require("../utils/errors");
const { userFromToken } = require("../services/userService");

function createAuth(config) {
  async function requireUser(req, res, next) {
    const [scheme, token] = (req.get("authorization") ?? "").split(" ");
    const user = scheme.toLowerCase() === "bearer" && token ? await userFromToken(token, config) : null;
    if (!user) throw new AppError(401, "UNAUTHENTICATED", "A valid access token is required");
    req.user = user;
    next();
  }

  function requireAdmin(req, res, next) {
    if (!req.user.admin) throw new AppError(403, "FORBIDDEN", "Admin access is required");
    next();
  }

  return { requireUser, requireAdmin: [requireUser, requireAdmin] };
}

module.exports = { createAuth };
