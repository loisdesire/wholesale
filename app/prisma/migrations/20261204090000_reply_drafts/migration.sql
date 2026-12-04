-- CreateTable
CREATE TABLE "ReplyDraft" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "photos" JSONB,
    "needsStaff" BOOLEAN NOT NULL DEFAULT false,
    "orderId" TEXT,
    "orderReference" TEXT,
    "answersMessageId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReplyDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReplyDraft_conversationId_key" ON "ReplyDraft"("conversationId");

-- CreateIndex
CREATE INDEX "ReplyDraft_organizationId_idx" ON "ReplyDraft"("organizationId");

-- AddForeignKey
ALTER TABLE "ReplyDraft" ADD CONSTRAINT "ReplyDraft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReplyDraft" ADD CONSTRAINT "ReplyDraft_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Customer chat content: same row-level security as every other tenant table.
ALTER TABLE "ReplyDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReplyDraft" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ReplyDraft"
  USING ("organizationId" = current_setting('app.organization_id', true))
  WITH CHECK ("organizationId" = current_setting('app.organization_id', true));
