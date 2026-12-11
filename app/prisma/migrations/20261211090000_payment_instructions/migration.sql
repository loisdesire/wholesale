-- Bank details (or other instructions) sent to a customer when their order is confirmed.
ALTER TABLE "Organization" ADD COLUMN "paymentInstructions" TEXT;
