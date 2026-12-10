-- AlterTable
ALTER TABLE "Delivery" ADD COLUMN "fromOrderId" TEXT;
ALTER TABLE "Delivery" ADD COLUMN "prepChanges" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN "notifiedAt" DATETIME;
ALTER TABLE "Order" ADD COLUMN "notifiedPrepIds" TEXT;
ALTER TABLE "Order" ADD COLUMN "stageBeforeReady" TEXT;

-- CreateTable
CREATE TABLE "OrderItemPrep" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "grams" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SEPARADA',
    "preparedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "preparedById" TEXT,
    "removedAt" DATETIME,
    "removedReason" TEXT,
    "deliveryItemId" TEXT,
    "idempotencyKey" TEXT,
    CONSTRAINT "OrderItemPrep_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderItemPrep_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "OrderItemPrep_deliveryItemId_fkey" FOREIGN KEY ("deliveryItemId") REFERENCES "DeliveryItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "OrderItemPrep_idempotencyKey_key" ON "OrderItemPrep"("idempotencyKey");

-- CreateIndex
CREATE INDEX "OrderItemPrep_orderItemId_status_idx" ON "OrderItemPrep"("orderItemId", "status");
