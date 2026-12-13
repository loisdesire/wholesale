ALTER TABLE "Organization" ADD COLUMN "slug" TEXT;

CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");

UPDATE "Organization"
SET "slug" = 'adaeze'
WHERE "name" = 'Adaeze Fashion Wholesale' AND "slug" IS NULL;
