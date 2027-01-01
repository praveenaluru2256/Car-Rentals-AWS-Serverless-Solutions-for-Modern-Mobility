const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/userModel");
const { AppError } = require("../utils/errors");

const HASH_ROUNDS = 12;
const DUPLICATE_KEY = 11000;
const JWT_OPTIONS = { algorithm: "HS256", issuer: "car-rental-api" };
// Compared when the email is unknown, so response time does not reveal which emails exist.
const dummyHash = bcrypt.hash("no-such-user", HASH_ROUNDS);

const publicUser = ({ _id, username, email, phone, admin }) => ({ _id, username, email, phone, admin });

async function createUser({ username, email, phone, password, admin = false }) {
  const passwordHash = await bcrypt.hash(password, HASH_ROUNDS);
  try {
    return publicUser(await User.create({ username, email, phone, passwordHash, admin }));
  } catch (error) {
    if (error.code === DUPLICATE_KEY) throw new AppError(409, "EMAIL_TAKEN", "That email is already registered");
    throw error;
  }
}

async function login({ email, password }, config) {
  const user = await User.findOne({ email }).select("+passwordHash");
  const matches = await bcrypt.compare(password, user ? user.passwordHash : await dummyHash);
  if (!user || !matches) throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  const token = jwt.sign({}, config.JWT_SECRET, {
    ...JWT_OPTIONS,
    subject: user._id.toString(),
    expiresIn: config.JWT_TTL_SECONDS,
  });
  return { token, expiresIn: config.JWT_TTL_SECONDS, user: publicUser(user) };
}

/** Loads the user on each request, so removing admin rights takes effect immediately. */
async function userFromToken(token, config) {
  let payload;
  try {
    payload = jwt.verify(token, config.JWT_SECRET, { algorithms: [JWT_OPTIONS.algorithm], issuer: JWT_OPTIONS.issuer });
  } catch {
    return null;
  }
  return User.findById(payload.sub);
}

module.exports = { createUser, login, userFromToken };
