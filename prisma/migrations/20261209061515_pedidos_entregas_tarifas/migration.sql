-- CreateTable
CREATE TABLE "LaborCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "LaborRate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "ratePerGram" DECIMAL NOT NULL,
    "minGrams" DECIMAL NOT NULL,
    "maxGrams" DECIMAL NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LaborRate_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LaborCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "businessLine" TEXT NOT NULL DEFAULT 'MANO_DE_OBRA',
    "stage" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "status" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "dueDate" DATETIME,
    "notes" TEXT,
    "idempotencyKey" TEXT,
    "cancelledAt" DATETIME,
    "cancelReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Order_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "orderId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "categoryId" TEXT NOT NULL,
    "reference" TEXT,
    "description" TEXT,
    "quantity" INTEGER NOT NULL,
    "size" TEXT,
    "fineness" TEXT,
    "estimatedGrams" DECIMAL NOT NULL,
    "notes" TEXT,
    CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "OrderItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LaborCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMADA',
    "deliveredAt" DATETIME NOT NULL,
    "responsibleId" TEXT,
    "notes" TEXT,
    "totalGrams" DECIMAL NOT NULL,
    "totalPieces" INTEGER NOT NULL,
    "laborTotal" DECIMAL NOT NULL,
    "balanceBefore" DECIMAL NOT NULL,
    "balanceAfter" DECIMAL NOT NULL,
    "rateInRange" BOOLEAN NOT NULL,
    "idempotencyKey" TEXT,
    "reversedAt" DATETIME,
    "reversalReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Delivery_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Delivery_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DeliveryItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deliveryId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "categoryId" TEXT NOT NULL,
    "categoryName" TEXT NOT NULL,
    "reference" TEXT,
    "description" TEXT,
    "quantity" INTEGER NOT NULL,
    "weighMode" TEXT NOT NULL,
    "unitGrams" DECIMAL,
    "totalGrams" DECIMAL NOT NULL,
    "fineness" TEXT,
    "rateApplied" DECIMAL NOT NULL,
    "rateSource" TEXT NOT NULL,
    "rateVersion" INTEGER,
    "laborAmount" DECIMAL NOT NULL,
    "orderItemId" TEXT,
    CONSTRAINT "DeliveryItem_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DeliveryItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "LaborCategory" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DeliveryItem_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "LaborCategory_name_key" ON "LaborCategory"("name");

-- CreateIndex
CREATE UNIQUE INDEX "LaborRate_categoryId_version_key" ON "LaborRate"("categoryId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Order_number_key" ON "Order"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Order_idempotencyKey_key" ON "Order"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Order_clientId_status_idx" ON "Order"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_line_key" ON "OrderItem"("orderId", "line");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_number_key" ON "Delivery"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_idempotencyKey_key" ON "Delivery"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Delivery_clientId_status_idx" ON "Delivery"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryItem_deliveryId_line_key" ON "DeliveryItem"("deliveryId", "line");
