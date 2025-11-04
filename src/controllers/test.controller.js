import openPaymentsService from "../services/open.payments.service.js";
import testService from "../services/test.service.js";
import transactionService from "../services/transaction.service.js";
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

/**
 * Prueba el modo de servicio (no interactivo)
 * @param {Object} req - Objeto de solicitud
 * @param {Object} res - Objeto de respuesta
 * @param {Function} next - Función next
 */
export const testServiceMode = async (req, res, next) => {
  try {
    const { senderWalletAddress, receiverWalletAddress, amount } = req.body;

    if (!senderWalletAddress || !receiverWalletAddress || !amount) {
      throw new AppError("Faltan datos requeridos para la prueba", 400);
    }

    // Procesar el objeto amount correctamente
    let amountObj;

    // Si amount es un string, asumimos que es el value directamente
    if (typeof amount === "string") {
      amountObj = {
        value: amount,
        assetCode: req.body.assetCode || "MXN",
        assetScale: req.body.assetScale || 2,
      };
    }
    // Si amount es un objeto, verificamos que tenga la estructura correcta
    else if (typeof amount === "object" && amount !== null) {
      amountObj = {
        value: amount.value || "0",
        assetCode: amount.assetCode || req.body.assetCode || "MXN",
        assetScale: amount.assetScale || req.body.assetScale || 2,
      };
    } else {
      throw new AppError("Formato de monto inválido", 400);
    }

    logger.debug(`Objeto de monto procesado: ${JSON.stringify(amountObj)}`);

    // 1. Iniciar transacción
    const transaction = await transactionService.initiateTransaction({
      senderWalletAddress,
      receiverWalletAddress,
      amount: amountObj,
      metadata: {
        description: "Prueba en modo servicio (no interactivo)",
      },
    });

    // 2. Intentar usar el modo de servicio
    try {
      const grantResult = await openPaymentsService.requestServiceModeGrant(
        senderWalletAddress,
        receiverWalletAddress
      );

      // Si llegamos aquí, el modo servicio funcionó
      res.json({
        status: "success",
        message: "Prueba en modo servicio exitosa",
        data: {
          transactionId: transaction.transactionId,
          grantId: grantResult.id,
          hasToken: !!grantResult.access_token?.value,
          note: "El servidor de autenticación permitió acceso sin interacción del usuario",
        },
      });
    } catch (grantError) {
      // El modo servicio no funcionó
      res.status(400).json({
        status: "error",
        message:
          "El modo servicio no está disponible para este servidor de autenticación",
        error: grantError.message,
        data: {
          transactionId: transaction.transactionId,
          note: "Este servidor requiere interacción del usuario, debes usar el flujo interactivo",
        },
      });
    }
  } catch (error) {
    logger.error(`Error en prueba de modo servicio: ${error.message}`);
    next(error);
  }
};

/**
 * Inicia un flujo de pago completo (solo para pruebas)
 * @param {Object} req - Objeto de solicitud
 * @param {Object} res - Objeto de respuesta
 * @param {Function} next - Función next
 */
export const startPaymentFlow = async (req, res, next) => {
  try {
    const { senderWalletAddress, receiverWalletAddress, amount } = req.body;

    if (!senderWalletAddress || !receiverWalletAddress || !amount) {
      throw new AppError("Faltan datos requeridos para la transacción", 400);
    }

    // 1. Iniciar transacción
    logger.info("Iniciando transacción de prueba");

    // Verificar el formato del monto y convertirlo al formato correcto
    let amountObj;

    // Si amount es un string, asumimos que es el value directamente
    if (typeof amount === "string") {
      amountObj = {
        value: amount,
        assetCode: req.body.assetCode || "MXN",
        assetScale: req.body.assetScale || 2,
      };
    }
    // Si amount es un objeto, verificamos que tenga la estructura correcta
    else if (typeof amount === "object" && amount !== null) {
      amountObj = {
        value: amount.value || "0",
        assetCode: amount.assetCode || req.body.assetCode || "MXN",
        assetScale: amount.assetScale || req.body.assetScale || 2,
      };
    } else {
      throw new AppError("Formato de monto inválido", 400);
    }

    logger.debug(`Objeto de monto procesado: ${JSON.stringify(amountObj)}`);

    const transaction = await transactionService.initiateTransaction({
      senderWalletAddress,
      receiverWalletAddress,
      amount: amountObj,
      metadata: {
        description: req.body.description || "Pago de prueba",
        externalRef: req.body.externalRef,
      },
    });

    // 2. Construir la URL de callback para incluir el transaction_id
    const baseCallbackUrl =
      process.env.DEFAULT_REDIRECT_URI ||
      "http://localhost:4001/authorize-callback";

    const callbackUrl = `${baseCallbackUrl}?transaction_id=${transaction.transactionId}`;

    // 3. Solicitar grant
    const grantResult = await transactionService.requestTransactionGrant(
      transaction.transactionId,
      { redirectUri: callbackUrl }
    );

    // 4. Devolver la información para pruebas
    res.json({
      status: "success",
      message: "Transacción iniciada exitosamente",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        // Incluir la URL de interacción para que el usuario pueda autorizar manualmente
        authorizationUrl: grantResult.grantRequest.interact?.redirect || null,
        callbackUrl: callbackUrl,
        note: "Para completar la prueba, navega a la URL de autorización en un navegador",
      },
    });
  } catch (error) {
    logger.error(`Error al iniciar flujo de prueba: ${error.message}`);
    next(error);
  }
};
