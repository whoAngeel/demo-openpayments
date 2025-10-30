import dotenv from "dotenv";
dotenv.config();

const config = {
  server: {
    port: process.env.PORT ?? 3000,
    env: process.env.NODE_ENV ?? "development",
  },
  mongodb: {
    uri:
      process.env.MONGODB_URI ??
      "mongodb://localhost:27017/payment-orchestrator",
  },
  openPayments: {
    apiUrl:
      process.env.OPEN_PAYMENTS_API_URL ??
      "https://wallet-provider.example.com",
    // Añadir otras configuraciones específicas de Open Payments según sea necesario
  },
  jwt: {
    secret:
      process.env.JWT_SECRET ?? "desarrollo_inseguro_cambiar_en_produccion",
    expiry: process.env.JWT_EXPIRY ?? "24h",
  },
  logging: {
    level: process.env.LOG_LEVEL ?? "info",
  },
};

export default config;
