import transactionService from "../services/transaction.service.js";
import { AppError } from "../util/errorHandler.js";
import { logger } from "../util/logger.js";

export const initiatePayment = async (req, resizeBy, next) => {
  try {
    const { senderWalletAddress, receiverWalletAddress, amount, metadata } =
      req.body;
    // validar datos requeridos (
    if (!senderWalletAddress || !receiverWalletAddress || !amount) {
      throw new AppError("Faltan datos requeridos para la transaccion", 400);
    }

    // logger.debug(`Datos del cuerpo ${JSON.stringify(req.body, null, 2)}`);

    // iniciar transaccion
    const transaction = await transactionService.initiateTransaction({
      senderWalletAddress,
      receiverWalletAddress,
      amount,
      metadata,
    });

    resizeBy.status(201).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        senderWalletAddress: transaction.senderWalletAddress,
        receiverWalletAddress: transaction.receiverWalletAddress,
        amount: transaction.amount,
        createdAt: transaction.createdAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Solicita un Grant para una transacción
 * @route POST /api/payments/:transactionId/grant
 */
export const requestPaymentGrant = async (req, res, next) => {
  try {
    const { transactionId } = req.params;
    const { redirectUri } = req.body;

    // Solicitar Grant para la transacción
    const { transaction, grantRequest } =
      await transactionService.requestTransactionGrant(transactionId, {
        redirectUri,
      });

    res.status(200).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        grant: {
          id: grantRequest.id,
          interactUrl: grantRequest.interact?.redirect,
          continueUri: grantRequest.continue?.uri,
        },
        message:
          "El usuario debe visitar la URL interactiva para autorizar el pago",
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Continúa un Grant después de la autorización interactiva
 * @route POST /api/payments/:transactionId/grant/continue
 */
export const continuePaymentGrant = async (req, res, next) => {
  try {
    const { transactionId } = req.params;
    const { interactRef } = req.body;

    if (!interactRef) {
      throw new AppError(
        "Se requiere la referencia de interacción (interactRef)",
        400
      );
    }

    // Continuar el Grant
    const { transaction, finalizedGrant } =
      await transactionService.continueTransactionGrant(
        transactionId,
        interactRef
      );

    res.status(200).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        message: "El Grant ha sido aprobado y está listo para crear el pago",
        nextStep:
          "Proceder a crear el pago saliente usando POST /api/payments/" +
          transaction.transactionId +
          "/execute",
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Ejecuta el pago de una transacción con Grant aprobado
 * @route POST /api/payments/:transactionId/execute
 */
export const executePayment = async (req, res, next) => {
  try {
    const { transactionId } = req.params;

    // Crear el pago saliente
    const { transaction, payment } =
      await transactionService.createOutgoingPayment(transactionId);

    res.status(200).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        payment: {
          id: payment.id,
          status: payment.status,
          sentAmount: payment.sentAmount,
          receivedAmount: payment.receivedAmount,
        },
        message:
          "El pago ha sido iniciado. Verifique el estado para confirmar la finalización.",
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Verifica el estado de un pago
 * @route GET /api/payments/:transactionId/status
 */
export const checkPaymentStatus = async (req, res, next) => {
  try {
    const { transactionId } = req.params;

    // Verificar estado del pago
    const { transaction, paymentStatus } =
      await transactionService.checkPaymentStatus(transactionId);

    res.status(200).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        payment: paymentStatus
          ? {
              id: paymentStatus.id,
              status: paymentStatus.status,
              sentAmount: paymentStatus.sentAmount,
              receivedAmount: paymentStatus.receivedAmount,
            }
          : null,
        error: transaction.error || null,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Obtiene el estado de una transacción
 * @route GET /api/payments/:transactionId
 */
export const getPaymentStatus = async (req, res, next) => {
  try {
    const { transactionId } = req.params;

    // Obtener estado de la transacción
    const { transaction } = await transactionService.getTransactionStatus(
      transactionId
    );

    res.status(200).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        senderWalletAddress: transaction.senderWalletAddress,
        receiverWalletAddress: transaction.receiverWalletAddress,
        amount: transaction.amount,
        outgoingPayment: transaction.outgoingPayment || null,
        error: transaction.error || null,
        createdAt: transaction.createdAt,
        updatedAt: transaction.updatedAt,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Revoca el token de acceso de una transacción
 * @route POST /api/payments/:transactionId/revoke
 */
export const revokePaymentToken = async (req, res, next) => {
  try {
    const { transactionId } = req.params;

    // Revocar el token
    const result = await transactionService.revokeTransactionToken(
      transactionId
    );

    res.status(200).json({
      status: "success",
      data: {
        transactionId,
        tokenRevoked: result.success,
        message: "El token de acceso ha sido revocado correctamente",
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Inicia el flujo completo de pago P2P NFC
 * Esta es una API especial que procesa el "tap" NFC y comienza el proceso completo
 * @route POST /api/payments/nfc-tap
 */
export const processNfcTap = async (req, res, next) => {
  try {
    const {
      senderWalletAddress,
      receiverWalletAddress,
      amount,
      metadata,
      redirectUri,
    } = req.body;

    logger.info(
      `Procesando tap NFC para pago de ${senderWalletAddress} a ${receiverWalletAddress}`
    );

    // 1. Iniciar la transacción
    const transaction = await transactionService.initiateTransaction({
      senderWalletAddress,
      receiverWalletAddress,
      amount,
      metadata,
    });

    // 2. Solicitar Grant para la transacción
    const { grantRequest } = await transactionService.requestTransactionGrant(
      transaction.transactionId,
      { redirectUri }
    );

    res.status(201).json({
      status: "success",
      data: {
        transactionId: transaction.transactionId,
        status: transaction.status,
        interactUrl: grantRequest.interact?.redirect,
        message:
          "El usuario debe visitar la URL interactiva para autorizar el pago",
      },
    });
  } catch (error) {
    next(error);
  }
};
