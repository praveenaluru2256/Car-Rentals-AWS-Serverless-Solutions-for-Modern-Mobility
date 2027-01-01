// Usage: ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' npm run create-admin
const schemas = require("../src/routes/schemas");
const { createUser } = require("../src/services/userService");
const { runWithDb } = require("./runWithDb");

runWithDb(async () => {
  const parsed = schemas.register.safeParse({
    username: "admin",
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  });
  if (!parsed.success) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 8 characters)");
  const user = await createUser({ ...parsed.data, admin: true });
  console.log(`Created admin ${user.email}`);
});
