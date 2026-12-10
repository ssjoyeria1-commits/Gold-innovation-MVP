-- CreateTable
CREATE TABLE "Product" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "fineness" TEXT,
    "weightGrams" DECIMAL,
    "price" DECIMAL NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "WholesaleSale" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "soldAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVA',
    "total" DECIMAL NOT NULL,
    "notes" TEXT,
    "responsibleId" TEXT,
    "idempotencyKey" TEXT,
    "cancelledAt" DATETIME,
    "cancelReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WholesaleSale_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WholesaleSale_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WholesaleSaleItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "saleId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "productId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "catalogPrice" DECIMAL NOT NULL,
    "unitPrice" DECIMAL NOT NULL,
    "subtotal" DECIMAL NOT NULL,
    CONSTRAINT "WholesaleSaleItem_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "WholesaleSale" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WholesaleSaleItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WholesalePayment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "method" TEXT NOT NULL,
    "paidAt" DATETIME NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'VIGENTE',
    "responsibleId" TEXT,
    "idempotencyKey" TEXT,
    "reversedAt" DATETIME,
    "reversalReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WholesalePayment_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "WholesaleSale" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WholesalePayment_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WholesaleDispatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "dispatchedAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CONFIRMADO',
    "notes" TEXT,
    "responsibleId" TEXT,
    "idempotencyKey" TEXT,
    "reversedAt" DATETIME,
    "reversalReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WholesaleDispatch_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "WholesaleSale" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WholesaleDispatch_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WholesaleDispatchItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "dispatchId" TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    CONSTRAINT "WholesaleDispatchItem_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "WholesaleDispatch" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "WholesaleDispatchItem_saleItemId_fkey" FOREIGN KEY ("saleItemId") REFERENCES "WholesaleSaleItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Product_code_key" ON "Product"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Product_reference_key" ON "Product"("reference");

-- CreateIndex
CREATE INDEX "Product_active_name_idx" ON "Product"("active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleSale_number_key" ON "WholesaleSale"("number");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleSale_idempotencyKey_key" ON "WholesaleSale"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WholesaleSale_clientId_status_idx" ON "WholesaleSale"("clientId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleSaleItem_saleId_line_key" ON "WholesaleSaleItem"("saleId", "line");

-- CreateIndex
CREATE UNIQUE INDEX "WholesalePayment_number_key" ON "WholesalePayment"("number");

-- CreateIndex
CREATE UNIQUE INDEX "WholesalePayment_idempotencyKey_key" ON "WholesalePayment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WholesalePayment_saleId_status_idx" ON "WholesalePayment"("saleId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleDispatch_number_key" ON "WholesaleDispatch"("number");

-- CreateIndex
CREATE UNIQUE INDEX "WholesaleDispatch_idempotencyKey_key" ON "WholesaleDispatch"("idempotencyKey");

-- CreateIndex
CREATE INDEX "WholesaleDispatch_saleId_status_idx" ON "WholesaleDispatch"("saleId", "status");
