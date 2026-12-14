const jwt = require("jsonwebtoken");
const User = require("./user.model");

function signToken(user) {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn: "7d" });
}

// what the browser is allowed to know about a user
function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: User.isPlaceholderEmail(u.email) ? null : u.email,
    role: u.role,
    github: u.githubLogin || null,
  };
}

async function loadUser(req) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) return null;
  const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  // loaded on every request, so a deleted account stops working at once
  return User.findById(payload.sub).select("name email role githubLogin");
}

// Every /api route after this one needs a signed-in user
async function requireAuth(req, res, next) {
  if (!(req.headers.authorization || "").startsWith("Bearer ")) {
    return res.status(401).json({ error: "Please log in" });
  }
  try {
    const user = await loadUser(req);
    if (!user) throw new Error("no such user");
    req.user = publicUser(user);
    next();
  } catch {
    res.status(401).json({ error: "Your session has expired, please log in again" });
  }
}

// Sets req.user when a valid token is present, and never rejects
async function optionalAuth(req, res, next) {
  try {
    const user = await loadUser(req);
    if (user) req.user = publicUser(user);
  } catch {}
  next();
}

module.exports = { signToken, requireAuth, optionalAuth, publicUser };