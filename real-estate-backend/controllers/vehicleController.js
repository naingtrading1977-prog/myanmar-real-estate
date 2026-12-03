const dbModule = require("../config/db"); // ရှိပြီးသား pg Pool path နဲ့ ညှိပါ
const pool =
  typeof dbModule?.query === "function"
    ? dbModule
    : typeof dbModule?.pool?.query === "function"
      ? dbModule.pool
      : dbModule;

// GET /api/vehicles
const getVehicles = async (req, res) => {
  try {
    const {
      brand,
      model,
      minYear,
      maxYear,
      maxPrice,
      transmission,
      fuel_type,
      status = "Available",
      city,
      township,
      search,
      limit = 20,
      offset = 0,
    } = req.query;

    const conditions = [];
    const params = [];
    let idx = 1;

    if (status && status !== "All") {
      conditions.push(`v.status = $${idx++}`);
      params.push(status);
    }
    if (brand) {
      conditions.push(`v.brand ILIKE $${idx++}`);
      params.push(`%${brand}%`);
    }
    if (model) {
      conditions.push(`v.model ILIKE $${idx++}`);
      params.push(`%${model}%`);
    }
    if (minYear) {
      conditions.push(`v.model_year >= $${idx++}`);
      params.push(Number(minYear));
    }
    if (maxYear) {
      conditions.push(`v.model_year <= $${idx++}`);
      params.push(Number(maxYear));
    }
    if (maxPrice) {
      conditions.push(`v.price <= $${idx++}`);
      params.push(Number(maxPrice));
    }
    if (transmission) {
      conditions.push(`v.transmission = $${idx++}`);
      params.push(transmission);
    }
    if (fuel_type) {
      conditions.push(`v.fuel_type = $${idx++}`);
      params.push(fuel_type);
    }
    if (city) {
      conditions.push(`v.city ILIKE $${idx++}`);
      params.push(`%${city}%`);
    }
    if (township) {
      conditions.push(`v.township ILIKE $${idx++}`);
      params.push(`%${township}%`);
    }
    if (search) {
      conditions.push(
        `(v.title ILIKE $${idx} OR v.brand ILIKE $${idx} OR v.model ILIKE $${idx})`,
      );
      params.push(`%${search}%`);
      idx++;
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";
    params.push(Number(limit), Number(offset));

    const query = `
      SELECT
        v.*,
        COALESCE(
          json_agg(
            json_build_object('id', vi.id, 'image_url', vi.image_url, 'is_primary', vi.is_primary)
          ) FILTER (WHERE vi.id IS NOT NULL),
          '[]'::json
        ) AS images
      FROM public.vehicles v
      LEFT JOIN public.vehicle_images vi ON vi.vehicle_id = v.id
      ${whereClause}
      GROUP BY v.id
      ORDER BY v.created_at DESC
      LIMIT $${idx++} OFFSET $${idx++}
    `;

    const result = await pool.query(query, params);
    res.json({ vehicles: result.rows });
  } catch (err) {
    console.error("getVehicles error:", err);
    res.status(500).json({ error: "Failed to fetch vehicles" });
  }
};

// GET /api/vehicles/:id
const getVehicleById = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid vehicle id" });
    }

    await pool.query(
      `UPDATE public.vehicles SET views = COALESCE(views, 0) + 1 WHERE id = $1`,
      [id],
    );

    const query = `
      SELECT
        v.*,
        COALESCE(
          json_agg(
            json_build_object('id', vi.id, 'image_url', vi.image_url, 'is_primary', vi.is_primary)
          ) FILTER (WHERE vi.id IS NOT NULL),
          '[]'::json
        ) AS images
      FROM public.vehicles v
      LEFT JOIN public.vehicle_images vi ON vi.vehicle_id = v.id
      WHERE v.id = $1
      GROUP BY v.id
    `;

    const result = await pool.query(query, [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Vehicle not found" });
    }

    res.json({ vehicle: result.rows[0] });
  } catch (err) {
    console.error("getVehicleById error:", err);
    res.status(500).json({ error: "Failed to fetch vehicle details" });
  }
};

// POST /api/vehicles
const createVehicle = async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      title,
      description,
      brand,
      model,
      model_year,
      vehicle_type = "Car",
      condition_status = "Used",
      transmission,
      fuel_type,
      mileage_km,
      color,
      license_region,
      status = "Available",
      listing_type = "Sale",
      price,
      currency = "MMK",
      address,
      township,
      city,
      contact_phone,
      owner_id,
      images = [],
    } = req.body;

    if (!title || !brand || !model || !model_year || price === undefined) {
      return res.status(400).json({
        error: "title, brand, model, model_year, and price are required",
      });
    }

    const resolvedOwnerId = req.user?.id || owner_id || null;

    await client.query("BEGIN");

    const insertVehicleQuery = `
      INSERT INTO public.vehicles (
        title, description, brand, model, model_year, vehicle_type,
        condition_status, transmission, fuel_type, mileage_km, color,
        license_region, status, listing_type, price, currency,
        address, township, city, contact_phone, owner_id
      )
      VALUES (
        $1,$2,$3,$4,$5,$6,
        $7,$8,$9,$10,$11,
        $12,$13,$14,$15,$16,
        $17,$18,$19,$20,$21
      )
      RETURNING *
    `;

    const vehicleRes = await client.query(insertVehicleQuery, [
      title,
      description,
      brand,
      model,
      Number(model_year),
      vehicle_type,
      condition_status,
      transmission,
      fuel_type,
      mileage_km ? Number(mileage_km) : null,
      color,
      license_region,
      status,
      listing_type,
      Number(price),
      currency,
      address,
      township,
      city,
      contact_phone,
      resolvedOwnerId,
    ]);

    const vehicle = vehicleRes.rows[0];

    if (Array.isArray(images) && images.length > 0) {
      for (let i = 0; i < images.length; i++) {
        const url =
          typeof images[i] === "string" ? images[i] : images[i]?.image_url;
        if (!url) continue;
        await client.query(
          `INSERT INTO public.vehicle_images (vehicle_id, image_url, is_primary) VALUES ($1, $2, $3)`,
          [vehicle.id, url, i === 0],
        );
      }
    }

    await client.query("COMMIT");
    res.status(201).json({ vehicle });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("createVehicle error:", err);
    res.status(500).json({ error: "Failed to create vehicle listing" });
  } finally {
    client.release();
  }
};

const updateVehicle = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      brand,
      model,
      model_year,
      vehicle_type,
      condition_status,
      transmission,
      fuel_type,
      mileage_km,
      color,
      license_region,
      listing_type,
      status,
      price,
      currency,
      city,
      township,
      address,
      contact_phone,
      description,
      images,
    } = req.body;

    const result = await pool.query(
      `UPDATE vehicles
       SET title = COALESCE($1, title),
           brand = COALESCE($2, brand),
           model = COALESCE($3, model),
           model_year = COALESCE($4, model_year),
           vehicle_type = COALESCE($5, vehicle_type),
           condition_status = COALESCE($6, condition_status),
           transmission = COALESCE($7, transmission),
           fuel_type = COALESCE($8, fuel_type),
           mileage_km = $9,
           color = COALESCE($10, color),
           license_region = COALESCE($11, license_region),
           listing_type = COALESCE($12, listing_type),
           status = COALESCE($13, status),
           price = COALESCE($14, price),
           currency = COALESCE($15, currency),
           city = COALESCE($16, city),
           township = COALESCE($17, township),
           address = COALESCE($18, address),
           contact_phone = COALESCE($19, contact_phone),
           description = COALESCE($20, description),
           updated_at = NOW()
       WHERE id = $21
       RETURNING *`,
      [
        title,
        brand,
        model,
        model_year,
        vehicle_type,
        condition_status,
        transmission,
        fuel_type,
        mileage_km ?? null,
        color,
        license_region,
        listing_type,
        status,
        price,
        currency,
        city,
        township,
        address,
        contact_phone,
        description,
        id,
      ],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "ကားစာရင်း မတွေ့ပါ" });
    }

    // updateVehicle ထဲက images update block
    if (Array.isArray(images)) {
      await pool.query(
        "DELETE FROM public.vehicle_images WHERE vehicle_id = $1",
        [id],
      );
      for (let i = 0; i < images.length; i++) {
        const url =
          typeof images[i] === "string" ? images[i] : images[i]?.image_url;
        if (!url) continue;
        await pool.query(
          `INSERT INTO public.vehicle_images (vehicle_id, image_url, is_primary)
       VALUES ($1, $2, $3)`,
          [id, url, i === 0],
        );
      }
    }

    return res.json({
      message: "ကားစာရင်း ပြင်ဆင်ပြီးပါပြီ",
      vehicle: result.rows[0],
    });
  } catch (err) {
    console.error("updateVehicle error:", err);
    return res.status(500).json({ error: "ကားစာရင်း ပြင်ဆင်၍ မရပါ" });
  }
};

// DELETE /api/vehicles/:id
const deleteVehicle = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid vehicle id" });
    }

    const result = await pool.query(
      `DELETE FROM public.vehicles WHERE id = $1 RETURNING id`,
      [id],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Vehicle not found" });
    }

    res.json({ message: "Vehicle deleted", id: result.rows[0].id });
  } catch (err) {
    console.error("deleteVehicle error:", err);
    res.status(500).json({ error: "Failed to delete vehicle" });
  }
};

module.exports = {
  getVehicles,
  getVehicleById,
  createVehicle,
  updateVehicle,
  deleteVehicle,
};
