import { useEffect, useState } from "react";

const RAW_API_BASE = import.meta.env.VITE_API_URL || "";
const API_ORIGIN = RAW_API_BASE.replace(/\/+$/, "").replace(/\/api$/, "");
const CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || "";
const UPLOAD_PRESET = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET || "";

function checkAuthStatus(isAuthenticatedProp) {
  if (typeof isAuthenticatedProp === "boolean") {
    return isAuthenticatedProp;
  }
  const token = localStorage.getItem("token");
  return Boolean(token && token !== "null" && token !== "undefined");
}

function toActualPrice(rawPrice, currency) {
  const num = Number(rawPrice);
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (currency === "USD") return num;
  return Math.round(num * 100000);
}

function toDisplayPrice(actualPrice, currency) {
  const num = Number(actualPrice || 0);
  if (!num) return "";
  if (currency === "USD") return String(num);
  return String(Number((num / 100000).toFixed(2)));
}

function extractInitialImages(car) {
  if (!Array.isArray(car?.images)) return [];
  return car.images
    .map((img) => {
      const url = typeof img === "string" ? img : img?.image_url;
      return url ? { url, preview: url } : null;
    })
    .filter(Boolean);
}

async function compressImageFile(
  file,
  { maxWidth = 1280, maxHeight = 1280, quality = 0.78 } = {},
) {
  if (
    typeof document === "undefined" ||
    !file.type.startsWith("image/") ||
    file.type === "image/gif"
  ) {
    return file;
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);

      let { width, height } = img;
      const scale = Math.min(maxWidth / width, maxHeight / height, 1);
      width = Math.round(width * scale);
      height = Math.round(height * scale);

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob || blob.size >= file.size) {
            resolve(file);
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, "");
          resolve(
            new File([blob], `${baseName}.jpg`, {
              type: "image/jpeg",
              lastModified: Date.now(),
            }),
          );
        },
        "image/jpeg",
        quality,
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export default function VehicleForm({
  initialData = null,
  onCreated,
  onUpdated,
  onCancel,
  isAuthenticated,
  onOpenAuth,
}) {
  const isEditing = Boolean(initialData?.id);
  const loggedIn = checkAuthStatus(isAuthenticated);
  const hasCloudinaryConfig = Boolean(CLOUD_NAME && UPLOAD_PRESET);

  const [formData, setFormData] = useState({
    title: "",
    brand: "",
    model: "",
    model_year: new Date().getFullYear(),
    vehicle_type: "Car",
    condition_status: "Used",
    transmission: "Auto",
    fuel_type: "Petrol",
    mileage_km: "",
    color: "",
    license_region: "YGN",
    listing_type: "Sale",
    status: "Available",
    price: "",
    currency: "MMK",
    city: "Yangon",
    township: "",
    address: "",
    contact_phone: "",
    description: "",
  });

  const [images, setImages] = useState([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialData) {
      const curr = initialData.currency || "MMK";
      setFormData({
        title: initialData.title || "",
        brand: initialData.brand || "",
        model: initialData.model || "",
        model_year: initialData.model_year || new Date().getFullYear(),
        vehicle_type: initialData.vehicle_type || "Car",
        condition_status: initialData.condition_status || "Used",
        transmission: initialData.transmission || "Auto",
        fuel_type: initialData.fuel_type || "Petrol",
        mileage_km: initialData.mileage_km ?? "",
        color: initialData.color || "",
        license_region: initialData.license_region || "YGN",
        listing_type: initialData.listing_type || "Sale",
        status: initialData.status || "Available",
        price: toDisplayPrice(initialData.price, curr),
        currency: curr,
        city: initialData.city || "Yangon",
        township: initialData.township || "",
        address: initialData.address || "",
        contact_phone: initialData.contact_phone || "",
        description: initialData.description || "",
      });
      setImages(extractInitialImages(initialData));
      setError("");
      setMessage("");
    }
  }, [initialData]);

  if (!loggedIn) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 mx-auto rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-xl">
          🔒
        </div>
        <h2 className="text-xl font-bold text-slate-900">
          ကားစာရင်း တင်ရန် / ပြင်ရန် အကောင့်ဝင်ပါ
        </h2>
        <p className="text-sm text-slate-600 max-w-md mx-auto">
          ကားစာရင်း အသစ်တင်ရန် သို့မဟုတ် ပြင်ဆင်ရန် Login ဝင်ထားရန် လိုအပ်ပါသည်။
        </p>
        {typeof onOpenAuth === "function" && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl text-sm font-semibold cursor-pointer"
          >
            Login / Sign Up ဝင်ရန်
          </button>
        )}
      </div>
    );
  }

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const uploadToCloudinary = async (file, previewUrl) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", UPLOAD_PRESET);
    fd.append("folder", "vehicles");

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`,
      { method: "POST", body: fd },
    );
    if (!res.ok) throw new Error("Cloudinary သို့ ပုံတင်၍ မရပါ");

    const data = await res.json();
    if (!data.secure_url) {
      throw new Error("Cloudinary response ထဲတွင် secure_url မပါပါ");
    }

    return {
      url: data.secure_url,
      preview: previewUrl,
    };
  };

  const uploadToLocal = async (file, previewUrl) => {
    const fd = new FormData();
    fd.append("image", file);

    const token = localStorage.getItem("token");
    const headers = token ? { Authorization: `Bearer ${token}` } : {};

    const res = await fetch(`${API_ORIGIN}/api/upload`, {
      method: "POST",
      headers,
      body: fd,
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || "Local server သို့ ပုံတင်၍ မရပါ");
    }

    const data = await res.json();
    const url = data.url || data.path;
    if (!url) throw new Error("Local upload response ထဲတွင် URL မပါပါ");

    return {
      url,
      preview: previewUrl,
    };
  };

  const uploadSingleFile = async (file) => {
    const previewUrl = URL.createObjectURL(file);
    const preparedFile = await compressImageFile(file);

    if (hasCloudinaryConfig) {
      try {
        return await uploadToCloudinary(preparedFile, previewUrl);
      } catch (cloudErr) {
        console.warn(
          "Cloudinary upload failed, falling back to local:",
          cloudErr,
        );
        return await uploadToLocal(preparedFile, previewUrl);
      }
    }
    return uploadToLocal(preparedFile, previewUrl);
  };

  const handleFilesChange = async (e) => {
    const validFiles = Array.from(e.target.files || []).filter(
      (file) => file.type && file.type.startsWith("image/"),
    );
    if (validFiles.length === 0) return;

    setUploadingImages(true);
    setUploadProgress(`ပုံ 0 / ${validFiles.length} တင်နေပါသည်...`);
    setError("");

    try {
      const uploadedList = [];
      const concurrency = 3;
      let completed = 0;

      for (let i = 0; i < validFiles.length; i += concurrency) {
        const batch = validFiles.slice(i, i + concurrency);
        const batchResults = await Promise.all(
          batch.map(async (file) => {
            const item = await uploadSingleFile(file);
            completed += 1;
            setUploadProgress(
              `ပုံ ${completed} / ${validFiles.length} တင်ပြီးပါပြီ...`,
            );
            return item;
          }),
        );
        uploadedList.push(...batchResults);
      }

      setImages((prev) => [...prev, ...uploadedList]);
    } catch (err) {
      setError(err.message || "ပုံတင်ရာတွင် အမှားအယွင်း ရှိနေပါသည်");
    } finally {
      setUploadingImages(false);
      setUploadProgress("");
      e.target.value = "";
    }
  };

  const handleRemoveImage = (indexToRemove) => {
    setImages((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (uploadingImages) {
      setError("ပုံများ တင်နေဆဲ ဖြစ်သည့်အတွက် ခဏစောင့်ပါ။");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const token = localStorage.getItem("token");
      const headers = {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };

      const payload = {
        ...formData,
        model_year: Number(formData.model_year),
        price: toActualPrice(formData.price, formData.currency),
        mileage_km: formData.mileage_km ? Number(formData.mileage_km) : null,
        images: images.map((img) => img.url),
      };

      const endpoint = isEditing
        ? `${API_ORIGIN}/api/vehicles/${initialData.id}`
        : `${API_ORIGIN}/api/vehicles`;
      const method = isEditing ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers,
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error ||
            (isEditing ? "ကားစာရင်း ပြင်ဆင်၍ မရပါ" : "ကားစာရင်း တင်၍ မရပါ"),
        );
      }

      if (isEditing) {
        setMessage("ကားစာရင်း ပြင်ဆင်မှု အောင်မြင်ပါပြီ။");
        if (onUpdated) onUpdated(data.vehicle);
      } else {
        setMessage("ကားစာရင်းနှင့် ပုံများ အောင်မြင်စွာ တင်ပြီးပါပြီ။");
        setImages([]);
        setFormData((prev) => ({
          ...prev,
          title: "",
          model: "",
          mileage_km: "",
          price: "",
          township: "",
          address: "",
          description: "",
        }));
        if (onCreated) onCreated(data.vehicle);
      }
    } catch (err) {
      setError(err.message || "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  const computedKyat = toActualPrice(formData.price, formData.currency);

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-gray-200 rounded-xl p-6 space-y-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xl font-bold text-gray-900">
          {isEditing ? "ကားစာရင်း ပြင်ဆင်ရန်" : "ကားရောင်းရန် စာရင်းတင်ရန်"}
        </h2>
        {typeof onCancel === "function" && (
          <button
            type="button"
            onClick={onCancel}
            className="text-sm text-gray-600 hover:text-gray-900 border border-gray-300 px-3 py-1 rounded-lg cursor-pointer"
          >
            ပိတ်ရန်
          </button>
        )}
      </div>

      {message && (
        <p className="text-sm text-emerald-700 bg-emerald-50 p-3 rounded-lg">
          {message}
        </p>
      )}
      {error && (
        <p className="text-sm text-red-700 bg-red-50 p-3 rounded-lg">{error}</p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium mb-1">
            ခေါင်းစဉ် (Title) *
          </label>
          <input
            type="text"
            name="title"
            required
            value={formData.title}
            onChange={handleChange}
            placeholder="ဥပမာ - Toyota Wish 2018 1.8S (YGN License)"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">Brand *</label>
            <input
              type="text"
              name="brand"
              required
              value={formData.brand}
              onChange={handleChange}
              placeholder="Toyota"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Model *</label>
            <input
              type="text"
              name="model"
              required
              value={formData.model}
              onChange={handleChange}
              placeholder="Wish"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">
              Model Year *
            </label>
            <input
              type="number"
              name="model_year"
              required
              value={formData.model_year}
              onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              Mileage (km)
            </label>
            <input
              type="number"
              name="mileage_km"
              value={formData.mileage_km}
              onChange={handleChange}
              placeholder="65000"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">
              {formData.currency === "USD"
                ? "ဈေးနှုန်း (USD) *"
                : "ဈေးနှုန်း (သိန်း / Lakhs) *"}
            </label>
            <input
              type="number"
              step="any"
              name="price"
              required
              value={formData.price}
              onChange={handleChange}
              placeholder={
                formData.currency === "USD"
                  ? "ဥပမာ 18000"
                  : "သိန်းတန်ဖိုး (ဥပမာ 550)"
              }
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
            {formData.currency === "MMK" && computedKyat > 0 && (
              <p className="text-[11px] text-emerald-700 mt-1">
                = {computedKyat.toLocaleString()} ကျပ်
              </p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Currency</label>
            <select
              name="currency"
              value={formData.currency}
              onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="MMK">MMK (သိန်း)</option>
              <option value="USD">USD ($)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">
              Transmission
            </label>
            <select
              name="transmission"
              value={formData.transmission}
              onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="Auto">Auto</option>
              <option value="CVT">CVT</option>
              <option value="Manual">Manual</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Fuel Type</label>
            <select
              name="fuel_type"
              value={formData.fuel_type}
              onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="Petrol">Petrol</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Diesel">Diesel</option>
              <option value="EV">EV</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">
              မြို့ (City)
            </label>
            <input
              type="text"
              name="city"
              value={formData.city}
              onChange={handleChange}
              placeholder="Yangon"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              မြို့နယ် (Township)
            </label>
            <input
              type="text"
              name="township"
              value={formData.township}
              onChange={handleChange}
              placeholder="Botahtaung"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-sm font-medium mb-1">
              ဆက်သွယ်ရန် ဖုန်း
            </label>
            <input
              type="text"
              name="contact_phone"
              value={formData.contact_phone}
              onChange={handleChange}
              placeholder="09xxxxxxxxx"
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">
              အခြေအနေ (Status)
            </label>
            <select
              name="status"
              value={formData.status}
              onChange={handleChange}
              className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
            >
              <option value="Available">Available</option>
              <option value="Reserved">Reserved</option>
              <option value="Sold">Sold</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">
            ကားပုံများ ရွေးတင်ရန်
          </label>
          <input
            type="file"
            accept="image/*"
            multiple
            onChange={handleFilesChange}
            disabled={uploadingImages}
            className="block w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 border border-gray-300 rounded-lg p-1.5"
          />
        </div>
      </div>

      {uploadingImages && (
        <p className="text-xs text-blue-600">
          {uploadProgress || "ပုံများ upload လုပ်နေပါသည်..."}
        </p>
      )}

      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {images.map((img, idx) => (
            <div
              key={`${img.url}-${idx}`}
              className="relative h-28 rounded-lg overflow-hidden border border-gray-200 bg-gray-100"
            >
              <img
                src={img.preview || img.url}
                alt={`Car ${idx + 1}`}
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-1 left-1 bg-gray-900/75 text-white text-[10px] px-1.5 py-0.5 rounded">
                {idx === 0 ? "Main" : `#${idx + 1}`}
              </span>
              <button
                type="button"
                onClick={() => handleRemoveImage(idx)}
                className="absolute top-1 right-1 bg-red-600 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center hover:bg-red-700 cursor-pointer"
                title="ဖျက်ရန်"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div>
        <label className="block text-sm font-medium mb-1">
          အသေးစိတ် ဖော်ပြချက်
        </label>
        <textarea
          name="description"
          rows={3}
          value={formData.description}
          onChange={handleChange}
          placeholder="ကားအခြေအနေ၊ လိုင်စင်သက်တမ်း၊ မှတ်ချက်များ..."
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />
      </div>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={submitting || uploadingImages}
          className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white px-5 py-2.5 rounded-lg text-sm font-medium cursor-pointer"
        >
          {submitting
            ? "သိမ်းဆည်းနေပါသည်..."
            : isEditing
              ? "ပြင်ဆင်မှု သိမ်းမည်"
              : "ကားစာရင်း တင်မည်"}
        </button>

        {typeof onCancel === "function" && (
          <button
            type="button"
            onClick={onCancel}
            className="bg-gray-100 hover:bg-gray-200 text-gray-800 px-4 py-2.5 rounded-lg text-sm font-medium cursor-pointer"
          >
            မလုပ်တော့ပါ
          </button>
        )}
      </div>
    </form>
  );
}
