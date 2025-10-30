import mongoose from "mongoose";
import { logger } from "../util/logger.js";

export const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);
    logger.info(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    logger.error(`Error connecting to mongoDB: ${error.message}`);
    process.exit(1);
  }
};
