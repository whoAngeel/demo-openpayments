import mongoose, { mongo } from "mongoose";

const transactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
    },

    // remitetnte
    senderWalletAddress: {
      type: String,
      required: true,
    },
    // receptor
    receiverWalletAddresss: {
      type: String,
      required: true,
    },
    amount: {
      value: {
        type: String,
        required: true,
      },
      assetCode: {
        type: String,
        required: true,
        default: "MX",
      },
      assetScale: {
        type: Number,
        required: true,
        default: 2,
      },
    },
    // info del grant
    grant: {
      id: String,
      continueUri: String,
      continueToken: String,
      interactUrl: String,
    },
    // informaion del pago saliente
    outgoingPayment: {
      id: String,
      url: String,
    },
    status: {
      type: String,
      enum: [
        "CREATED",
        "GRANT_REQUESTED",
        "GRANT_PENDING",
        "GRANT_APPROVED",
        "PAYMENT_INITIATED",
        "PAYMENT_PROCESSING",
        "PAYMENT_COMPLETED",
        "PAYMENT_FAILED",
      ],
      default: "CREATED",
    },
    // metadatos adicinoales de la transaccion
    metadata: {
      description: String,
      externalRef: String,
    },
    // mensaje de error en caso de fallo
    error: {
      code: String,
      message: String,
      details: mongoose.Schema.Types.Mixed,
    },
    // datos temporales o de contexto
    context: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true, // automaticamente maneja el created y updated
  }
);

// indices para busqueda eficiente
transactionSchema.index({ transactionId: 1 });
transactionSchema.index({ senderWalletAddress: 1 });
transactionSchema.index({ receiverWalletAddress: 1 });
transactionSchema.index({ status: 1 });
transactionSchema.index({ createdAt: 1 });
transactionSchema.index({ "outgoingPayment.id": 1 });

transactionSchema.pre("validate", function (next) {
  // Verificar si amount está definido y value es un objeto
  if (this.amount && typeof this.amount.value === "object") {
    // Extraer el valor correcto si es un objeto con un campo value
    if (this.amount.value.value) {
      this.amount.value = String(this.amount.value.value);
    } else {
      // Si no tiene un campo value, convertirlo a JSON string como fallback
      this.amount.value = JSON.stringify(this.amount.value);
    }
  } else if (this.amount && this.amount.value) {
    // Asegurar que value siempre sea un string
    this.amount.value = String(this.amount.value);
  }
  next();
});

const Transaction = mongoose.model("Transaction", transactionSchema);

export default Transaction;
