import express from "express";
import {
  checkPaymentStatus,
  continuePaymentGrant,
  executePayment,
  getPaymentStatus,
  initiatePayment,
  processNfcTap,
  requestPaymentGrant,
  revokePaymentToken,
} from "../controllers/payment.controller.js";

const router = express.Router();

router.post("/nfc-tap", processNfcTap);

// ruta para iniciar una transaccion manualmente
router.post("/", initiatePayment);

// ruta para solicitar un grant para un pago
router.post("/:transactionId/grant", requestPaymentGrant);

// ruta para continuar un grant despues de la autorizacion interactiva
router.post("/:transactionId/grant/continue", continuePaymentGrant);

// ruta para ejecutar un pago con grant aprobado
router.post("/:transactionId/execute", executePayment);

// ruta para verificar el estado de un pago
router.get("/:transactionId/status", checkPaymentStatus);

// ruta para revocar el token de acceso
router.post("/:transactionId/revoke", revokePaymentToken);

// ruta para obtener el estado de una transaccion
router.get("/:transactionId", getPaymentStatus);

export default router;
