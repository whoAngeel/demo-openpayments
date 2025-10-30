import { AppError } from "../util/errorHandler.js";
import { logger } from "../util/logger.js";
import { convertPaymentPointerToUrl } from "../util/payment.pointer.js";
import openPaymentsService from "./open.payments.service.js";
import { v4 as uuidv4 } from "uuid";

class TestService {
  /**
   * Realiza una transferencia de prueba entre dos billeteras
   *
   * @param {Object} options - Opciones de la transferencia
   * @param {String} options.senderWalletAddress - Dirección de la billetera del remitente (opcional, usa la configurada por defecto)
   * @param {String} options.receiverWalletAddress - Dirección de la billetera del receptor
   * @param {Object} options.amount - Monto a transferir
   * @param {String} options.amount.value - Valor del monto
   * @param {String} options.amount.assetCode - Código de la moneda (default: 'USD')
   * @param {Number} options.amount.assetScale - Escala de la moneda (default: 2)
   * @param {String} options.redirectUri - URI de redirección para el flujo interactivo
   * @returns {Promise<Object>} - Objeto con la URL de interacción y el ID de transacción
   */
  async initiateTestTransfer(options) {
    try {
      // Valores por defecto
      const senderWalletAddressRaw =
        options.senderWalletAddress || process.env.WALLET_ADDRESS;
      const receiverWalletAddressRaw =
        options.receiverWalletAddress || "$ilp.interledger-test.dev/mochi";
      const amount = options.amount || {
        value: "1.00",
        assetCode: "USD",
        assetScale: 2,
      };
      const redirectUri =
        options.redirectUri || process.env.DEFAULT_REDIRECT_URI;

      if (!senderWalletAddressRaw) {
        throw new AppError(
          "No se ha especificado una dirección de billetera remitente",
          400
        );
      }

      try {
        var senderWalletAddress = convertPaymentPointerToUrl(
          senderWalletAddressRaw
        );
        var receiverWalletAddress = convertPaymentPointerToUrl(
          receiverWalletAddressRaw
        );
      } catch (error) {
        logger.error(
          `Error al convertir payment pointer a urls: ${error.message}`
        );
        throw new AppError(
          `Error al convertir payment pointer a urls: ${error.message}`,
          400
        );
      }

      logger.info(
        `Iniciando transferencia de prueba de ${senderWalletAddress} a ${receiverWalletAddress}`
      );

      // Generar un ID único para esta prueba
      const testId = uuidv4();

      // 1. Obtener información de la billetera del remitente
      logger.info("Obteniendo información de la billetera del remitente");
      const walletInfo = await openPaymentsService.getWalletAddressInfo(
        senderWalletAddress
      );

      if (!walletInfo.outgoingPayments) {
        logger.info(
          "Billetera sin outgoingPayments explícito, creando URL basada en resourceServer"
        );
        walletInfo.outgoingPayments = {
          url: `${walletInfo.resourceServer}/outgoing-payments`,
        };
      }

      // 2. Solicitar un Grant para pago saliente
      logger.info("Solicitando Grant para pago saliente");
      const grantRequest =
        await openPaymentsService.requestOutgoingPaymentGrant(
          senderWalletAddress,
          receiverWalletAddress,
          { redirectUri }
        );

      // 3. Devolver información necesaria para continuar el flujo
      return {
        testId,
        grantId: grantRequest.id,
        interactUrl: grantRequest.interact?.redirect,
        continueUri: grantRequest.continue?.uri,
        continueToken: grantRequest.continue?.access_token?.value,
        senderWalletAddress,
        receiverWalletAddress,
        amount,
      };
    } catch (error) {
      logger.error(`Error en transferencia de prueba: ${error.message}`);
      throw new AppError(
        `Error al iniciar transferencia de prueba: ${error.message}`,
        500
      );
    }
  }
  /**
   * Completa una transferencia de prueba después de la autorización interactiva
   *
   * @param {Object} options - Opciones para completar la transferencia
   * @param {String} options.continueUri - URI para continuar el Grant
   * @param {String} options.continueToken - Token para continuar el Grant
   * @param {String} options.interactRef - Referencia de interacción
   * @param {String} options.senderWalletAddress - Dirección de la billetera del remitente
   * @param {String} options.receiverWalletAddress - Dirección de la billetera del receptor
   * @param {Object} options.amount - Monto a transferir
   * @returns {Promise<Object>} - Resultado de la transferencia
   */
  async completeTestTransfer(options) {
    try {
      const {
        continueUri,
        continueToken,
        interactRef,
        senderWalletAddress,
        receiverWalletAddress,
        amount,
      } = options;

      if (!continueUri || !continueToken || !interactRef) {
        throw new AppError(
          "Faltan datos necesarios para completar la transferencia",
          400
        );
      }

      logger.info("Continuando el Grant después de autorización");

      // 1. Continuar el Grant con la referencia de interacción
      const finalizedGrant = await openPaymentsService.continueGrant(
        continueUri,
        continueToken,
        interactRef
      );

      logger.info(
        "Grant autorizado correctamente, obteniendo información de wallet"
      );

      // 2. Obtener la URL de pagos salientes
      const walletInfo = await openPaymentsService.getWalletAddressInfo(
        senderWalletAddress
      );

      logger.info("Creando pago saliente");

      // 3. Crear el pago saliente
      const payment = await openPaymentsService.createOutgoingPayment(
        walletInfo.outgoingPayments.url,
        finalizedGrant.access_token.value,
        receiverWalletAddress,
        amount,
        { description: "Transferencia de prueba Open Payments" }
      );

      logger.info(`Pago creado con éxito: ${payment.id}`);

      // 4. Verificar el estado del pago
      const paymentStatus = await openPaymentsService.getOutgoingPayment(
        payment.id,
        finalizedGrant.access_token.value
      );

      return {
        paymentId: payment.id,
        status: paymentStatus.status,
        sentAmount: paymentStatus.sentAmount,
        receivedAmount: paymentStatus.receivedAmount,
        completed: paymentStatus.completed,
      };
    } catch (error) {
      logger.error(
        `Error al completar transferencia de prueba: ${error.message}`
      );
      throw new AppError(
        `Error al completar transferencia: ${error.message}`,
        500
      );
    }
  }

  /**
   * Verifica el estado de un pago de prueba
   *
   * @param {Object} options - Opciones para verificar el pago
   * @param {String} options.paymentUrl - URL del pago a verificar
   * @param {String} options.accessToken - Token de acceso
   * @returns {Promise<Object>} - Estado actual del pago
   */
  async checkTestPayment(options) {
    try {
      const { paymentUrl, accessToken } = options;

      if (!paymentUrl || !accessToken) {
        throw new AppError(
          "Se requiere la URL del pago y el token de acceso",
          400
        );
      }

      logger.info(`Verificando estado del pago: ${paymentUrl}`);

      const paymentStatus = await openPaymentsService.getOutgoingPayment(
        paymentUrl,
        accessToken
      );

      return {
        paymentId: paymentStatus.id,
        status: paymentStatus.status,
        sentAmount: paymentStatus.sentAmount,
        receivedAmount: paymentStatus.receivedAmount,
        completed: paymentStatus.completed,
        failed: paymentStatus.failed,
        details: paymentStatus,
      };
    } catch (error) {
      logger.error(`Error al verificar estado del pago: ${error.message}`);
      throw new AppError(`Error al verificar estado: ${error.message}`, 500);
    }
  }
}

export default new TestService();
