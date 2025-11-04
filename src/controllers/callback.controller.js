import transactionService from "../services/transaction.service.js";
import { logger } from "../util/logger.js";

async function handleAuthCallback(req, res, next) {
  try {
    const { interact_ref, transaction_id } = req.query;

    if (!interact_ref || !transaction_id) {
      return res.status(400).send(`
        <html>
          <head><title>Error en Autorización</title></head>
          <body>
            <h1>Error en el proceso de autorización</h1>
            <p>Faltan parámetros necesarios (interact_ref o transaction_id).</p>
          </body>
        </html>
      `);
    }

    logger.info(
      `Recibido callback de autorización para transacción: ${transaction_id}`
    );

    try {
      // Continuar con el proceso de grant
      const result = await transactionService.continueTransactionGrant(
        transaction_id,
        interact_ref
      );

      // Mostrar una página de éxito
      res.send(`
        <html>
          <head><title>Autorización Exitosa</title></head>
          <body>
            <h1>¡Autorización Exitosa!</h1>
            <p>La transacción ha sido autorizada correctamente.</p>
            <p>Ya puedes cerrar esta ventana.</p>
          </body>
        </html>
      `);

      // Opcionalmente, iniciar el proceso de pago automáticamente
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
      logger.error(
        `Error al procesar callback de autorización: ${error.message}`
      );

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
  } catch (error) {
    next(error);
  }
}
