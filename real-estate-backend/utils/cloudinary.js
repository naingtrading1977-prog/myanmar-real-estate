const cloudinary = require("cloudinary").v2;
require("dotenv").config();

const hasCloudinaryConfig = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET,
);

if (hasCloudinaryConfig) {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
}

const uploadToCloudinary = (fileBuffer, folderName = "vehicles") => {
  return new Promise((resolve, reject) => {
    if (!hasCloudinaryConfig) {
      return reject(new Error("Cloudinary environment variables are missing"));
    }

    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: folderName, resource_type: "image" },
      (error, result) => {
        if (error) return reject(error);
        if (!result?.secure_url) {
          return reject(new Error("Cloudinary did not return secure_url"));
        }
        resolve(result);
      },
    );

    uploadStream.end(fileBuffer);
  });
};

module.exports = {
  cloudinary,
  hasCloudinaryConfig,
  uploadToCloudinary,
};
