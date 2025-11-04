import express from "express";
import { logger } from "../util/logger.js";
import transactionService from "../services/transaction.service.js";

const router = express.Router();

/**
 * Página simple para mostrar que la autorización fue exitosa
 * @route GET /authorize-callback
 */
router.get("/authorize-callback", async (req, res) => {
  try {
    const { interact_ref, transaction_id } = req.query;

    if (!interact_ref || !transaction_id) {
      return res.status(400).send(`
        <html>
          <head><title>Error en Autorización</title></head>
          <body>
            <h1>Error en el proceso de autorización</h1>
            <p>Faltan parámetros necesarios.</p>
          </body>
        </html>
      `);
    }

    // Continuar con el proceso de grant
    await transactionService.continueTransactionGrant(
      transaction_id,
      interact_ref
    );

    // Devolver una página HTML simple confirmando el éxito
    res.send(`
      <html>
        <head><title>Autorización Exitosa</title></head>
        <body>
          <h1>¡Autorización Exitosa!</h1>
          <p>La transacción ha sido autorizada correctamente.</p>
          <p>Ya puedes cerrar esta ventana.</p>
          <script>
            // Si quieres, puedes agregar código aquí para cerrar automáticamente la ventana
            // window.close();
          </script>
        </body>
      </html>
    `);

    // Opcionalmente, puedes iniciar el proceso de pago automáticamente después de la autorización
    setTimeout(async () => {
      try {
        await transactionService.createOutgoingPayment(transaction_id);
        logger.info(
          `Pago iniciado automáticamente para transacción ${transaction_id}`
        );
      } catch (error) {
        logger.error(`Error al iniciar pago automático: ${error.message}`);
      }
    }, 1000);
  } catch (error) {
    logger.error(`Error en el callback de autorización: ${error.message}`);
    res.status(500).send(`
      <html>
        <head><title>Error en Autorización</title></head>
        <body>
          <h1>Error en el proceso de autorización</h1>
          <p>${error.message}</p>
        </body>
      </html>
    `);
  }
});

export default router;
