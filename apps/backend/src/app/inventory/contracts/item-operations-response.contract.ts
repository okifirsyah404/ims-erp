import { z } from 'zod';
import {
	CONDITION_CHECK_STATUSES,
	DISPOSAL_METHODS,
	DISPOSAL_STATUSES,
	INVENTORY_DOCUMENT_TYPES,
	ITEM_CONDITIONS,
	MAINTENANCE_STATUSES,
	MAINTENANCE_TYPES,
	MOVEMENT_STATUSES,
	MOVEMENT_TYPES,
	TOOL_SET_STATUSES,
} from '@drizzle/schemas/inventory.schema';
import { docDate, docEnum, docId, docMoney, docTimestamp, docUserId } from '@http/openapi-fields';
import { itemRecordSchema } from './item-response.contract';

/**
 * Response bodies of the asset operation routes (location, movements,
 * condition checks, maintenance, documents, disposals, tool sets) as `/docs`
 * publishes them.
 *
 * @remarks
 * Same rules as `item-response.contract.ts`: they describe what the services
 * return and the controller checks each against the service type.
 */

/** A movement of one asset (a row of `inventory.movements` with `item_id` set). */
export const itemMovementSchema = z
	.object({
		id: docId('Movement id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Movement number from the stock-movement numbering'),
		movementType: docEnum(MOVEMENT_TYPES, 'Asset movements: `receipt` placed, `transfer_out` moved between storages, `project_site` off-site move, `borrow_out`/`borrow_return` borrowing, `lost`, `disposal`'),
		productId: z.string().nullable().describe('Always null for an asset movement'),
		catalogItemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for an asset (item) row'),
		catalogItemId: z.string().nullable().describe('Catalog item id of `catalogItemType`; null for an asset (item) row'),
		itemId: docId('The asset that moved'),
		warehouseId: z.string().nullable().describe('Warehouse it left or was placed in'),
		binId: z.string().nullable().describe('Storage it left or was placed in'),
		targetWarehouseId: z.string().nullable().describe('Warehouse it went to (transfers, returns)'),
		targetBinId: z.string().nullable().describe('Storage it went to (transfers, returns)'),
		fromLocation: z.string().nullable().describe('Free-text origin (off-site moves)'),
		toLocation: z.string().nullable().describe('Free-text destination'),
		quantity: z.string().describe('Decimal string; 1 for an asset'),
		damagedQuantity: z.string().describe('Decimal string; the damaged part of `quantity`'),
		unitCost: docMoney('Value the movement was booked at, in minor units'),
		referenceType: z.string().nullable().describe('What caused it, e.g. `borrowing`'),
		referenceId: z.string().nullable().describe('Id of that document'),
		status: docEnum(MOVEMENT_STATUSES, 'Always `posted` for an asset movement'),
		occurredAt: docTimestamp('When the movement happened'),
		createdBy: docUserId('User who recorded it').nullable(),
		notes: z.string().nullable(),
		createdAt: docTimestamp(),
	})
	.meta({ id: 'ItemMovement' })
	.describe('One entry of the location trail of an asset');

/** A condition check (a row of `inventory.condition_checks`). */
export const itemConditionCheckSchema = z
	.object({
		id: docId('Check id'),
		organizationId: z.string().nullable(),
		itemId: docId('The asset checked'),
		checkDate: docDate('Day of the check'),
		condition: docEnum(ITEM_CONDITIONS, 'Condition found'),
		findings: z.string().nullable(),
		checkedByUserId: docUserId('User who recorded the check').nullable(),
		nextCheckDate: docDate('When the next check is due').nullable(),
		status: docEnum(CONDITION_CHECK_STATUSES, '`recorded` -> `followed_up` -> `closed`'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ItemConditionCheck' })
	.describe('A periodic condition check of an asset');

/** A service record (a row of `inventory.maintenances`). */
export const itemMaintenanceSchema = z
	.object({
		id: docId('Maintenance id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Number from the maintenance numbering'),
		itemId: docId('The asset serviced'),
		maintenanceType: docEnum(MAINTENANCE_TYPES),
		scheduledDate: docDate().nullable(),
		performedDate: docDate().nullable(),
		performedByEmployeeId: z.string().nullable().describe('Employee who did the work (`human_resource.employees`)'),
		vendorName: z.string().nullable(),
		cost: docMoney('Cost of the service, in minor units'),
		currencyCode: z.string().describe('Always `IDR`'),
		description: z.string().nullable(),
		status: docEnum(MAINTENANCE_STATUSES, '`scheduled` and `in_progress` keep the asset in status `maintenance`'),
		nextServiceDate: docDate().nullable(),
		documentId: z.string().nullable().describe('Related document (`document.documents`)'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ItemMaintenance' })
	.describe('A service record of an asset');

/** A file of an asset as a client sees it (the storage key never leaves the server). */
export const itemDocumentSchema = z
	.object({
		id: docId('Document id'),
		organizationId: z.string().nullable(),
		productId: z.string().nullable().describe('Always null for an asset document'),
		catalogItemType: z.string().nullable().describe('Catalog item type (`product`, `component`, `material`; ADR-0036); null for an asset (item) row'),
		catalogItemId: z.string().nullable().describe('Catalog item id of `catalogItemType`; null for an asset (item) row'),
		itemId: z.string().nullable().describe('The asset the file belongs to'),
		documentType: docEnum(INVENTORY_DOCUMENT_TYPES),
		fileName: z.string(),
		mimeType: z.string(),
		sizeBytes: z.number().describe('File size in bytes'),
		createdBy: docUserId('User who uploaded it').nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		url: z.string().describe('Short-lived signed download URL (5 minutes)'),
	})
	.meta({ id: 'ItemDocument' })
	.describe('A file stored against an asset, with a short-lived download link');

/** `data` of the history route: the asset with the first page of each trail. */
export const itemHistorySchema = z
	.object({
		item: itemRecordSchema,
		history: z.object({
			movements: z.array(itemMovementSchema).describe('Newest 20 movements'),
			conditionChecks: z.array(itemConditionCheckSchema).describe('Newest 20 condition checks'),
			maintenances: z.array(itemMaintenanceSchema).describe('Newest 20 service records'),
			documents: z.array(itemDocumentSchema).describe('All documents'),
		}),
	})
	.nullable()
	.describe('The asset with its history; null when the asset is not found in the caller organization');

/** A disposal (a row of `inventory.disposals`). */
export const itemDisposalSchema = z
	.object({
		id: docId('Disposal id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Number from the disposal numbering'),
		itemId: docId('The asset disposed of'),
		disposalDate: docDate().nullable(),
		disposalMethod: docEnum(DISPOSAL_METHODS),
		proceedsAmount: docMoney('What the disposal brought in, in minor units'),
		bookValueAtDisposal: docMoney('Book value snapshotted when the disposal is executed (0 before), in minor units'),
		gainLoss: docMoney('Proceeds minus book value, snapshotted at execution; negative is a loss'),
		currencyCode: z.string().describe('Always `IDR`'),
		buyerName: z.string().nullable(),
		status: docEnum(DISPOSAL_STATUSES, '`draft` -> `approved` -> `executed`, or `cancelled`'),
		requestedBy: docUserId().nullable(),
		approvedBy: docUserId().nullable(),
		approvedAt: docTimestamp().nullable(),
		executedAt: docTimestamp().nullable(),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ItemDisposal' })
	.describe('A disposal of an asset; the record stays as the financial proof');

/** A tool set (a row of `inventory.tool_sets`). */
export const itemToolSetSchema = z
	.object({
		id: docId('Tool set id'),
		organizationId: z.string().nullable(),
		code: z.string().describe('Number from the tool-set numbering (`TST-`)'),
		name: z.string(),
		description: z.string().nullable(),
		custodianEmployeeId: z.string().nullable().describe('Employee in charge (`human_resource.employees`)'),
		status: docEnum(TOOL_SET_STATUSES, '`lent` while the set is on a borrowing; `available` otherwise'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ItemToolSet' })
	.describe('A kit of assets lent as one unit');

/** A member of a tool set (a row of `inventory.tool_set_items`). */
export const itemToolSetLineSchema = z
	.object({
		id: docId('Row id'),
		organizationId: z.string().nullable(),
		toolSetId: docId('The tool set'),
		itemId: docId('The asset in the kit'),
		quantity: z.string().describe('Decimal string'),
		createdAt: docTimestamp(),
		updatedAt: docTimestamp().nullable(),
		deletedAt: docTimestamp().nullable(),
	})
	.meta({ id: 'ItemToolSetLine' })
	.describe('One asset of a tool set');

/** `data` of `GET /inventory/tool-sets/:id`: the set with its members. */
export const itemToolSetDetailSchema = z
	.intersection(itemToolSetSchema, z.object({ items: z.array(itemToolSetLineSchema).describe('Live members of the set') }))
	.describe('A tool set with its items');
