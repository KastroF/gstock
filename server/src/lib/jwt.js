const jwt = require("jsonwebtoken");
const env = require("../config/env");

/**
 * Jeton d'accès court + jeton de rafraîchissement long. Les deux portent
 * `tv` (tokenVersion) : incrémenter tokenVersion sur l'utilisateur
 * (suspension, déconnexion partout) les invalide immédiatement.
 */
function signTokens(user) {
  const payload = { sub: String(user._id), role: user.role, tv: user.tokenVersion };
  return {
    accessToken: jwt.sign(payload, env.jwtAccessSecret, { expiresIn: env.accessTtl }),
    refreshToken: jwt.sign({ ...payload, typ: "refresh" }, env.jwtRefreshSecret, {
      expiresIn: env.refreshTtl,
    }),
  };
}

const verifyAccess = (token) => jwt.verify(token, env.jwtAccessSecret);
const verifyRefresh = (token) => {
  const p = jwt.verify(token, env.jwtRefreshSecret);
  if (p.typ !== "refresh") throw new Error("not a refresh token");
  return p;
};

module.exports = { signTokens, verifyAccess, verifyRefresh };
