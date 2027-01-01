const { z } = require("zod");

const MAX_RENTAL_DAYS = 90;
const objectId = z.string().regex(/^[0-9a-f]{24}$/i, "must be a valid id");
// The offset is required, so a pick-up time never depends on the server's time zone.
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

const slotRules = (slot, ctx) => {
  if (slot.from >= slot.to) ctx.addIssue({ code: "custom", path: ["to"], message: "must be after from" });
  if (slot.from < new Date()) ctx.addIssue({ code: "custom", path: ["from"], message: "must be in the future" });
  if (slot.to - slot.from > MAX_RENTAL_DAYS * 86_400_000) {
    ctx.addIssue({ code: "custom", path: ["to"], message: `must be within ${MAX_RENTAL_DAYS} days of from` });
  }
};

const password = z
  .string()
  .min(8)
  .refine((value) => Buffer.byteLength(value) <= 72, "must be at most 72 bytes"); // bcrypt ignores the rest

const register = z.object({
  username: z.string().trim().min(1).max(100),
  email: z.email().max(254).toLowerCase(),
  phone: z.string().trim().max(30).optional(),
  password,
});

const login = z.object({ email: z.string().max(254).toLowerCase(), password: z.string().max(200) });

const car = z.object({
  name: z.string().trim().min(1).max(100),
  image: z.string().trim().min(1).max(2048),
  capacity: z.number().int().min(1).max(100),
  fuelType: z.string().trim().min(1).max(30),
  rentPerHour: z.number().positive().max(100_000),
});

const availability = z
  .object({ from: instant.optional(), to: instant.optional() })
  .refine((q) => Boolean(q.from) === Boolean(q.to), "from and to must be given together")
  .refine((q) => !q.from || q.from < q.to, "to must be after from");

const booking = z.object({
  token: z.object({ id: z.string().min(1).max(255), email: z.email().optional() }),
  car: objectId,
  bookedTimeSlots: z.object({ from: instant, to: instant }).superRefine(slotRules),
  totalAmount: z.number().nonnegative().optional(),
  driverRequired: z.boolean().default(false),
  address: z.string().trim().max(500).optional(),
});

const bookingHeaders = z.object({ "idempotency-key": z.string().min(8).max(255).optional() });

const paging = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

module.exports = {
  availability,
  booking,
  bookingHeaders,
  carId: z.object({ carid: objectId }),
  editCar: car.extend({ _id: objectId }),
  login,
  newCar: car,
  paging,
  register,
};
