import { useCallback, useEffect, useState } from "react";
import VehicleForm from "../components/VehicleForm.jsx";

const RAW_API_BASE = import.meta.env.VITE_API_URL || "";
const API_ORIGIN = RAW_API_BASE.replace(/\/+$/, "").replace(/\/api$/, "");

function normalizeUrl(url) {
  if (!url || typeof url !== "string") return "";
  if (url.startsWith("http://")) {
    return url.replace(/^http:\/\//i, "https://");
  }
  return url;
}

function formatPrice(price, currency = "MMK") {
  const num = Number(price || 0);
  if (currency === "USD") {
    return `$${num.toLocaleString()}`;
  }
  const lakhs = num / 100000;
  if (lakhs >= 1) {
    return `${lakhs.toLocaleString(undefined, { maximumFractionDigits: 2 })} သိန်း (${num.toLocaleString()} ကျပ်)`;
  }
  return `${num.toLocaleString()} ကျပ်`;
}

function getVehicleImageUrls(car) {
  if (!Array.isArray(car?.images)) return [];
  return car.images
    .map((img) => normalizeUrl(typeof img === "string" ? img : img?.image_url))
    .filter(Boolean);
}

function getCurrentUser() {
  try {
    const raw = localStorage.getItem("user");
    if (!raw || raw === "null" || raw === "undefined") return null;
    const parsed = JSON.parse(raw);
    return parsed?.user || parsed;
  } catch {
    return null;
  }
}

function canManageVehicle(car, user) {
  if (!car || !user) return false;
  const role = String(user.role || "").toLowerCase();
  if (role === "admin") return true;

  const userId = user.id ?? user.userId;
  const ownerId =
    car.user_id ?? car.userId ?? car.owner_id ?? car.created_by ?? null;

  if (userId != null && ownerId != null) {
    return String(userId) === String(ownerId);
  }
  return false;
}

export default function VehiclesPage() {
  const [vehicles, setVehicles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refreshTick, setRefreshTick] = useState(0);
  const [deletingId, setDeletingId] = useState(null);

  const currentUser = getCurrentUser();

  // Card image slider index per vehicle id
  const [cardImgIdx, setCardImgIdx] = useState({});

  // Detail modal state
  const [selectedCar, setSelectedCar] = useState(null);
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  // Edit modal state
  const [editingCar, setEditingCar] = useState(null);

  // Comment state (vehicleId -> [{ id, author, text, time }])
  const [commentsByCar, setCommentsByCar] = useState({});
  const [commentAuthor, setCommentAuthor] = useState("");
  const [commentText, setCommentText] = useState("");

  const [filters, setFilters] = useState({
    search: "",
    brand: "",
    model: "",
    transmission: "",
    fuel_type: "",
    city: "",
    status: "Available",
  });

  // ၁။ API ကနေ ကားစာရင်း ခေါ်ယူသည့် useEffect
  useEffect(() => {
    const controller = new AbortController();
    let isMounted = true;

    const loadVehicles = async () => {
      try {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([key, val]) => {
          if (val) params.append(key, val);
        });

        const res = await fetch(
          `${API_ORIGIN}/api/vehicles?${params.toString()}`,
          {
            signal: controller.signal,
          },
        );
        if (!res.ok) throw new Error("ကားစာရင်း ခေါ်ယူ၍ မရပါ");
        const data = await res.json();

        if (isMounted) {
          setVehicles(data.vehicles || []);
          setError("");
          setLoading(false);
        }
      } catch (err) {
        if (err.name === "AbortError" || !isMounted) return;
        setError(err.message || "Error loading vehicles");
        setLoading(false);
      }
    };

    queueMicrotask(() => {
      if (isMounted) setLoading(true);
    });
    loadVehicles();

    return () => {
      isMounted = false;
      controller.abort();
    };
  }, [
    filters.search,
    filters.brand,
    filters.model,
    filters.transmission,
    filters.fuel_type,
    filters.city,
    filters.status,
    refreshTick,
  ]);

  const detailImages = selectedCar ? getVehicleImageUrls(selectedCar) : [];

  // ၂။ Detail Modal ထဲက ပုံတွေ Auto Slide ဖြစ်စေမည့် useEffect
  useEffect(() => {
    if (!selectedCar || detailImages.length <= 1) return;

    const intervalId = setInterval(() => {
      setActiveImgIdx((prev) =>
        prev >= detailImages.length - 1 ? 0 : prev + 1,
      );
    }, 3000);

    return () => clearInterval(intervalId);
  }, [selectedCar, detailImages.length]);

  const handleFilterChange = (e) => {
    const { name, value } = e.target;
    setFilters((prev) => ({ ...prev, [name]: value }));
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setRefreshTick((t) => t + 1);
  };

  const handleCardSlide = (e, carId, totalImgs, delta) => {
    e.stopPropagation();
    if (totalImgs <= 1) return;
    setCardImgIdx((prev) => {
      const current = prev[carId] || 0;
      const next = (current + delta + totalImgs) % totalImgs;
      return { ...prev, [carId]: next };
    });
  };

  const openCarDetail = (car) => {
    setSelectedCar(car);
    setActiveImgIdx(cardImgIdx[car.id] || 0);
    setCommentText("");
  };

  const handleDeleteCar = async (car) => {
    if (!car?.id) return;
    const ok = window.confirm(
      `"${car.title}" ကားစာရင်းကို ဖျက်မှာ သေချာပါသလား?`,
    );
    if (!ok) return;

    setDeletingId(car.id);
    setError("");

    try {
      const token = localStorage.getItem("token");
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await fetch(`${API_ORIGIN}/api/vehicles/${car.id}`, {
        method: "DELETE",
        headers,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "ကားစာရင်း ဖျက်၍ မရပါ");
      }

      if (selectedCar?.id === car.id) {
        setSelectedCar(null);
      }
      setRefreshTick((t) => t + 1);
    } catch (err) {
      setError(err.message || "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  const handlePrevImage = () => {
    if (detailImages.length <= 1) return;
    setActiveImgIdx((prev) =>
      prev === 0 ? detailImages.length - 1 : prev - 1,
    );
  };

  const handleNextImage = () => {
    if (detailImages.length <= 1) return;
    setActiveImgIdx((prev) =>
      prev === detailImages.length - 1 ? 0 : prev + 1,
    );
  };

  const carComments = selectedCar ? commentsByCar[selectedCar.id] || [] : [];

  const handleAddComment = useCallback(
    (e) => {
      e.preventDefault();
      if (!selectedCar || !commentText.trim()) return;

      const defaultName = currentUser?.name || "Guest";
      const now = new Date();
      const commentId = `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`;

      const newComment = {
        id: commentId,
        author: commentAuthor.trim() || defaultName,
        text: commentText.trim(),
        time: now.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      setCommentsByCar((prev) => ({
        ...prev,
        [selectedCar.id]: [...(prev[selectedCar.id] || []), newComment],
      }));
      setCommentText("");
    },
    [selectedCar, commentText, commentAuthor, currentUser],
  );

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            ကားဝယ်ရောင်း (Vehicles)
          </h1>
          <p className="text-sm text-gray-600">
            Brand, Model, Year, Transmission နဲ့ မြို့အလိုက် ကားစာရင်းများ
            ရှာဖွေကြည့်ရှုနိုင်ပါသည်
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <form
        onSubmit={handleSearchSubmit}
        className="bg-white border border-gray-200 rounded-xl p-4 mb-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 shadow-sm"
      >
        <input
          type="text"
          name="search"
          value={filters.search}
          onChange={handleFilterChange}
          placeholder="ရှာရန် (ဥပမာ Wish, Fit)..."
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm lg:col-span-2"
        />

        <input
          type="text"
          name="brand"
          value={filters.brand}
          onChange={handleFilterChange}
          placeholder="Brand (ဥပမာ Toyota)"
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
        />

        <select
          name="transmission"
          value={filters.transmission}
          onChange={handleFilterChange}
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
        >
          <option value="">Transmission အားလုံး</option>
          <option value="Auto">Auto</option>
          <option value="CVT">CVT</option>
          <option value="Manual">Manual</option>
        </select>

        <select
          name="fuel_type"
          value={filters.fuel_type}
          onChange={handleFilterChange}
          className="border border-gray-300 rounded-lg px-3 py-2 text-sm"
        >
          <option value="">Fuel အားလုံး</option>
          <option value="Petrol">Petrol</option>
          <option value="Hybrid">Hybrid</option>
          <option value="Diesel">Diesel</option>
          <option value="EV">EV</option>
        </select>

        <div className="flex gap-2">
          <select
            name="status"
            value={filters.status}
            onChange={handleFilterChange}
            className="border border-gray-300 rounded-lg px-2 py-2 text-sm flex-1"
          >
            <option value="Available">Available</option>
            <option value="Reserved">Reserved</option>
            <option value="Sold">Sold</option>
            <option value="All">All</option>
          </select>
          <button
            type="submit"
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium cursor-pointer"
          >
            ရှာမည်
          </button>
        </div>
      </form>

      {/* States */}
      {loading && (
        <p className="text-gray-600 py-8 text-center">
          ကားစာရင်းများ ခေါ်ယူနေပါသည်...
        </p>
      )}
      {error && <p className="text-red-600 py-4 text-center">{error}</p>}

      {!loading && !error && vehicles.length === 0 && (
        <div className="bg-gray-50 border border-dashed border-gray-300 rounded-xl p-10 text-center text-gray-500">
          သတ်မှတ်ထားသော filter နဲ့ ကိုက်ညီသည့် ကားစာရင်း မရှိသေးပါ။
        </div>
      )}

      {/* Vehicle Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {vehicles.map((car) => {
          const imgs = getVehicleImageUrls(car);
          const currentIdx = cardImgIdx[car.id] || 0;
          const primaryImg = normalizeUrl(
            car.images?.find((img) => img.is_primary)?.image_url,
          );
          const displayImg =
            imgs[currentIdx] ||
            primaryImg ||
            imgs[0] ||
            "https://placehold.co/600x400?text=No+Car+Image";

          const allowManage = canManageVehicle(car, currentUser);

          return (
            <div
              key={car.id}
              onClick={() => openCarDetail(car)}
              className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm hover:shadow-md transition flex flex-col cursor-pointer"
            >
              <div className="relative h-48 bg-gray-100">
                <img
                  src={displayImg}
                  alt={car.title}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                />
                <span className="absolute top-3 left-3 bg-gray-900/80 text-white text-xs px-2.5 py-1 rounded-full">
                  {car.model_year} • {car.condition_status}
                </span>
                <span className="absolute top-3 right-3 bg-emerald-600 text-white text-xs px-2.5 py-1 rounded-full">
                  {car.status}
                </span>

                {imgs.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleCardSlide(e, car.id, imgs.length, -1)
                      }
                      className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white w-7 h-7 rounded-full flex items-center justify-center text-sm cursor-pointer"
                      aria-label="Previous car image"
                    >
                      ‹
                    </button>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleCardSlide(e, car.id, imgs.length, 1)
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white w-7 h-7 rounded-full flex items-center justify-center text-sm cursor-pointer"
                      aria-label="Next car image"
                    >
                      ›
                    </button>
                    <span className="absolute bottom-2 right-2 bg-black/70 text-white text-[11px] px-2 py-0.5 rounded">
                      📷 {currentIdx + 1}/{imgs.length}
                    </span>
                  </>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <h2 className="text-lg font-semibold text-gray-900 line-clamp-1">
                    {car.title}
                  </h2>
                  <p className="text-sm text-gray-500 mt-0.5">
                    {car.brand} {car.model} • {car.transmission || "-"} •{" "}
                    {car.fuel_type || "-"}
                  </p>
                  <p className="text-base font-bold text-blue-700 mt-2">
                    {formatPrice(car.price, car.currency)}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-xs text-gray-600">
                  <span>
                    {car.contact_phone
                      ? `📞 ${car.contact_phone}`
                      : car.mileage_km
                        ? `${Number(car.mileage_km).toLocaleString()} km`
                        : "Mileage -"}
                  </span>

                  <div className="flex items-center gap-2">
                    <span>
                      {[car.township, car.city].filter(Boolean).join(", ") ||
                        "Location -"}
                    </span>

                    {allowManage && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingCar(car);
                        }}
                        className="bg-amber-500 hover:bg-amber-600 text-white px-2.5 py-1 rounded-md font-semibold cursor-pointer"
                      >
                        ပြင်ရန်
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Detail Modal */}
      {selectedCar && (
        <div
          onClick={() => setSelectedCar(null)}
          className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-xl"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-xl font-bold text-gray-900">
                  {selectedCar.title}
                </h3>
                <p className="text-sm text-gray-500">
                  {selectedCar.brand} {selectedCar.model} •{" "}
                  {selectedCar.model_year}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {canManageVehicle(selectedCar, currentUser) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCar(selectedCar);
                        setSelectedCar(null);
                      }}
                      className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      <span>✏️</span>
                      <span>ပြင်ရန်</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === selectedCar.id}
                      onClick={() => handleDeleteCar(selectedCar)}
                      className="inline-flex items-center gap-1 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      <span>🗑</span>
                      <span>
                        {deletingId === selectedCar.id
                          ? "ဖျက်နေသည်..."
                          : "ဖျက်ရန်"}
                      </span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedCar(null)}
                  className="text-gray-500 hover:text-gray-800 text-xl font-bold cursor-pointer px-1"
                >
                  ×
                </button>
              </div>
            </div>

            {detailImages.length > 0 && (
              <div className="space-y-2.5">
                <div className="relative h-72 sm:h-80 rounded-xl overflow-hidden bg-gray-900">
                  <img
                    src={detailImages[activeImgIdx] || detailImages[0]}
                    alt={selectedCar.title}
                    className="w-full h-full object-contain"
                  />
                  {detailImages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={handlePrevImage}
                        className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                        aria-label="Previous image"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        onClick={handleNextImage}
                        className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
                        aria-label="Next image"
                      >
                        ›
                      </button>
                      <span className="absolute bottom-2 right-3 bg-black/70 text-white text-xs px-2.5 py-0.5 rounded-full">
                        {activeImgIdx + 1} / {detailImages.length}
                      </span>
                    </>
                  )}
                </div>

                {detailImages.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {detailImages.map((src, idx) => (
                      <button
                        key={`${src}-${idx}`}
                        type="button"
                        onClick={() => setActiveImgIdx(idx)}
                        className={`w-20 h-14 rounded-lg overflow-hidden border-2 shrink-0 transition cursor-pointer ${
                          activeImgIdx === idx
                            ? "border-emerald-600 scale-105"
                            : "border-gray-200 opacity-70 hover:opacity-100"
                        }`}
                      >
                        <img
                          src={src}
                          alt={`Slide ${idx + 1}`}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-lg font-bold text-blue-700">
                {formatPrice(selectedCar.price, selectedCar.currency)}
              </p>

              {selectedCar.contact_phone && (
                <a
                  href={`tel:${selectedCar.contact_phone}`}
                  className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold px-4 py-2 rounded-xl"
                >
                  <span>📞</span>
                  <span>ဖုန်းဆက်ရန်: {selectedCar.contact_phone}</span>
                </a>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-gray-50 p-3 rounded-xl">
              <div>
                <span className="text-gray-500">Transmission:</span>{" "}
                <span className="font-semibold">
                  {selectedCar.transmission || "-"}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Fuel:</span>{" "}
                <span className="font-semibold">
                  {selectedCar.fuel_type || "-"}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Mileage:</span>{" "}
                <span className="font-semibold">
                  {selectedCar.mileage_km
                    ? `${Number(selectedCar.mileage_km).toLocaleString()} km`
                    : "-"}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Location:</span>{" "}
                <span className="font-semibold">
                  {[selectedCar.township, selectedCar.city]
                    .filter(Boolean)
                    .join(", ") || "-"}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Status:</span>{" "}
                <span className="font-semibold">
                  {selectedCar.status || "-"}
                </span>
              </div>
              <div>
                <span className="text-gray-500">Contact:</span>{" "}
                <span className="font-semibold">
                  {selectedCar.contact_phone || "-"}
                </span>
              </div>
            </div>

            {selectedCar.description && (
              <p className="text-sm text-gray-700 whitespace-pre-line">
                {selectedCar.description}
              </p>
            )}

            {/* Comment Section */}
            <div className="pt-4 border-t border-gray-200 space-y-3">
              <h4 className="text-sm font-bold text-gray-900">
                မှတ်ချက်များ / မေးမြန်းရန် (Comments - {carComments.length})
              </h4>

              <form onSubmit={handleAddComment} className="space-y-2">
                <input
                  type="text"
                  value={commentAuthor}
                  onChange={(e) => setCommentAuthor(e.target.value)}
                  placeholder="သင့်အမည် (Optional)"
                  className="w-full sm:w-56 border border-gray-300 rounded-lg px-3 py-1.5 text-xs"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="ကားအခြေအနေ သို့မဟုတ် ဈေးနှုန်းနှင့် ပတ်သက်၍ comment ရေးရန်..."
                    className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    className="bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-medium cursor-pointer"
                  >
                    ပို့မည်
                  </button>
                </div>
              </form>

              {carComments.length > 0 ? (
                <div className="space-y-2 max-h-44 overflow-y-auto">
                  {carComments.map((c) => (
                    <div
                      key={c.id}
                      className="bg-slate-50 border border-slate-100 rounded-lg p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between text-slate-500 mb-1">
                        <span className="font-semibold text-slate-800">
                          {c.author}
                        </span>
                        <span>{c.time}</span>
                      </div>
                      <p className="text-slate-700">{c.text}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Comment မရှိသေးပါ။ ပထမဆုံး comment ရေးနိုင်ပါသည်။
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingCar && (
        <div
          onClick={() => setEditingCar(null)}
          className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-3xl w-full max-h-[92vh] overflow-y-auto"
          >
            <VehicleForm
              initialData={editingCar}
              onCancel={() => setEditingCar(null)}
              onUpdated={() => {
                setEditingCar(null);
                setRefreshTick((t) => t + 1);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
