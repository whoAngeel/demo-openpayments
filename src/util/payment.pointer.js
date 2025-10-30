/**
 * Convierte un payment pointer a una URL válida
 * @param {String} paymentPointer - Payment pointer (ej: $ilp.interledger-test.dev/angeel)
 * @returns {String} - URL válida (ej: https://ilp.interledger-test.dev/angeel)
 */
export function convertPaymentPointerToUrl(paymentPointer) {
  if (!paymentPointer) {
    throw new Error("Payment pointer no puede ser vacío");
  }

  // Si ya es una URL, retornarla
  if (
    paymentPointer.startsWith("http://") ||
    paymentPointer.startsWith("https://")
  ) {
    return paymentPointer;
  }

  // Verificar si es un payment pointer (comienza con $)
  if (!paymentPointer.startsWith("$")) {
    throw new Error(
      `Payment pointer inválido: ${paymentPointer}. Debe comenzar con $ o ser una URL completa.`
    );
  }

  // Convertir $example.com/user a https://example.com/user
  const urlPath = paymentPointer.substring(1); // Remover el $
  return `https://${urlPath}`;
}
