-- CreateEnum
CREATE TYPE "AgentActionType" AS ENUM ('VERIFY_RECEIPT', 'PAYMENT_REMINDER', 'CONFIRM_DRAFT_ORDER', 'CATALOGUE_INGEST', 'LOW_STOCK_ALERT');

-- CreateEnum
CREATE TYPE "AgentActionStatus" AS ENUM ('PENDING', 'APPROVED', 'DISMISSED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN "mcpKeyHash" TEXT;
CREATE UNIQUE INDEX "Organization_mcpKeyHash_key" ON "Organization"("mcpKeyHash");

-- CreateTable
CREATE TABLE "AgentActionCard" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "type" "AgentActionType" NOT NULL,
    "status" "AgentActionStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "conversationId" TEXT,
    "orderId" TEXT,
    "customerId" TEXT,
    "dedupeKey" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgentActionCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgentActionCard_organizationId_status_createdAt_idx" ON "AgentActionCard"("organizationId", "status", "createdAt");
CREATE INDEX "AgentActionCard_organizationId_conversationId_status_idx" ON "AgentActionCard"("organizationId", "conversationId", "status");
CREATE INDEX "AgentActionCard_organizationId_dedupeKey_idx" ON "AgentActionCard"("organizationId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "AgentActionCard" ADD CONSTRAINT "AgentActionCard_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Row-Level Security matching all other tenant tables
ALTER TABLE "AgentActionCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AgentActionCard" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AgentActionCard"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
