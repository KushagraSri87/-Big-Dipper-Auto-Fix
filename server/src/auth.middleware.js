const jwt = require("jsonwebtoken");
const User = require("./user.model");

function signToken(user) {
  return jwt.sign({ sub: user.id }, process.env.JWT_SECRET, { algorithm: "HS256", expiresIn: "7d" });
}

// Every /api route after this one needs a signed-in user
async function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Please log in" });
  }
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
    // the user is loaded on every request, so a deleted account stops working at once
    const user = await User.findById(payload.sub).select("name email role");
    if (!user) throw new Error("no such user");
    req.user = { id: user.id, name: user.name, email: user.email, role: user.role };
    next();
  } catch {
    res.status(401).json({ error: "Your session has expired, please log in again" });
  }
}

module.exports = { signToken, requireAuth };