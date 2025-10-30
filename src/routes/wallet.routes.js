// src/routes/wallet-routes.js
import express from "express";
import service from "../services/open-payments/service";
const router = express.Router();

// Endpoint para obtener información de una wallet
router.get("/:walletAddress", async (req, res) => {
  try {
    const walletAddress = req.params.walletAddress;
    const fullWalletAddress = `https://ilp.interledger-test.dev/${walletAddress}`;

    const walletInfo = await service.getWalletAddressInfo(fullWalletAddress);

    res.json({
      success: true,
      data: walletInfo,
    });
  } catch (error) {
    console.error("Error al obtener información de la wallet:", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

// Endpoint para consultar información de la wallet de prueba
router.get("/test/info", async (req, res) => {
  try {
    const walletAddress = process.env.WALLET_ADDRESS;

    if (!walletAddress) {
      return res.status(400).json({
        success: false,
        error:
          "No se ha configurado una dirección de wallet en las variables de entorno",
      });
    }

    const walletInfo = await service.getWalletAddressInfo(walletAddress);

    res.json({
      success: true,
      data: walletInfo,
    });
  } catch (error) {
    console.error(
      "Error al obtener información de la wallet de prueba:",
      error
    );
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

export default router;
