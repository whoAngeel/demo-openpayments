import { v4 as uuidv4 } from "uuid";
import { logger } from "../util/logger.js";
import Transaction from "../models/transaction.js";
import { AppError } from "../util/errorHandler.js";
import openPaymentsService from "./open.payments.service.js";

class TransactionService {
  /**
   *Inicia una nueva transaccion de pago
   * @param {Object} data
   * @returns {Promise<Object>} transaccion creada
   */
  async initiateTransaction(data) {
    try {
      logger.info(
        `Iniciando nueva transaccion de ${data.senderWalletAddress} a ${data.receiverWalletAddress}`
      );
      // Validar datos requeridos
      if (!data.senderWalletAddress) {
        throw new AppError(
          "Se requiere la dirección de wallet del remitente",
          400
        );
      }

      if (!data.receiverWalletAddress) {
        throw new AppError(
          "Se requiere la dirección de wallet del receptor",
          400
        );
      }
      // logger.debug(`data: ${JSON.stringify(data, null, 3)}`);
      if (!data.amount || !data.amount.value) {
        throw new AppError("Se requiere el monto del pago", 400);
      }

      // crear un id unico para la transaccion
      const transactionId = uuidv4();

      // crear registro en la base de datos
      const transaction = await Transaction.create({
        transactionId,
        senderWalletAddress: data.senderWalletAddress,
        receiverWalletAddresss: data.receiverWalletAddress,
        amount: {
          value: data.amount.value,
          assetCode: data.amount.assetCode || "MX",
          assetScale: data.amount.assetScale || 2,
        },
        metadata: {
          description: data.metadata?.description || "Pago P2P",
          externalRef: data.metadata?.externalRef || uuidv4(),
        },
        status: "CREATED",
      });

      logger.info(`Transaccion creada con ID: ${transactionId}`);
      return transaction;
    } catch (error) {
      logger.error(`Error al iniciar transacción: ${error.message}`);
      throw new AppError(
        `Error al iniciar la transacción: ${error.message}`,
        500
      );
    }
  }

  /**
   * Solicita un Grant para una transacción
   * @param {String} transactionId - ID de la transacción
   * @param {Object} redirectInfo - Información para redireccionar al usuario
   * @returns {Promise<Object>} - Transacción actualizada con datos del Grant
   */
  async requestTransactionGrant(transactionId, redirectInfo = {}) {
    try {
      logger.info(`Solicitando grant para transaccion: ${transactionId}`);

      // Buscar la transacción
      const transaction = await Transaction.findOne({ transactionId });
      if (!transaction) {
        throw new AppError("Transaccion no encontrada", 404);
      }

      // Verificar que la transacción esté en estado creada
      if (transaction.status !== "CREATED") {
        throw new AppError(
          `No se puede solicitar grant para una transaccion en estado ${transaction.status}`,
          400
        );
      }

      // Construir la URL de callback para incluir el transaction_id
      const baseRedirectUri =
        redirectInfo.redirectUri || process.env.DEFAULT_REDIRECT_URI;
      if (!baseRedirectUri) {
        throw new AppError(
          "No se ha configurado una URI de redirección (DEFAULT_REDIRECT_URI)",
          400
        );
      }

      // Añadir el transaction_id como parámetro de consulta
      const redirectUri = `${baseRedirectUri}?transaction_id=${transaction.transactionId}`;

      // Solicitar el grant con la información de redirección actualizada
      const grantResult = await openPaymentsService.requestOutgoingPaymentGrant(
        transaction.senderWalletAddress,
        transaction.receiverWalletAddresss,
        { redirectUri }
      );

      logger.debug(
        `GRANT REQUEST COMPLETO: ${JSON.stringify(grantResult, null, 2)}`
      );

      // Crear un objeto grant con los datos disponibles (no asumir estructura)
      const grantData = {
        id: grantResult.id,
      };

      // Agregar las propiedades si existen
      if (grantResult.interact && grantResult.interact.redirect) {
        grantData.interactUrl = grantResult.interact.redirect;
      }

      if (grantResult.continue) {
        grantData.continueUri = grantResult.continue.uri;

        // Solo agregar el token si está disponible
        if (
          grantResult.continue.access_token &&
          grantResult.continue.access_token.value
        ) {
          grantData.continueToken = grantResult.continue.access_token.value;
        }
      }

      // Actualizar la transacción con la información del grant
      transaction.grant = grantData;
      transaction.status = "GRANT_REQUESTED";
      await transaction.save();

      logger.info(
        `Grant solicitado para transaccion ${transactionId}: ${grantResult.id}`
      );

      return {
        transaction,
        grantRequest: grantResult,
      };
    } catch (error) {
      logger.error(
        `Error al solicitar grant para transacción ${transactionId}: ${error.message}`
      );

      // Actualizar la transacción con el error si existe
      try {
        const transaction = await Transaction.findOne({ transactionId });
        if (transaction) {
          transaction.status = "PAYMENT_FAILED";
          transaction.error = {
            code: "GRANT_REQUEST_FAILED",
            message: error.message,
          };
          await transaction.save();
        }
      } catch (dbError) {
        logger.error(
          `Error adicional al actualizar estado de transaccion: ${dbError.message}`
        );
      }

      throw new AppError(
        `Error al solicitar permiso para la transaccion: ${error.message}`,
        500
      );
    }
  }
  /**
   * Continúa el proceso de Grant después de la autorización interactiva
   * @param {String} transactionId - ID de la transacción
   * @param {String} interactRef - Referencia de interacción obtenida en la redirección
   * @returns {Promise<Object>} - Transacción actualizada
   */
  async continueTransactionGrant(transactionId, interactRef) {
    try {
      logger.info(`Continuando Grant para transaccion: ${transactionId}`);
      // buscar la transaccion
      const transaction = await Transaction.findOne({ transactionId });
      if (!transaction) {
        throw new AppError("Transaccion no encontrada", 404);
      }

      // verificar que la tranasaccion tenga un grant solicitado
      if (transaction.status !== "GRANT_REQUESTED") {
        throw new AppError(
          `No se puede continuar el grant para una transaccion con estado: ${transaction.status}`,
          500
        );
      }
      if (
        !transaction.grant ||
        !transaction.grant.continueUri ||
        !transaction.grant.continueToken
      ) {
        throw new AppError(
          "La transaccion no tiene la informacion de grant necesaria",
          400
        );
      }

      const finalizedGrant = await openPaymentsService.continueGrant(
        transaction.grant.continueUri,
        transaction.grant.continueToken,
        interactRef
      );

      // Actualizar la transacción
      transaction.status = "GRANT_APPROVED";
      transaction.context = {
        ...transaction.context,
        finalizedGrant: {
          id: finalizedGrant.id,
          accessToken: finalizedGrant.access_token?.value,
          accessTokenManagement: finalizedGrant.access_token?.manage,
        },
      };

      await transaction.save();

      logger.info(`Grant continuado para transacción ${transactionId}`);

      return { transaction, finalizedGrant };
    } catch (error) {
      logger.error(
        `Error al continuar grant para transaccion: ${transactionId} => ${error.message}`
      );

      try {
        const transaction = await Transaction.findOne({ transactionId });
        if (transaction) {
          transaction.status = "PAYMENT_FAILED";
          transaction.error = {
            code: "GRANT_CONTINUATION_FAILED",
            message: error.message,
          };
          await transaction.save();
        }
      } catch (dbError) {
        logger.error(
          `Error adicional al actualizar estado de transacción: ${dbError.message}`
        );
      }
      throw new AppError(
        `Error al continuar el proceso de autorización: ${error.message}`,
        500
      );
    }
  }

  /**
   * Crea un pago saliente para la transacción
   * @param {String} transactionId - ID de la transacción
   * @returns {Promise<Object>} - Transacción actualizada
   */
  async createOutgoingPayment(transactionId) {
    try {
      logger.info(`Creando pago saliente para transaccion: ${transactionId}`);

      const transaction = await Transaction.findOne({ transactionId });
      if (!transaction) {
        throw new AppError("Transaccion no encontrada", 500);
      }

      // verificar que la transacion tenga un grant aprobado
      if (transaction.status !== "GRANT_APPROVED") {
        throw new AppError(
          `No se puede crear un pago para una transaccion en estado ${transaction.status}`,
          400
        );
      }

      const finalizeGrant = transaction.context?.finalizeGrant;
      if (!finalizeGrant || !finalizeGrant.accessToken) {
        throw new AppError(
          "La transaccion no tiene la informacion del token de accesso necesaria",
          400
        );
      }

      // obtener informacion de la wallet del remitente para tener la url de pago saliente
      const senderWalletInfo = await openPaymentsService.getWalletAddressInfo(
        transaction.senderWalletAddress
      );

      if (
        !senderWalletInfo.outgoingPayments ||
        !senderWalletInfo.outgoingPayments.url
      ) {
        throw new AppError(
          "La wallet del remitente no soporta pagos salientes",
          400
        );
      }

      // crear el pago saliente
      const payment = await openPaymentsService.createOutgoingPayment(
        senderWalletInfo.outgoingPayments.url,
        finalizeGrant.accessToken,
        transaction.receiverWalletAddresss,
        transaction.amount,
        transaction.metadata
      );

      // actualizar transaccion con la informacion del pago
      transaction.status = "PAYMENT_INITIATED";
      transaction.outgoingPayment = {
        id: payment.id,
        url: payment.id,
      };

      await transaction.save();

      logger.info(
        `PAGO saliente creado para transaccion ${transactionId}: ${payment.id}`
      );
      return { transaction, payment };
    } catch (error) {
      logger.error(
        `Error al crear pago saliente para transacción ${transactionId}: ${error.message}`
      );

      // Actualizar transacción con el error
      try {
        const transaction = await Transaction.findOne({ transactionId });
        if (transaction) {
          transaction.status = "PAYMENT_FAILED";
          transaction.error = {
            code: "OUTGOING_PAYMENT_CREATION_FAILED",
            message: error.message,
          };
          await transaction.save();
        }
      } catch (dbError) {
        logger.error(
          `Error adicional al actualizar estado de transacción: ${dbError.message}`
        );
      }

      throw new AppError(
        `Error al crear el pago saliente: ${error.message}`,
        500
      );
    }
  }

  /**
   * Verifica el estado de un pago saliente
   * @param {String} transactionId - ID de la transacción
   * @returns {Promise<Object>} - Estado actualizado de la transacción
   */

  async checkPaymentStatus(transactionId) {
    try {
      logger.info(
        `Verificando estado de pago para transaccion ${transactionId}`
      );

      // Buscar la transacción
      const transaction = await Transaction.findOne({ transactionId });
      if (!transaction) {
        throw new AppError("Transacción no encontrada", 404);
      }

      // Verificar que la transacción tenga un pago iniciado
      if (
        transaction.status !== "PAYMENT_INITIATED" &&
        transaction.status !== "PAYMENT_PROCESSING"
      ) {
        throw new AppError(
          `No se puede verificar el estado de una transacción en estado ${transaction.status}`,
          400
        );
      }

      if (!transaction.outgoingPayment || !transaction.outgoingPayment.url) {
        throw new AppError(
          "La transacción no tiene un pago saliente asociado",
          400
        );
      }

      const finalizedGrant = transaction.context?.finalizedGrant;
      if (!finalizedGrant || !finalizedGrant.accessToken) {
        throw new AppError(
          "La transacción no tiene la información de token de acceso necesaria",
          400
        );
      }

      // consultar estado del pago
      const paymentStatus = await openPaymentsService.getOutgoingPayment(
        transaction.outgoingPayment.url,
        finalizedGrant.accessToken
      );

      // actualizar estado de transaccion segun el pago
      if (paymentStatus.status === "COMPLETED") {
        transaction.status = "PAYMENT_COMPLETED";
      } else if (paymentStatus.status === "FAILED") {
        transaction.status = "PAYMENT_FAILED";
        transaction.error = {
          code: "PAYMENT_PROCESSING_FAILED",
          message: "El pago ha fallado durante el procesamiento",
          details: paymentStatus.failure,
        };
      } else {
        transaction.status = "PAYMENT_PROCESSING";
      }

      await transaction.save();

      logger.info(
        `Estado de pago verificado para transaccion ${transactionId}: ${transaction.status} `
      );

      return { transaction, paymentStatus };
    } catch (error) {
      logger.error(
        `Error al verificar estado de pago para transaccion: ${transactionId}: ${error.message}`
      );

      throw new AppError(
        `Erro ral verificar el estado del pago: ${error.message}`,
        500
      );
    }
  }
  /**
   * Obtiene el estado actual de una transacción
   * @param {String} transactionId - ID de la transacción
   * @returns {Promise<Object>} - Transacción
   */
  async getTransactionStatus(transactionId) {
    try {
      logger.info(`Obteniendo estado de transacción ${transactionId}`);

      // Buscar la transacción
      const transaction = await Transaction.findOne({ transactionId });
      if (!transaction) {
        throw new AppError("Transacción no encontrada", 404);
      }

      // Si la transacción tiene un pago iniciado o en procesamiento, verificamos su estado actualizado
      if (
        transaction.status === "PAYMENT_INITIATED" ||
        transaction.status === "PAYMENT_PROCESSING"
      ) {
        // Intentamos actualizar el estado, pero si falla continuamos con el último estado conocido
        try {
          return await this.checkPaymentStatus(transactionId);
        } catch (error) {
          logger.warn(
            `No se pudo actualizar el estado del pago: ${error.message}. Retornando último estado conocido.`
          );
        }
      }

      return { transaction };
    } catch (error) {
      logger.error(`Error al obtener estado de transacción: ${error.message}`);
      throw new AppError(
        `Error al consultar el estado de la transacción: ${error.message}`,
        500
      );
    }
  }

  /**
   * Revoca el token de acceso de una transacción
   * @param {String} transactionId - ID de la transacción
   * @returns {Promise<Object>} - Resultado de la revocación
   */
  async revokeTransactionToken(transactionId) {
    try {
      logger.info(
        `Revocando token de acceso para transacción ${transactionId}`
      );

      // Buscar la transacción
      const transaction = await Transaction.findOne({ transactionId });
      if (!transaction) {
        throw new AppError("Transacción no encontrada", 404);
      }

      const finalizedGrant = transaction.context?.finalizedGrant;
      if (
        !finalizedGrant ||
        !finalizedGrant.accessToken ||
        !finalizedGrant.accessTokenManagement
      ) {
        throw new AppError(
          "La transacción no tiene la información de token de acceso necesaria para revocación",
          400
        );
      }

      // Revocar el token
      await openPaymentsService.revokeToken(
        finalizedGrant.accessTokenManagement,
        finalizedGrant.accessToken
      );

      // Actualizar la transacción
      transaction.context = {
        ...transaction.context,
        tokenRevoked: true,
      };

      await transaction.save();

      logger.info(`Token revocado para transacción ${transactionId}`);

      return { success: true };
    } catch (error) {
      logger.error(
        `Error al revocar token para transacción ${transactionId}: ${error.message}`
      );
      throw new AppError(
        `Error al revocar el token de acceso: ${error.message}`,
        500
      );
    }
  }
}

export default new TransactionService();
