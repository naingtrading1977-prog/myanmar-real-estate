const multer = require("multer");
const path = require("path");
const fs = require("fs");

const uploadDir = path.join(__dirname, "..", "uploads", "vehicles");
fs.mkdirSync(uploadDir, { recursive: true });

const fileFilter = (_req, file, cb) => {
  if (file.mimetype && file.mimetype.startsWith("image/")) {
    cb(null, true);
  } else {
    cb(new Error("Only image files are allowed"), false);
  }
};

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
});

const saveBufferToLocal = (req, file) => {
  const rawExt = path.extname(file.originalname || "").toLowerCase();
  const ext = rawExt || ".jpg";
  const filename = `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  const fullPath = path.join(uploadDir, filename);

  fs.writeFileSync(fullPath, file.buffer);

  const relativeUrl = `/uploads/vehicles/${filename}`;
  const fullUrl = `${req.protocol}://${req.get("host")}${relativeUrl}`;

  return {
    url: fullUrl,
    path: relativeUrl,
    filename,
    storage: "local",
  };
};

module.exports = {
  upload: uploadMemory,
  uploadMemory,
  saveBufferToLocal,
  uploadDir,
};
