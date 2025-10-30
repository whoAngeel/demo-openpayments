import { logger } from "./logger.js";

export class AppError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export const errorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;

  logger.error(`${err.statusCode}: ${err.message}`);

  if (process.env.NODE_ENV === "development") {
    return res.status(err.statusCode).json({
      status: "error",
      message: err.message,
      stack: err.stack,
      error: err,
    });
  }

  // error conocido/manejado
  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: "error",
      message: err.message,
    });
  }

  //   / error no oepracional, error de programacion o desconocido
  return res.status(500).json({
    status: "error",
    message: "Algo salio mal",
  });
};
