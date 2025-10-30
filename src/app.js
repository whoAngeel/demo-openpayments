import express from "express";
import dotenv from "dotenv";
import helmet from "helmet";
import { logger } from "./util/logger.js";
import { errorHandler } from "./util/errorHandler.js";
import { connectDB } from "./config/database.js";
import cors from "cors";
import paymentRoutes from "./routes/payment.routes.js";
import testRoutes from "./routes/test.routes.js";
import callbackRoutes from "./routes/callback.routes.js";
dotenv.config();

const app = express();
const PORT = process.env.PORT || 4001;

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use((req, res, next) => {
  logger.info(`${req.method} ${req.url}`);
  next();
});

// rutas
app.use("/api/payments", paymentRoutes);
app.use("/api/test", testRoutes);
app.use("/callback", callbackRoutes);

app.get("/health", (req, res) => {
  res
    .status(200)
    .json({ status: "OK", message: "Servicio funcionando correctamente" });
});

// Ruta para ver la documentación de la API de prueba
app.get("/api/test/docs", (req, res) => {
  res.send(`
    <html>
      <head>
        <title>API de Prueba Open Payments</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 0; padding: 20px; line-height: 1.6; }
          pre { background: #f4f4f4; padding: 10px; border-radius: 5px; }
          h1, h2, h3 { color: #333; }
          .endpoint { margin-bottom: 30px; border-bottom: 1px solid #eee; padding-bottom: 20px; }
          .method { display: inline-block; padding: 3px 6px; border-radius: 3px; font-weight: bold; }
          .post { background: #4CAF50; color: white; }
          .get { background: #2196F3; color: white; }
        </style>
      </head>
      <body>
        <h1>Documentación de la API de Prueba Open Payments</h1>
        <p>Esta API permite realizar pruebas básicas de transferencias utilizando Open Payments.</p>

        <div class="endpoint">
          <h2><span class="method post">POST</span> /api/test/quick-transfer</h2>
          <p>Inicia una transferencia rápida a otra billetera.</p>
          <h3>Cuerpo de la solicitud:</h3>
          <pre>
{
  "receiverWalletAddress": "$ilp.interledger-test.dev/bob",
  "amount": {
    "value": "1.00",
    "assetCode": "USD",
    "assetScale": 2
  }
}
          </pre>
          <h3>Respuesta:</h3>
          <pre>
{
  "status": "success",
  "data": {
    "testId": "123e4567-e89b-12d3-a456-426614174000",
    "interactUrl": "https://wallet.interledger-test.dev/authorize?...",
    "message": "Para autorizar la transferencia, abra esta URL en su navegador..."
  }
}
          </pre>
        </div>

        <div class="endpoint">
          <h2><span class="method post">POST</span> /api/test/transfer/:testId/complete</h2>
          <p>Completa una transferencia después de la autorización.</p>
          <h3>Cuerpo de la solicitud:</h3>
          <pre>
{
  "interactRef": "valor-del-interact-ref-del-callback"
}
          </pre>
          <h3>Respuesta:</h3>
          <pre>
{
  "status": "success",
  "data": {
    "paymentId": "https://ilp.interledger-test.dev/outgoing-payments/123...",
    "status": "COMPLETED",
    "sentAmount": { "value": "1.00", "assetCode": "USD", "assetScale": 2 },
    "receivedAmount": { "value": "1.00", "assetCode": "USD", "assetScale": 2 },
    "completed": true
  }
}
          </pre>
        </div>

        <div class="endpoint">
          <h2><span class="method get">GET</span> /api/test/transfer/:testId/status</h2>
          <p>Verifica el estado actual de una transferencia.</p>
          <h3>Respuesta:</h3>
          <pre>
{
  "status": "success",
  "data": {
    "paymentId": "https://ilp.interledger-test.dev/outgoing-payments/123...",
    "status": "COMPLETED",
    "sentAmount": { "value": "1.00", "assetCode": "USD", "assetScale": 2 },
    "receivedAmount": { "value": "1.00", "assetCode": "USD", "assetScale": 2 },
    "completed": true,
    "failed": false
  }
}
          </pre>
        </div>

        <h2>Flujo completo de prueba</h2>
        <ol>
          <li>Iniciar una transferencia con <code>POST /api/test/quick-transfer</code></li>
          <li>Abrir la URL de interacción (<code>interactUrl</code>) en un navegador para autorizar</li>
          <li>Al completar la autorización, serás redirigido a la página de callback con un <code>interact_ref</code></li>
          <li>Completar la transferencia con <code>POST /api/test/transfer/:testId/complete</code> incluyendo el <code>interactRef</code></li>
          <li>Verificar el estado con <code>GET /api/test/transfer/:testId/status</code></li>
        </ol>
      </body>
    </html>
  `);
});

app.use(errorHandler);

const startServer = async () => {
  try {
    await connectDB();
    app.listen(PORT, () => {
      logger.info(`Servidor iniciado en http://localhost:${PORT}`);
    });
  } catch (error) {
    logger.error(`Error al iniciar el servidor: ${error.message}`);
  }
};
startServer();

export default app;
