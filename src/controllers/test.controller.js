import openPaymentsService from "../services/open.payments.service.js";
import testService from "../services/test.service.js";
import { logger } from "../util/logger.js";

/**
 * Inicia una transferencia de prueba
 * @route POST /api/test/transfer
 */
export const initiateTestTransfer = async (req, res, next) => {
  try {
    // Extraer parámetros de la solicitud, con valores predeterminados
    const {
      senderWalletAddress = process.env.WALLET_ADDRESS,
      receiverWalletAddress = "$ilp.interledger-test.dev/bob",
      amount = { value: "1.00", assetCode: "USD", assetScale: 2 },
      redirectUri = process.env.DEFAULT_REDIRECT_URI,
    } = req.body;

    logger.info("Iniciando transferencia de prueba");

    // Iniciar transferencia de prueba
    const result = await testService.initiateTestTransfer({
      senderWalletAddress,
      receiverWalletAddress,
      amount,
      redirectUri,
    });

    // Almacenamos los datos de la prueba en la sesión (esto podría hacerse en Redis en producción)
    req.app.locals.testTransfers = req.app.locals.testTransfers || {};
    req.app.locals.testTransfers[result.testId] = {
      continueUri: result.continueUri,
      continueToken: result.continueToken,
      senderWalletAddress: result.senderWalletAddress,
      receiverWalletAddress: result.receiverWalletAddress,
      amount: result.amount,
    };

    // Responder con la URL de interacción
    res.status(200).json({
      status: "success",
      data: {
        testId: result.testId,
        interactUrl: result.interactUrl,
        message:
          "Para autorizar la transferencia, abra esta URL en su navegador",
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Completa una transferencia de prueba después de la autorización
 * @route POST /api/test/transfer/:testId/complete
 */
export const completeTestTransfer = async (req, res, next) => {
  try {
    const { testId } = req.params;
    const { interactRef } = req.body;

    if (!interactRef) {
      return res.status(400).json({
        status: "error",
        message: "Se requiere el parámetro interactRef",
      });
    }

    // Recuperar los datos de la transferencia de prueba
    const testTransfers = req.app.locals.testTransfers || {};
    const testData = testTransfers[testId];

    if (!testData) {
      return res.status(404).json({
        status: "error",
        message: "No se encontró la transferencia de prueba",
      });
    }

    logger.info(`Completando transferencia de prueba ${testId}`);

    // Completar la transferencia
    const result = await testService.completeTestTransfer({
      continueUri: testData.continueUri,
      continueToken: testData.continueToken,
      interactRef,
      senderWalletAddress: testData.senderWalletAddress,
      receiverWalletAddress: testData.receiverWalletAddress,
      amount: testData.amount,
    });

    // Actualizar los datos de la prueba con el token y la URL del pago
    testTransfers[testId] = {
      ...testData,
      paymentId: result.paymentId,
      accessToken: result.accessToken,
    };

    res.status(200).json({
      status: "success",
      data: {
        paymentId: result.paymentId,
        status: result.status,
        sentAmount: result.sentAmount,
        receivedAmount: result.receivedAmount,
        completed: result.completed,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Verifica el estado de una transferencia de prueba
 * @route GET /api/test/transfer/:testId/status
 */
export const checkTestTransferStatus = async (req, res, next) => {
  try {
    const { testId } = req.params;

    // Recuperar los datos de la transferencia de prueba
    const testTransfers = req.app.locals.testTransfers || {};
    const testData = testTransfers[testId];

    if (!testData || !testData.paymentId || !testData.accessToken) {
      return res.status(404).json({
        status: "error",
        message:
          "No se encontró la información de pago para esta transferencia",
      });
    }

    logger.info(`Verificando estado de transferencia ${testId}`);

    // Verificar estado del pago
    const result = await testService.checkTestPayment({
      paymentUrl: testData.paymentId,
      accessToken: testData.accessToken,
    });

    res.status(200).json({
      status: "success",
      data: {
        paymentId: result.paymentId,
        status: result.status,
        sentAmount: result.sentAmount,
        receivedAmount: result.receivedAmount,
        completed: result.completed,
        failed: result.failed,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Crea e inicia una transferencia simplificada entre billeteras
 * Esta ruta usa valores predeterminados para facilitar las pruebas
 * @route POST /api/test/quick-transfer
 */
export const quickTransfer = async (req, res, next) => {
  try {
    // Extraer solo los parámetros necesarios, usando valores predeterminados para el resto
    const {
      receiverWalletAddress = "$ilp.interledger-test.dev/bob",
      amount = { value: "1.00", assetCode: "USD", assetScale: 2 },
    } = req.body;

    if (!receiverWalletAddress) {
      return res.status(400).json({
        status: "error",
        message: "Se requiere la dirección de la billetera receptora",
      });
    }

    logger.info(`Iniciando transferencia rápida a ${receiverWalletAddress}`);

    // Usamos la billetera configurada en las variables de entorno
    const result = await testService.initiateTestTransfer({
      receiverWalletAddress,
      amount,
      redirectUri: process.env.DEFAULT_REDIRECT_URI,
    });

    // Almacenamos los datos de la prueba
    req.app.locals.testTransfers = req.app.locals.testTransfers || {};
    req.app.locals.testTransfers[result.testId] = {
      continueUri: result.continueUri,
      continueToken: result.continueToken,
      senderWalletAddress: result.senderWalletAddress,
      receiverWalletAddress: result.receiverWalletAddress,
      amount: result.amount,
    };

    res.status(200).json({
      status: "success",
      data: {
        testId: result.testId,
        interactUrl: result.interactUrl,
        message:
          "Para autorizar la transferencia, abra esta URL en su navegador y luego complete la transferencia usando el endpoint /api/test/transfer/:testId/complete con el interactRef del callback",
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Página de callback para recibir el interactRef
 * @route GET /callback
 */
export const callbackPage = async (req, res) => {
  // Extraer interactRef de los query params
  const interactRef = req.query.interact_ref;

  if (!interactRef) {
    return res.send(`
      <html>
        <body>
          <h1>Error en el callback</h1>
          <p>No se recibió el parámetro interact_ref</p>
        </body>
      </html>
    `);
  }

  // Mostrar una página HTML con el interactRef
  res.send(`
    <html>
      <body>
        <h1>Autorización completada</h1>
        <p>El pago ha sido autorizado. Utilice el siguiente código para completar la transferencia:</p>
        <pre>${interactRef}</pre>
        <p>Envíe este código al endpoint:</p>
        <pre>POST /api/test/transfer/:testId/complete</pre>
        <p>Con el siguiente cuerpo:</p>
        <pre>
{
  "interactRef": "${interactRef}"
}
        </pre>
      </body>
    </html>
  `);
};

// Añadir en src/controllers/testController.js
export const checkWalletInfo = async (req, res, next) => {
  try {
    const walletAddress = process.env.WALLET_ADDRESS;

    if (!walletAddress) {
      return res.status(400).json({
        status: "error",
        message: "WALLET_ADDRESS no está configurado en el .env",
      });
    }

    logger.info(`Verificando información de wallet: ${walletAddress}`);

    // const openPaymentsService = req.app.locals.openPaymentsService;
    const walletInfo = await openPaymentsService.getWalletAddressInfo(
      walletAddress
    );

    logger.debug(
      `WALLET INFO: ${JSON.stringify(
        {
          walletAddress,
          walletInfo,
        },
        null,
        2
      )}`
    );

    res.status(200).json({
      status: "success",
      data: {
        walletAddress,
        walletInfo,
      },
    });
  } catch (error) {
    next(error);
  }
};
