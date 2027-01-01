const userService = require("../services/userService");

const createUserController = ({ config }) => ({
  async login(req, res) {
    res.json(await userService.login(req.valid.body, config));
  },
  async register(req, res) {
    const user = await userService.createUser(req.valid.body);
    res.status(201).json({ message: "User registered successfully", user });
  },
});

module.exports = { createUserController };
