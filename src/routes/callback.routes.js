import express from "express";
import { callbackPage } from "../controllers/test.controller.js";

const router = express.Router();

// ruta para recibir el callback despues de la autorizacion
router.get("/", callbackPage);

export default router;
