const express = require("express");
const router = express.Router();

// Middleware file ရဲ့ export နာမည်အတိုင်း destructure လုပ်ပါ
// ဥပမာ: const { authMiddleware } = require("../middleware/authMiddleware");
// သို့မဟုတ်: const { protect } = require("../middleware/authMiddleware");
const authModule = require("../middleware/authMiddleware");
const authMiddleware =
  typeof authModule === "function"
    ? authModule
    : authModule.authMiddleware ||
      authModule.protect ||
      authModule.authenticateToken ||
      authModule.verifyToken;

const {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
} = require("../controllers/vehicleController");

router.get("/", getVehicles);
router.get("/:id", getVehicleById);
router.post("/", authMiddleware, createVehicle);
router.put("/:id", authMiddleware, updateVehicle);
router.patch("/:id", authMiddleware, updateVehicle);
router.delete("/:id", authMiddleware, deleteVehicle);

module.exports = router;
