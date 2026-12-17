/** Human labels for StockMovementReason values, shared by the product history and reports. */
export const STOCK_REASON_LABEL: Record<string, string> = {
  INITIAL_STOCK: "Opening balance",
  PURCHASE_RECEIVED: "Purchase received",
  SALE_RESERVED: "Sale reserved",
  SALE_FULFILLED: "Sale fulfilled",
  RESERVATION_RELEASED: "Reservation released",
  RETURN: "Customer return",
  RETURN_DAMAGED: "Customer return (damaged)",
  DAMAGE: "Set aside as damaged",
  DAMAGE_WRITTEN_OFF: "Damaged stock written off",
  MANUAL_ADJUSTMENT: "Manual adjustment",
};
