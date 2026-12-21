ALTER TABLE `PurchaseOrderItem` ADD COLUMN `unitsPerCarton` INTEGER NOT NULL DEFAULT 1;
ALTER TABLE `ProductionOrder` ADD COLUMN `plannedEndDate` DATETIME(3) NULL,
    ADD COLUMN `notes` TEXT NULL;
