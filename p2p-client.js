import {
  createAuthenticatedClient,
  isFinalizedGrant,
  isPendingGrant,
} from "@interledger/open-payments";
import dotenv from "dotenv";
// import { createInterface } from "readline";
const { createInterface } = await import("readline");
import { Readline } from "readline/promises";
import { receiveMessageOnPort } from "worker_threads";

dotenv.config();

const config = {
  wallet: "https://ilp.interledger-test.dev/angeel",
  privateKey: process.env.PRIVATE_KEY_PATH,
  keyId: process.env.KEY_ID,
};

async function runClient() {
  try {
    const client = await createAuthenticatedClient({
      walletAddressUrl: config.wallet,
      privateKey: config.privateKey,
      keyId: config.keyId,
    });
    console.log(`${config.wallet}`);
    const senderWalletAddress = await client.walletAddress.get({
      url: config.wallet,
    });

    const recipientWalletAddress = await client.walletAddress.get({
      url: "https://ilp.interledger-test.dev/ronaldoelguapo",
    });

    console.log(`${JSON.stringify(senderWalletAddress, null, 2)}`);
    console.log(`${JSON.stringify(recipientWalletAddress, null, 2)}`);

    // crear pago entrante
    const incomingPaymentGrant = await client.grant.request(
      {
        url: recipientWalletAddress.authServer,
      },
      {
        access_token: {
          access: [
            {
              type: "incoming-payment",
              actions: ["create"],
            },
          ],
        },
      }
    );

    console.log(
      `INCOMING GRANT: ${JSON.stringify(incomingPaymentGrant, null, 2)}`
    );

    // // solicitar creacion de recurso de pago
    const incomingPayment = await client.incomingPayment.create(
      {
        url: recipientWalletAddress.resourceServer,
        accessToken: incomingPaymentGrant.access_token.value,
      },
      {
        walletAddress: recipientWalletAddress.id,
        incomingAmount: {
          assetCode: recipientWalletAddress.assetCode,
          assetScale: recipientWalletAddress.assetScale,
          value: "10000",
        },
      }
    );

    console.log(`PAYMENT: ${JSON.stringify(incomingPayment, null, 2)}`);

    // crear cotizacion
    const quoteGrant = await client.grant.request(
      {
        url: senderWalletAddress.authServer,
      },
      {
        access_token: {
          access: [
            {
              type: "quote",
              actions: ["create"],
            },
          ],
        },
      }
    );

    if (!isFinalizedGrant(quoteGrant)) {
      throw new Error("Se espera que finelice la concesion");
    }

    console.log({ quoteGrant });

    const quote = await client.quote.create(
      {
        url: recipientWalletAddress.resourceServer,
        accessToken: quoteGrant.access_token.value,
      },
      {
        walletAddress: senderWalletAddress.id,
        receiver: incomingPayment.id,
        method: "ilp",
      }
    );

    console.log({ quote });

    const outgoingPaymentGrant = await client.grant.request(
      {
        url: senderWalletAddress.authServer,
      },
      {
        access_token: {
          access: [
            {
              type: "outgoing-payment",
              actions: ["create"],
              limits: {
                debitAmount: quote.debitAmount,
              },
              identifier: senderWalletAddress.id,
            },
          ],
        },
        interact: {
          start: ["redirect"],
        },
      }
    );
    console.log(
      `OUTGOING PAYMENT GRANT${JSON.stringify(outgoingPaymentGrant, null, 2)}`
    );

    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    await new Promise((resolve) => {
      rl.question("Presiona Enter después de autorizar el pago...", () => {
        rl.close();
        resolve();
      });
    });

    // finalizar la concesion del pago saliente
    const finalizedOutgoingPaymentGrant = await client.grant.continue({
      url: outgoingPaymentGrant.continue.uri,
      accessToken: outgoingPaymentGrant.continue.access_token.value,
    });

    if (!isFinalizedGrant(finalizedOutgoingPaymentGrant)) {
      throw new Error("Se espera que finalice la concesion");
    }

    console.log(
      `FINALIZE OUTGOING PAYMENT GRANT: ${JSON.stringify(
        finalizedOutgoingPaymentGrant,
        null,
        2
      )}`
    );

    // continuar con la cotizacion de pago saliente
    const outgoingPayment = await client.outgoingPayment.create(
      {
        url: senderWalletAddress.resourceServer,
        accessToken: finalizedOutgoingPaymentGrant.access_token.value,
      },
      {
        walletAddress: senderWalletAddress.id,
        quoteId: quote.id,
      }
    );

    console.log(
      `OUTGOING PAYMENT: ${JSON.stringify(outgoingPayment, null, 2)}`
    );

    // // solicitar concecion de autorizacion para una cotizacion
    // const senderQuoteGrant = await client.grant.request(
    //   {
    //     url: senderWalletAddress.authServer,
    //   },
    //   {
    //     access_token: {
    //       access: [{ type: "quote", actions: ["create", "read", "read-all"] }],
    //     },
    //   }
    // );
    // console.log(`QUOTE GRANT: ${JSON.stringify(senderQuoteGrant, null, 2)}`);

    // // solicitar la creacion de un recurso de cotizacion
    // const senderQuote = await client.quote.create(
    //   {
    //     url: senderWalletAddress.resourceServer,
    //     accessToken: senderQuoteGrant.access_token.value,
    //   },
    //   {
    //     method: "ilp",
    //     walletAddress: senderWalletAddress.id,
    //     receiver: recipientIncomingPayment.id,
    //     debitAmount: {
    //       value: 100,
    //       assetCode: "MXN",
    //       assetScale: 2,
    //     },
    //   }
    // );
    // console.log(`SENDER QUOTE: ${JSON.stringify(senderQuote, null, 2)}`);
  } catch (error) {
    console.log(`Error ejecutando el cliente de open payments: ${error}`);
  }
}

runClient();

// WALET

// const grant = await client.grant.request(
//   {
//     url: walletAddress.authServer,
//   },
//   {
//     access_token: {
//       access: [
//         {
//           identifier: walletAddress.id,
//           type: "outgoing-payment",
//           actions: ["list", "list-all", "read", "read-all", "create"],
//           limits: {
//             debitAmount: {
//               assetCode: quote,
//             },
//           },
//         },
//       ],
//     },
//   }
// );

// console.log(`GRANT: ${JSON.stringify(grant, null, 2)}`);

// if (isPendingGrant(grant)) {
//   throw new Error("Expected non-interactive grant");
// }

// console.log("INCOMING_PAYMENT_ACCESS_TOKEN =", grant.access_token.value);
// console.log(
//   "INCOMING_PAYMENT_ACCESS_TOKEN_MANAGE_URL = ",
//   grant.access_token.manage
// );
