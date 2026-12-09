-- CreateTable
CREATE TABLE "GoldReceipt" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT,
    "clientId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'BORRADOR',
    "receivedAt" DATETIME NOT NULL,
    "notes" TEXT,
    "responsibleId" TEXT,
    "ruleKey" TEXT,
    "ruleVersion" INTEGER,
    "factor" DECIMAL,
    "ruleBase" TEXT,
    "ruleProvisional" BOOLEAN,
    "grossGrams" DECIMAL NOT NULL DEFAULT 0,
    "pureGrams" DECIMAL NOT NULL DEFAULT 0,
    "committedGrams" DECIMAL NOT NULL DEFAULT 0,
    "idempotencyKey" TEXT,
    "confirmedAt" DATETIME,
    "reversedAt" DATETIME,
    "reversalReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GoldReceipt_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "GoldReceipt_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GoldReceiptItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "receiptId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "description" TEXT,
    "grossGrams" DECIMAL NOT NULL,
    "fineness" DECIMAL NOT NULL,
    "finenessUnit" TEXT NOT NULL,
    "purity" DECIMAL NOT NULL,
    "pureGrams" DECIMAL NOT NULL,
    "committedGrams" DECIMAL NOT NULL,
    CONSTRAINT "GoldReceiptItem_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoldReceipt" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GramLedger" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "receiptId" TEXT,
    "reversesId" TEXT,
    "reason" TEXT,
    "provisional" BOOLEAN NOT NULL DEFAULT false,
    "occurredAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT,
    CONSTRAINT "GramLedger_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "GramLedger_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "GoldReceipt" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GramLedger_reversesId_fkey" FOREIGN KEY ("reversesId") REFERENCES "GramLedger" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GramLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "GoldReceipt_number_key" ON "GoldReceipt"("number");

-- CreateIndex
CREATE UNIQUE INDEX "GoldReceipt_idempotencyKey_key" ON "GoldReceipt"("idempotencyKey");

-- CreateIndex
CREATE INDEX "GoldReceipt_clientId_status_idx" ON "GoldReceipt"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "GoldReceiptItem_receiptId_line_key" ON "GoldReceiptItem"("receiptId", "line");

-- CreateIndex
CREATE UNIQUE INDEX "GramLedger_reversesId_key" ON "GramLedger"("reversesId");

-- CreateIndex
CREATE INDEX "GramLedger_clientId_occurredAt_idx" ON "GramLedger"("clientId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "GramLedger_sourceType_sourceId_type_key" ON "GramLedger"("sourceType", "sourceId", "type");
