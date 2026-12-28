-- CreateTable
CREATE TABLE `PriceChange` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `productId` VARCHAR(191) NULL,
    `rateId` VARCHAR(191) NULL,
    `changedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `previous` DOUBLE NULL,
    `price` DOUBLE NOT NULL,
    `source` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NULL,
    `supplier` VARCHAR(191) NULL,
    `purchaseId` VARCHAR(191) NULL,
    `note` TEXT NULL,

    INDEX `PriceChange_productId_changedAt_idx`(`productId`, `changedAt`),
    INDEX `PriceChange_rateId_changedAt_idx`(`rateId`, `changedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CostRate` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `unit` VARCHAR(191) NOT NULL,
    `basis` VARCHAR(191) NOT NULL,
    `price` DOUBLE NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `revision` INTEGER NOT NULL DEFAULT 1,

    UNIQUE INDEX `CostRate_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PoCost` (
    `id` VARCHAR(191) NOT NULL,
    `poId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `revision` INTEGER NOT NULL DEFAULT 1,
    `finalized` BOOLEAN NOT NULL DEFAULT false,
    `updatedAt` DATETIME(3) NOT NULL,
    `actorId` VARCHAR(191) NOT NULL,
    `snapshot` JSON NOT NULL,

    UNIQUE INDEX `PoCost_poId_version_key`(`poId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

