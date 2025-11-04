import {
  createAuthenticatedClient,
  createUnauthenticatedClient,
} from "@interledger/open-payments";
import { fileURLToPath } from "url";
import { logger } from "../util/logger.js";
import { AppError } from "../util/errorHandler.js";
import path from "path";
import fs from "fs/promises";
import { v4 } from "uuid";
import { convertPaymentPointerToUrl } from "../util/payment.pointer.js";
import { json } from "stream/consumers";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
class OpenPaymentsService {
  #authenticatedClient = null;
  #unauthenticatedClient = null;

  constructor() {
    this.initializeUnauthenticatedClient();
  }

  /**
   * Inicializa el cliente no autenticado para Open Payments
   * Este cliente permite acceder a recursos públicos sin autenticación
   */

  async initializeUnauthenticatedClient() {
    try {
      this.#unauthenticatedClient = await createUnauthenticatedClient({
        requestTimeoutMs: 10000,
      });
      logger.info("Cliente Open Payments no autenticado inicializado");
    } catch (error) {
      logger.error(
        `Error al inicializar cliente no autenticado: ${error.message}`
      );
      throw new AppError(
        `Error al inicializar cliente no autenticado: ${error.message}`,
        500
      );
    }
  }

  /**
   * Inicializa el clietne autenticado para open payments
   */

  async initializeAuthenticatedClient() {
    try {
      if (!process.env.WALLET_ADDRESS) {
        throw new Error(
          "WALLET ADDRESS no configurado en las variables de entorno"
        );
      }

      if (!process.env.KEY_ID) {
        throw new Error("KEY ID no configurado en las variables de entorno");
      }

      if (this.#authenticatedClient) {
        return this.#authenticatedClient;
      }

      let privateKey;
      const keyPath =
        process.env.PRIVATE_KEY_PATH ||
        path.join(__dirname, "..", "..", "private.key");

      try {
        privateKey = await fs.readFile(keyPath, "utf-8");
      } catch (err) {
        logger.error(`Error al leer clave privada ${err.message}`);
        throw new Error(`No se pudo leer la clave privada desde: ${keyPath}`);
      }

      const walletAddressUrl = convertPaymentPointerToUrl(
        process.env.WALLET_ADDRESS
      );

      this.#authenticatedClient = await createAuthenticatedClient({
        walletAddressUrl,
        keyId: process.env.KEY_ID,
        privateKey,
      });

      logger.info(
        "Cliente open payments autenticado inicializado correctamente"
      );
      return this.#authenticatedClient;
    } catch (error) {
      logger.error(
        `Error al inicializar cliente autenticado: ${error.message}`
      );
      throw new AppError(
        `Error al inicializar cliente autenticado: ${error.message}`,
        500
      );
    }
  }

  /**
   * Obtiene información de una dirección de wallet
   * @param {String} walletAddress - URL de la dirección de wallet
   * @returns {Promise<Object>} - Información de la wallet
   */
  async getWalletAddressInfo(walletAddress) {
    try {
      if (!this.#unauthenticatedClient) {
        await this.initializeUnauthenticatedClient();
      }

      if (!this.#authenticatedClient) {
        await this.initializeAuthenticatedClient();
      }

      const walletAddressUrl = convertPaymentPointerToUrl(walletAddress);

      logger.info(`Obteniendo informacion de wallet de: ${walletAddressUrl}`);
      const walletInfo = await this.#authenticatedClient.walletAddress.get({
        url: walletAddressUrl,
      });
      // const walletInfo = await this.#unauthenticatedClient.walletAddress.get({
      // url: walletAddressUrl,
      // });

      // logger.debug(
      //   `${walletAddressUrl}: ${JSON.stringify(walletInfo, null, 2)}`
      // );

      return walletInfo;
    } catch (error) {
      logger.error(
        `Error al obtener informacion de la wallet: ${error.message}`
      );
      throw new AppError(
        `Error al obtener informacion de la wallet: ${error.message}`,
        500
      );
    }
  }

  /**
   * Solicita un Grant para crear un pago saliente
   * @param {String} senderWalletAddress - Dirección de wallet del remitente
   * @param {String} receiverWalletAddress - Dirección de wallet del receptor
   * @param {Object} redirectInfo - Información para redireccionar al usuario (opcional)
   * @returns {Promise<Object>} - Respuesta del Grant
   */
  async requestOutgoingPaymentGrant(
    senderWalletAddress,
    receiverWalletAddress,
    redirectInfo = {}
  ) {
    try {
      const client = await this.initializeAuthenticatedClient();

      const senderUrl = convertPaymentPointerToUrl(senderWalletAddress);
      const receiverUrl = convertPaymentPointerToUrl(receiverWalletAddress);

      // Obtenemos la información de la billetera del remitente
      const walletInfo = await this.getWalletAddressInfo(senderUrl);

      // Verificar que la información sea correcta
      logger.debug(`Wallet Info: ${JSON.stringify(walletInfo, null, 2)}`);

      if (!walletInfo.outgoingPayments) {
        logger.info("Billetera sin outgoingPayments explícito, creando url");
        walletInfo.outgoingPayments = {
          url: `${walletInfo.resourceServer}/outgoing-payments`,
        };
      }

      // Crear identificadores únicos
      const nonce = v4();
      const clientNonce = v4();

      // Construir la información de redirección
      const redirectUri =
        redirectInfo.redirectUri || process.env.DEFAULT_REDIRECT_URI;

      const baseRedirectUri =
        redirectInfo.redirectUri || process.env.DEFAULT_REDIRECT_URI;
      if (!baseRedirectUri) {
        throw new AppError(
          "No se ha configurado una URI de redirección (DEFAULT_REDIRECT_URI)",
          400
        );
      }

      logger.debug(`Requesting grant with redirect URI: ${baseRedirectUri}`);

      const interactObject = {
        start: {
          redirect: redirectUri,
        },
        finish: {
          method: "redirect",
        },
      };

      // Solicitar el grant
      const grantRequest = await client.grant.request({
        url: walletInfo.authServer,
        access: [
          {
            type: "outgoing-payment",
            actions: ["create", "read"],
            identifier: walletInfo.outgoingPayments
              ? walletInfo.outgoingPayments.url
              : `${walletInfo.resourceServer}/outgoing-payments`,
          },
        ],
        interactive: true, // Indicar que es una solicitud interactiva
        interact: interactObject, // Incluir objeto interact correctamente formateado
        client: senderUrl,
        nonce,
        clientNonce,
      });

      // Imprimir la respuesta completa para depurar
      logger.debug(`Grant response: ${JSON.stringify(grantRequest, null, 2)}`);

      logger.info(`Grant solicitado correctamente ${grantRequest.id}`);
      return grantRequest;
    } catch (error) {
      logger.error(
        `Error al solicitar grant para pago saliente: ${error.message} ` +
          (error.stack ? `\nStack: ${error.stack}` : "")
      );
      throw new AppError(
        `Error al solicitar permiso para pago: ${error.message} `,
        500
      );
    }
  }

  /**
   * Continúa el flujo de Grant después de la autorización interactiva
   * @param {String} continueUri - URI para continuar el Grant
   * @param {String} continueToken - Token para continuar el Grant
   * @param {String} interactRef - Referencia de interacción obtenida en la redirección
   * @returns {Promise<Object>} - Grant finalizado
   */
  async continueGrant(continueUri, continueToken, interactRef) {
    try {
      const client = await this.initializeAuthenticatedClient();

      // Continuar el Grant con la referencia de interacción
      const finalizedGrant = await client.grant.continue(
        {
          url: continueUri,
          accessToken: continueToken,
        },
        {
          interact_ref: interactRef,
        }
      );

      logger.info(`Grant finalizado correctamente: ${finalizedGrant.id}`);

      return finalizedGrant;
    } catch (error) {
      logger.error(`Error al continuar el grant: ${error.message}`);
      throw new AppError(
        `Error al continuar el proceso de autorización: ${error.message}`,
        500
      );
    }
  }
  /**
   * Crea un pago saliente
   * @param {String} outgoingPaymentsUrl - URL del endpoint de pagos salientes
   * @param {String} accessToken - Token de acceso obtenido del Grant
   * @param {String} receiverWalletAddress - URL o payment pointer del receptor
   * @param {Object} amount - Detalles del monto
   * @param {Object} metadata - Metadatos opcionales del pago
   * @returns {Promise<Object>} - Detalles del pago creado
   */
  async createOutgoingPayment(
    outgoingPaymentsUrl,
    accessToken,
    receiverWalletAddress,
    amount,
    metadata = {}
  ) {
    try {
      const client = await this.initializeAuthenticatedClient();

      // Convertir receiverWalletAddress a URL si es necesario
      const receiverUrl = convertPaymentPointerToUrl(receiverWalletAddress);

      // Verificar si la URL del endpoint de pagos salientes está vacía o undefined
      if (!outgoingPaymentsUrl) {
        logger.warn(
          "URL de outgoingPayments no proporcionada, intentando obtenerla de wallet info"
        );

        // Obtener información de la billetera del remitente para construir la URL
        const senderWalletUrl = process.env.WALLET_ADDRESS;
        if (!senderWalletUrl) {
          throw new AppError(
            "No se puede determinar la URL de pagos salientes y no hay WALLET_ADDRESS configurada",
            500
          );
        }

        const walletInfo = await this.getWalletAddressInfo(senderWalletUrl);

        if (walletInfo.outgoingPayments) {
          outgoingPaymentsUrl = walletInfo.outgoingPayments.url;
        } else if (walletInfo.resourceServer) {
          // Construir URL basada en resourceServer si no hay outgoingPayments
          outgoingPaymentsUrl = `${walletInfo.resourceServer}/outgoing-payments`;
          logger.info(
            `URL de outgoingPayments construida: ${outgoingPaymentsUrl}`
          );
        } else {
          throw new AppError(
            "No se pudo determinar la URL de pagos salientes desde la información de wallet",
            500
          );
        }
      }

      // Crear el pago saliente
      const payment = await client.outgoingPayment.create({
        url: outgoingPaymentsUrl,
        accessToken,
        data: {
          walletAddress: receiverUrl,
          // Si hay un quote, usar esa info en vez del monto
          ...(!metadata.quoteId
            ? {
                debitAmount: {
                  value: amount.value,
                  assetCode: amount.assetCode || "USD",
                  assetScale: amount.assetScale || 2,
                },
              }
            : {}),
          // Si hay un quoteId, lo incluimos
          ...(metadata.quoteId ? { quoteId: metadata.quoteId } : {}),
          // Metadatos adicionales
          metadata: {
            description: metadata.description || "Pago P2P via NFC",
            externalRef: metadata.externalRef || uuidv4(),
          },
        },
      });

      logger.info(`Pago saliente creado correctamente: ${payment.id}`);

      return payment;
    } catch (error) {
      logger.error(`Error al crear pago saliente: ${error.message}`);
      throw new AppError(`Error al crear el pago: ${error.message}`, 500);
    }
  }

  /**
   * Obtiene información de un pago saliente
   * @param {String} outgoingPaymentUrl - URL del pago saliente
   * @param {String} accessToken - Token de acceso
   * @returns {Promise<Object>} - Información del pago
   */
  async getOutgoingPayment(outgoingPaymentUrl, accessToken) {
    try {
      const client = await this.initializeAuthenticatedClient();

      // Consultar el pago saliente
      const payment = await client.outgoingPayment.get({
        url: outgoingPaymentUrl,
        accessToken,
      });

      logger.info(`Información de pago obtenida: ${payment.id}`);

      return payment;
    } catch (error) {
      logger.error(`Error al obtener información de pago: ${error.message}`);
      throw new AppError(
        `Error al consultar el estado del pago: ${error.message}`,
        500
      );
    }
  }

  /**
   * Revoca un token de acceso
   * @param {String} tokenUrl - URL del token a revocar
   * @param {String} accessToken - Token de acceso
   * @returns {Promise<Object>} - Resultado de la revocación
   */
  async revokeToken(tokenUrl, accessToken) {
    try {
      const client = await this.initializeAuthenticatedClient();

      await client.token.revoke({
        url: tokenUrl,
        accessToken,
      });

      logger.info(`Token revocado correctamente: ${tokenUrl}`);

      return { success: true };
    } catch (error) {
      logger.error(`Error al revocar token: ${error.message}`);
      throw new AppError(`Error al revocar el token: ${error.message}`, 500);
    }
  }

  /**
   * Solicita un Grant para crear un pago saliente en modo "service"
   * (Sin interacción del usuario, solo para pruebas o cuando tienes
   * control total sobre el servidor de autenticación)
   *
   * @param {String} senderWalletAddress - Dirección de wallet del remitente
   * @param {String} receiverWalletAddress - Dirección de wallet del receptor
   * @returns {Promise<Object>} - Respuesta del Grant
   */
  async requestServiceModeGrant(senderWalletAddress, receiverWalletAddress) {
    try {
      const client = await this.initializeAuthenticatedClient();

      const senderUrl = convertPaymentPointerToUrl(senderWalletAddress);
      const receiverUrl = convertPaymentPointerToUrl(receiverWalletAddress);

      // Obtener información de la billetera del remitente
      const walletInfo = await this.getWalletAddressInfo(senderUrl);
      logger.debug(`Wallet Info: ${JSON.stringify(walletInfo, null, 2)}`);

      if (!walletInfo.outgoingPayments) {
        logger.info("Billetera sin outgoingPayments explícito, creando url");
        walletInfo.outgoingPayments = {
          url: `${walletInfo.resourceServer}/outgoing-payments`,
        };
      }

      // Crear identificadores únicos
      const nonce = v4();
      const clientNonce = v4();

      // IMPORTANTE: Para el modo service, NO incluimos el campo 'interactive'
      const grantRequest = await client.grant.request({
        url: walletInfo.authServer,
        access: [
          {
            type: "outgoing-payment",
            actions: ["create", "read"],
            identifier: walletInfo.outgoingPayments
              ? walletInfo.outgoingPayments.url
              : `${walletInfo.resourceServer}/outgoing-payments`,
          },
        ],
        // No incluimos el campo 'interactive' para intentar un grant no interactivo
        client: senderUrl,
        nonce,
        clientNonce,
      });

      logger.debug(`Grant response: ${JSON.stringify(grantRequest, null, 2)}`);

      // Verificar si el grant fue otorgado directamente sin interacción
      if (grantRequest.access_token && grantRequest.access_token.value) {
        logger.info(
          `Grant en modo servicio otorgado correctamente: ${grantRequest.id}`
        );
        return grantRequest;
      } else if (grantRequest.continue) {
        // Si hay un continue, intentamos continuar sin interact_ref
        // (esto funciona solo en algunos servidores de auth en modo prueba)
        try {
          const finalizedGrant = await client.grant.continue(
            {
              url: grantRequest.continue.uri,
              accessToken: grantRequest.continue.access_token?.value,
            },
            {}
          );

          logger.info(
            `Grant continuado en modo servicio: ${finalizedGrant.id}`
          );
          return finalizedGrant;
        } catch (continueError) {
          logger.error(
            `Error al continuar grant en modo servicio: ${continueError.message}`
          );
          throw new Error(
            `El grant requiere interacción del usuario y no estamos en modo servicio: ${continueError.message}`
          );
        }
      } else {
        throw new Error(
          "El grant requiere interacción del usuario y no estamos en modo servicio"
        );
      }
    } catch (error) {
      logger.error(
        `Error al solicitar grant para pago saliente en modo servicio: ${error.message}`
      );
      throw new AppError(
        `Error al solicitar permiso para pago: ${error.message}`,
        500
      );
    }
  }
}

export default new OpenPaymentsService();
