const express = require("express");
const { uploadToCloudinary } = require("../utils/cloudinary");
const {
  uploadMemory,
  saveBufferToLocal,
} = require("../middleware/uploadMiddleware");

const router = express.Router();

// POST /api/upload
router.post("/", uploadMemory.single("image"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No image file uploaded" });
    }

    const folder = req.body?.folder || "vehicles";

    try {
      const cloudResult = await uploadToCloudinary(req.file.buffer, folder);
      return res.status(201).json({
        url: cloudResult.secure_url,
        path: cloudResult.secure_url,
        public_id: cloudResult.public_id,
        storage: "cloudinary",
      });
    } catch (cloudErr) {
      console.warn(
        "⚠️ Cloudinary upload failed, falling back to local disk:",
        cloudErr.message,
      );
      const localSaved = saveBufferToLocal(req, req.file);
      return res.status(201).json(localSaved);
    }
  } catch (err) {
    console.error("POST /api/upload error:", err);
    return res.status(500).json({ error: "Failed to upload image" });
  }
});

module.exports = router;
