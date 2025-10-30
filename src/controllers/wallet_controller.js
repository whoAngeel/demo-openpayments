import express from "express";
import service from "../services/open-payments/service";
const router = express.Router();

router.get("/wallet/:walletAddress", async (req, res) => {
  try {
    const walletAddress = req.params.walletAddress;
    const fullwalletAddress = `https://lip.interledger-test.dev/${walletAddress}`;

    const walletInfo = await service.getWalletAddressInfo(fullwalletAddress);
    res.json({
      success: true,
      data: walletInfo,
    });
  } catch (error) {
    console.error("Error al obtener informacion de la wallet: ", error);
    res.status(500).json({
      success: false,
      error: error.message,
    });
  }
});

export default router;
