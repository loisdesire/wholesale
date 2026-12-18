-- AlterTable
ALTER TABLE "Organization" ADD COLUMN "storeHeadline" TEXT;
ALTER TABLE "Organization" ADD COLUMN "storeTagline" TEXT;
ALTER TABLE "Organization" ADD COLUMN "storeHeroProductIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Organization" ADD COLUMN "storeAccent" TEXT;

-- CreateTable
CREATE TABLE "StoreBanner" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreBanner_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoreBanner_organizationId_key" ON "StoreBanner"("organizationId");

-- AddForeignKey
ALTER TABLE "StoreBanner" ADD CONSTRAINT "StoreBanner_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-Level Security matching all other tenant tables
ALTER TABLE "StoreBanner" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StoreBanner" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "StoreBanner"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
