/**
 * Inventory module copy.
 *
 * @remarks
 * Scoped to what the item slice renders today. Keys are added with their
 * screen, not ahead of it — `locale-dead-keys.test.ts` fails on any key that
 * no component references, which keeps this file an accurate inventory of
 * what the UI actually shows.
 *
 * Vocabulary note: `in_stock` is labelled "Ready" / "Siap". The stored value
 * is never `ready` (ADR-0008); only the label changed.
 */
const inventory = {
	// B-29 (KF-G1): manual stock receipt / issue screens.
	'manualStock.receiveTitle': 'Receive Stock',
	'manualStock.receiveDescription':
		'Record stock coming into a warehouse outside a purchase order: material back from a project site, own stock, items found in a count.',
	'manualStock.issueTitle': 'Issue Stock',
	'manualStock.issueDescription':
		'Record stock leaving a warehouse for project material or own use. Stock issued to a project counts as that project\'s material cost.',
	'manualStock.warehouse': 'Warehouse',
	'manualStock.pickWarehouse': 'Pick a warehouse',
	'manualStock.bin': 'Storage location',
	'manualStock.binHelp': 'Leave empty when the warehouse has no storage locations.',
	'manualStock.noBin': 'No storage location',
	'manualStock.product': 'Item',
	'manualStock.searchProduct': 'Search code or item name',
	'manualStock.quantity': 'Quantity',
	'manualStock.quantityHelp': 'In the material\'s unit, more than 0. For a product or component the quantity is the number of units picked.',
	'manualStock.project': 'Project',
	'manualStock.searchProject': 'Search project code or title',
	'manualStock.noProjects': 'No active project matches.',
	'manualStock.projectHelpIssue': 'Pick the project the material is for; leave empty for own use.',
	'manualStock.projectHelpReceipt': 'Pick the project the material comes back from; it lowers that project\'s material cost.',
	'manualStock.serials': 'Units',
	'manualStock.serialsHelpIssue': 'Tick the units (serial numbers) leaving this warehouse.',
	'manualStock.serialsHelpReceipt': 'Tick the units (serial numbers) issued earlier that come back. New units come only from a goods receipt or the item\'s "Add unit".',
	'manualStock.pickWarehouseFirst': 'Pick the warehouse first.',
	'manualStock.noSerialsInStock': 'No unit of this item is ready in this warehouse.',
	'manualStock.noSerialsIssued': 'No unit of this item is issued, so none can come back.',
	'manualStock.notes': 'Notes',
	'manualStock.submitReceipt': 'Receive',
	'manualStock.submitIssue': 'Issue',
	'manualStock.receivedDone': 'Stock received: movement {{code}}.',
	'manualStock.issuedDone': 'Stock issued: movement {{code}}.',
	'manualStock.discardTitle': 'Discard this line?',
	'manualStock.discardBody': 'The item, quantity or units you entered have not been posted and will be lost.',
	// Shell.
	'adminOnly': 'Inventory management is available to application administrators only.',

	// Item list (shared by the four kind routes).

	// Kind labels.

	// Per-kind page titles.

	// Create / edit form.

	// Item detail.

	// Unit status labels.

	// Unit registration.

	// Provisional serial replacement.

	// Warehouse list.

	// Warehouse create / edit form.

	// Address fields and the location cascade.

	// Stock balances.
	'stock.title': 'Item stock',
	'stock.description':
		'What is stored, as stored: product and component units one row per unit, materials as quantities per warehouse.',
	'stock.tab.productUnits': 'Product units',
	'stock.tab.componentUnits': 'Component units',
	'stock.tab.materials': 'Materials',
	'stock.warehouse': 'Warehouse',
	'stock.bin': 'Storage',
	'stock.onHand': 'On hand',
	'stock.reserved': 'Reserved',
	'stock.damaged': 'Damaged',
	'stock.available': 'Available',
	'stock.lastMovement': 'Last movement',
	'stock.inStockOnly': 'In stock only',
	'stock.noBin': 'Unassigned',
	'stock.recompute': 'Rebuild from ledger',
	'stock.recomputeConfirm': 'Rebuild balances from the ledger?',
	'stock.recomputeConfirmBody':
		'This recalculates the balances of one scope from the movement ledger. It is a repair tool; the running balance is normally already correct.',
	'stock.recomputed': 'Balances rebuilt ({{written}} written, {{removed}} removed)',
	'stock.movements': 'Movements',
	'stock.adjust': 'Adjust stock',
	// BE-8-2 shared tables (Stock page, warehouse detail).
	'stockUnits.serialNumber': 'Serial number',
	'stockUnits.item': 'Item',
	'stockUnits.warehouse': 'Warehouse',
	'stockUnits.bin': 'Storage',
	'stockUnits.status': 'Status',
	'stockUnits.category': 'Category',
	'stockUnits.acquiredOn': 'Procured on',
	'stockUnits.warrantyEnd': 'Supplier warranty until',
	'stockUnits.unitCost': 'Unit cost',
	'stockUnits.search': 'Search serial number, name or SKU…',
	'stockUnits.allWarehouses': 'All warehouses',
	'stockUnits.allBins': 'All storages',
	'stockUnits.allCategories': 'All categories',
	'stockUnits.emptyProduct': 'No product unit matches.',
	'stockUnits.emptyComponent': 'No component unit matches.',
	'materialBalances.material': 'Material',
	'materialBalances.search': 'Search material SKU or name…',
	'materialBalances.empty': 'No material balance matches.',

	// Movement ledger.
	'movements.title': 'Item Movements',
	'movements.description':
		'The ledger. Every movement is append-only; a correction is a new row, never an edit.',
	'movements.empty': 'No movements recorded yet.',
	'movements.code': 'Code',
	'movements.type': 'Type',
	'movements.item': 'Item',
	'movements.quantity': 'Quantity',
	'movements.statusLabel': 'Status',
	'movements.occurredAt': 'Occurred',
	'movements.reference': 'Reference',
	'movements.notes': 'Notes',
	'movements.warehouse': 'Warehouse',
	'movements.reverse': 'Reverse',
	'movements.reverseConfirm': 'Reverse this movement?',
	'movements.reverseConfirmBody':
		'Reversing appends an opposing movement. It happens once and cannot be undone; it is refused if it would take stock below zero.',
	'movements.reversed': 'Movement reversed',
	'movements.type.receipt': 'Receipt',
	'movements.type.issue': 'Issue',
	'movements.type.transfer_in': 'Transfer in',
	'movements.type.transfer_out': 'Transfer out',
	'movements.type.adjustment_in': 'Adjustment in',
	'movements.type.adjustment_out': 'Adjustment out',
	'movements.type.return_in': 'Return in',
	'movements.type.return_out': 'Return out',
	'movements.type.consumption': 'Consumption',
	'movements.type.borrow_out': 'Borrowed out',
	'movements.type.borrow_return': 'Returned from borrowing',
	'movements.type.project_site': 'Sent to project site',
	'movements.type.disposal': 'Disposal',
	'movements.type.lost': 'Lost',
	'movements.status.draft': 'Draft',
	'movements.status.posted': 'Posted',
	'movements.status.reversed': 'Reversed',

	// Adjustments list.
	'adjustments.title': 'Stock Adjustments',
	'adjustments.description':
		'A count becomes a movement only after it is approved and posted.',
	'adjustments.new': 'New adjustment',
	'adjustments.empty': 'No adjustments yet.',
	'adjustments.code': 'Code',
	'adjustments.type': 'Type',
	'adjustments.statusLabel': 'Status',
	'adjustments.requestedBy': 'Requested by',
	'adjustments.requestedAt': 'Requested',
	'adjustments.approvedBy': 'Approved by',
	'adjustments.postedAt': 'Posted',
	'adjustments.notes': 'Notes',
	'adjustments.rejectionReason': 'Rejection reason',
	'adjustments.notFound': 'Adjustment not found.',
	'adjustments.lines': 'Lines',
	'adjustments.noLines': 'This adjustment has no lines.',
	'adjustments.qtyBefore': 'System',
	'adjustments.qtyAfter': 'Counted',
	'adjustments.delta': 'Difference',
	'adjustments.units': 'Units',
	'adjustments.unitLost': 'lost',
	'adjustments.unitDamaged': 'damaged',
	'adjustments.unitAdded': 'new',
	'adjustmentForm.removeUnits': 'Units to remove',
	'adjustmentForm.removeUnitsHelp': 'Tick the in-stock units of this warehouse that are missing or broken, and say which.',
	'adjustmentForm.noUnitsInStock': 'No units of this item are in stock in this warehouse.',
	'adjustmentForm.addSerials': 'New serial numbers',
	'adjustmentForm.addSerialsHelp': 'One per line; each becomes a new unit in stock at the cost set at approval.',
	'adjustmentForm.outcomeLost': 'Lost',
	'adjustmentForm.outcomeDamaged': 'Damaged',
	'adjustments.type.increase': 'Increase',
	'adjustments.type.decrease': 'Decrease',
	'adjustments.type.recount': 'Recount',
	'adjustments.status.draft': 'Draft',
	'adjustments.status.submitted': 'Submitted',
	'adjustments.status.approved': 'Approved',
	'adjustments.status.rejected': 'Rejected',
	'adjustments.status.posted': 'Posted',
	'adjustments.status.cancelled': 'Cancelled',

	// Adjustment workflow actions.
	'adjustmentActions.submit': 'Submit for approval',
	'adjustmentActions.approve': 'Approve',
	'adjustmentActions.reject': 'Reject',
	'adjustmentActions.cancel': 'Cancel',
	'adjustmentActions.post': 'Post to stock',
	'adjustmentActions.submitted': 'Adjustment submitted',
	'adjustmentActions.approved': 'Adjustment approved',
	'adjustmentActions.rejected': 'Adjustment rejected',
	'adjustmentActions.cancelled': 'Adjustment cancelled',
	'adjustmentActions.submitConfirmTitle': 'Submit adjustment {{code}}?',
	'adjustmentActions.submitConfirmBody': 'The adjustment goes for approval and can no longer be edited.',
	'adjustmentActions.cancelConfirmTitle': 'Cancel adjustment {{code}}?',
	'adjustmentActions.cancelConfirmBody': 'The draft is closed for good and cannot be submitted any more.',
	'adjustmentActions.posted': 'Adjustment posted to stock',
	'adjustmentForm.savedDraft': 'Adjustment {{code}} saved as a draft',
	'adjustmentForm.costByApprover': 'No price is entered here: lines that add stock use the item’s average cost, and the owner can change it when approving.',
	'adjustmentApprove.title': 'Approve adjustment {{code}}',
	'adjustmentApprove.description': 'Lines that add stock enter the stock at this unit cost. It is filled with the average cost; change it if needed.',
	'adjustmentApprove.average': 'Average: {{value}}',
	'adjustmentApprove.noAverage': 'No average yet: enter the price',
	'adjustmentPost.title': 'Post adjustment {{code}} to stock?',
	'adjustmentPost.description': 'Stock will change by the difference of each line and the change is booked to the inventory accounts. A posted adjustment cannot be undone.',
	'adjustmentReject.title': 'Reject adjustment {{code}}',
	'adjustmentReject.reason': 'Reason',
	'adjustmentReject.reasonHint': 'Required. The requester sees it on the adjustment.',
	'adjustmentActions.selfApprovalBlocked': 'You raised this adjustment, so a colleague or the owner has to approve it.',

	// Adjustment form.
	'adjustmentForm.new': 'New adjustment',
	'adjustmentForm.newDescription':
		'Enter the counted total per line. The difference from the system quantity becomes the movement.',
	'adjustmentForm.warehouse': 'Warehouse',
	'adjustmentForm.details': 'Adjustment details',
	'adjustmentForm.type': 'Reason',
	'adjustmentForm.reasonCode': 'Reason code',
	'adjustmentForm.notes': 'Notes',
	'adjustmentForm.lines': 'Lines',
	'adjustmentForm.linesDescription':
		'Counted total, not a difference. A line that matches the system posts nothing.',
	'adjustmentForm.item': 'Item',
	'adjustmentForm.bin': 'Storage',
	'adjustmentForm.systemQuantity': 'System',
	'adjustmentForm.countedQuantity': 'Counted',
	'adjustmentForm.difference': 'Difference',
	'adjustmentForm.lineNote': 'Note',
	'adjustmentForm.addLine': 'Add line',
	'adjustmentForm.removeLine': 'Remove',
	'adjustmentForm.emptyLines': 'Add at least one line.',

	'adjustmentForm.unitCost': 'Unit cost (Rp)',
	'adjustmentForm.reasonOpeningStock': 'Opening stock',
	'value.title': 'Inventory value',
	'value.description': 'Product and component units in stock at their own cost, and materials at their moving-average cost (HPP), per warehouse. The table lists the material balances.',
	'value.total': 'Total inventory value',
	'value.productUnits': 'Product units',
	'value.componentUnits': 'Component units',
	'value.materials': 'Materials',
	'value.split': '{{products}} product units · {{components}} component units · {{balances}} material balances',
	'value.allWarehouses': 'All warehouses',
	'value.search': 'Search material SKU or name…',
	'value.empty': 'No material on hand.',
	'value.item': 'Material',
	'value.warehouse': 'Warehouse',
	'value.quantity': 'On hand',
	'value.averageCost': 'Average cost',
	'value.totalValue': 'Value',
} as const;

export default inventory;
