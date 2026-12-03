-- Money was INTEGER, which tops out near NGN 21.4 million and crashed larger orders.
-- double precision holds whole kobo exactly up to 2^53; the CHECK keeps values whole.

ALTER TABLE "SubscriptionPayment" ALTER COLUMN "amountCents" TYPE DOUBLE PRECISION;
ALTER TABLE "SubscriptionPayment" ADD CONSTRAINT "SubscriptionPayment_amountCents_whole_kobo" CHECK ("amountCents" = trunc("amountCents") AND abs("amountCents") <= 1000000000000000);
ALTER TABLE "Product" ALTER COLUMN "priceCents" TYPE DOUBLE PRECISION;
ALTER TABLE "Product" ADD CONSTRAINT "Product_priceCents_whole_kobo" CHECK ("priceCents" = trunc("priceCents") AND abs("priceCents") <= 1000000000000000);
ALTER TABLE "Product" ALTER COLUMN "costCents" TYPE DOUBLE PRECISION;
ALTER TABLE "Product" ADD CONSTRAINT "Product_costCents_whole_kobo" CHECK ("costCents" = trunc("costCents") AND abs("costCents") <= 1000000000000000);
ALTER TABLE "PriceTier" ALTER COLUMN "priceCents" TYPE DOUBLE PRECISION;
ALTER TABLE "PriceTier" ADD CONSTRAINT "PriceTier_priceCents_whole_kobo" CHECK ("priceCents" = trunc("priceCents") AND abs("priceCents") <= 1000000000000000);
ALTER TABLE "CustomerPrice" ALTER COLUMN "priceCents" TYPE DOUBLE PRECISION;
ALTER TABLE "CustomerPrice" ADD CONSTRAINT "CustomerPrice_priceCents_whole_kobo" CHECK ("priceCents" = trunc("priceCents") AND abs("priceCents") <= 1000000000000000);
ALTER TABLE "Order" ALTER COLUMN "totalCents" TYPE DOUBLE PRECISION;
ALTER TABLE "Order" ADD CONSTRAINT "Order_totalCents_whole_kobo" CHECK ("totalCents" = trunc("totalCents") AND abs("totalCents") <= 1000000000000000);
ALTER TABLE "Payment" ALTER COLUMN "amountCents" TYPE DOUBLE PRECISION;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_amountCents_whole_kobo" CHECK ("amountCents" = trunc("amountCents") AND abs("amountCents") <= 1000000000000000);
ALTER TABLE "OrderItem" ALTER COLUMN "unitPriceCents" TYPE DOUBLE PRECISION;
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_unitPriceCents_whole_kobo" CHECK ("unitPriceCents" = trunc("unitPriceCents") AND abs("unitPriceCents") <= 1000000000000000);
ALTER TABLE "OrderReturn" ALTER COLUMN "valueCents" TYPE DOUBLE PRECISION;
ALTER TABLE "OrderReturn" ADD CONSTRAINT "OrderReturn_valueCents_whole_kobo" CHECK ("valueCents" = trunc("valueCents") AND abs("valueCents") <= 1000000000000000);
ALTER TABLE "OrderReturn" ALTER COLUMN "refundCents" TYPE DOUBLE PRECISION;
ALTER TABLE "OrderReturn" ADD CONSTRAINT "OrderReturn_refundCents_whole_kobo" CHECK ("refundCents" = trunc("refundCents") AND abs("refundCents") <= 1000000000000000);
