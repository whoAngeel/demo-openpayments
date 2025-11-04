import express from "express";
import {
  initiateTestTransfer,
  completeTestTransfer,
  checkTestTransferStatus,
  quickTransfer,
  callbackPage,
  checkWalletInfo,
  startPaymentFlow,
  testServiceMode,
} from "../controllers/test.controller.js";

const router = express.Router();

// Rutas para pruebas de transferencia
router.post("/transfer", initiateTestTransfer);
router.post("/transfer/:testId/complete", completeTestTransfer);
router.get("/transfer/:testId/status", checkTestTransferStatus);
router.get("/wallet-info", checkWalletInfo);

router.post("/payment-flow", startPaymentFlow);
router.post("/service-mode", testServiceMode);

// Ruta simplificada para transferencia rápida
router.post("/quick-transfer", quickTransfer);

// Exportamos las rutas
export default router;
