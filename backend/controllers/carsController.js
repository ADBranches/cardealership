import {
  getAllCars,
  searchCars,
  getCarById,
  createCar,
  updateCar,
  deleteCar,
} from "../models/carsModel.js";

function sendError(res, status, code, message, details = null) {
  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
      status,
      details,
    },
  });
}

function parseCarId(value) {
  const carId = Number(value);

  if (!Number.isInteger(carId) || carId <= 0) {
    return null;
  }

  return carId;
}

// GET ALL CARS

export async function fetchCars(req, res) {
  try {
    const { cars, total, limit, offset } = await searchCars(req.query);
    return res.status(200).json({
      success: true,
      count: cars.length,
      cars,
      meta: {
        total,
        limit,
        offset,
        returned: cars.length,
        totalPages: Math.ceil(total / limit),
        page: Math.floor(offset / limit) + 1,
      },
    });
  } catch (error) {
    if (error.code === "INVALID_QUERY") {
      return sendError(res, 400, "INVALID_CAR_QUERY", error.message);
    }
    console.error("Fetch cars failed:", error.code || "DB_FAILURE");
    return sendError(res, 500, "FETCH_CARS_FAILED", "Unable to load vehicle inventory.");
  }
}

// GET SINGLE CAR

export async function fetchCarById(req, res) {
  try {
    const carId = parseCarId(req.params.id);

    if (!carId) {
      return sendError(
        res,
        400,
        "INVALID_CAR_ID",
        "A valid car ID is required.",
      );
    }

    const result = await getCarById(carId);

    if (!result.car) {
      return sendError(
        res,
        404,
        "CAR_NOT_FOUND",
        "The requested vehicle was not found.",
      );
    }

    return res.status(200).json({
      success: true,
      car: {
        ...result.car,
        images: result.images,
      },
    });
  } catch (error) {
    console.error("Fetch car by ID failed:", error.code || "DB_FAILURE");

    return sendError(
      res,
      500,
      "FETCH_CAR_FAILED",
      "Unable to load the selected vehicle.",
    );
  }
}

// CREATE CAR

export async function addCar(req, res) {
  try {
    const carId = await createCar(req.body);

    return res.status(201).json({
      success: true,
      message: "Vehicle created successfully.",
      car: {
        id: carId,
      },
    });
  } catch (error) {
    if (error.code === "23505") return sendError(res, 409, "CAR_CONFLICT", "Vehicle already exists.");
    console.error("Create car failed:", error.code || "DB_FAILURE");

    return sendError(
      res,
      500,
      "CREATE_CAR_FAILED",
      "Unable to create the vehicle.",
    );
  }
}

// UPDATE CAR

export async function editCar(req, res) {
  try {
    const carId = parseCarId(req.params.id);

    if (!carId) {
      return sendError(
        res,
        400,
        "INVALID_CAR_ID",
        "A valid car ID is required.",
      );
    }

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendError(
        res,
        400,
        "EMPTY_UPDATE",
        "At least one vehicle field must be provided.",
      );
    }

    const result = await updateCar(carId, req.body);

    if (!result) {
      return sendError(
        res,
        404,
        "CAR_NOT_FOUND",
        "The vehicle to update was not found.",
      );
    }

    return res.status(200).json({
      success: true,
      message: "Vehicle updated successfully.",
      car: {
        ...result.car,
        images: result.images,
      },
    });
  } catch (error) {
    if (error.code === "INVALID_STATUS_TRANSITION") return sendError(res, 409, error.code, error.message);
    if (error.code === "23505") return sendError(res, 409, "CAR_CONFLICT", "Vehicle already exists.");
    console.error("Update car failed:", error.code || "DB_FAILURE");

    return sendError(
      res,
      500,
      "UPDATE_CAR_FAILED",
      "Unable to update the vehicle.",
    );
  }
}

// DELETE CAR

export async function removeCar(req, res) {
  try {
    const carId = parseCarId(req.params.id);

    if (!carId) {
      return sendError(
        res,
        400,
        "INVALID_CAR_ID",
        "A valid car ID is required.",
      );
    }

    const deletedCar = await deleteCar(carId);

    if (!deletedCar) {
      return sendError(
        res,
        404,
        "CAR_NOT_FOUND",
        "The vehicle to delete was not found.",
      );
    }

    return res.status(200).json({
      success: true,
      message: "Vehicle deleted successfully.",
      car: deletedCar,
    });
  } catch (error) {
    if (["23001", "23503"].includes(error.code)) return sendError(res, 409, "CAR_HAS_DEPENDENCIES", "Vehicle has dependent records.");
    console.error("Delete car failed:", error.code || "DB_FAILURE");

    return sendError(
      res,
      500,
      "DELETE_CAR_FAILED",
      "Unable to delete the vehicle.",
    );
  }
}
