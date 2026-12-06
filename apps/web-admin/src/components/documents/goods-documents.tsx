import { useTranslation } from 'react-i18next';

import { DocFields, DocNotes, DocSignatures, PrintDocument, docCell, qty } from '@/components/documents/print-parts';
import type { TCompanyProfile } from '@/lib/company-api';
import { formatBusinessDateLong, formatIdr } from '@/lib/format';
import type { TGoodsReceiptDetail } from '@/lib/goods-receipt-api';
import type { TPurchaseReturnDetail } from '@/lib/purchase-return-api';
import type { TSalesOrderDetail } from '@/lib/sales-order-api';
import type { TSalesReturnDetail } from '@/lib/sales-return-api';

/**
 * Print documents of B-37 that list goods: sales order, goods receipt (BPB),
 * purchase return and sales return. Same frame as the receipt
 * ({@link PrintDocument}); no company sample exists for them (NM-11), so the
 * layout follows the delivery note and invoice prints.
 */

type TProfile = TCompanyProfile | null | undefined;

function rp(minor: number): string {
	return formatIdr(minor, { fraction: 'auto', prefix: 'space' });
}

const percent = (bps: number) => String(Number((bps / 100).toFixed(2)));

function useDocT() {
	const { i18n } = useTranslation();
	return { t: i18n.getFixedT('id', 'common'), ts: i18n.getFixedT('id', 'sales') };
}

function serialText(label: string, serials: string[] | null): string | null {
	return serials?.length ? `${label}: ${serials.join(', ')}` : null;
}

/** Item table: No., name (with serials), qty, unit, then the extra columns. */
function ItemsTable({
	head,
	rows,
}: {
	head: { label: string; className?: string }[];
	rows: { key: string; cells: React.ReactNode[] }[];
}) {
	return (
		<table className='mt-4 w-full border-collapse'>
			<thead>
				<tr className='bg-[#eef1f5] text-left font-bold'>
					{head.map((column) => (
						<th key={column.label} className={`${docCell} ${column.className ?? ''}`}>
							{column.label}
						</th>
					))}
				</tr>
			</thead>
			<tbody>
				{rows.map((row) => (
					<tr key={row.key} className='[break-inside:avoid]'>
						{row.cells.map((cell, index) => (
							<td key={index} className={`${docCell} ${head[index]?.className ?? ''}`}>
								{cell}
							</td>
						))}
					</tr>
				))}
			</tbody>
		</table>
	);
}

function ItemName({ name, extra }: { name: string; extra?: (string | null | undefined)[] }) {
	const lines = (extra ?? []).filter(Boolean);
	return (
		<>
			<div>{name}</div>
			{lines.length > 0 && <div className='whitespace-pre-line text-[8.5pt]'>{lines.join('\n')}</div>}
		</>
	);
}

/** Sales order print (B-37). Cancelled orders are stamped "DIBATALKAN". */
export function SalesOrderDocument({ order, profile }: { order: TSalesOrderDetail; profile: TProfile }) {
	const { t } = useDocT();
	const customer = order.customerSnapshot;
	const right = 'text-right';
	return (
		<PrintDocument profile={profile} title={t('printDoc.so.title')} cancelled={order.status === 'cancelled'}>
			<DocFields
				rows={[
					[t('printDoc.number'), order.code],
					[t('printDoc.date'), formatBusinessDateLong(order.orderDate, 'id')],
					[t('printDoc.customer'), customer.name],
					[t('printDoc.so.quotation'), order.quotationCode],
					[t('printDoc.address'), [customer.addressLine, customer.postalCode].filter(Boolean).join(' ')],
					[t('printDoc.so.customerPo'), order.customerPoNumber],
					[t('printDoc.so.attention'), order.attention],
					[t('printDoc.so.deliveryDate'), order.deliveryDate ? formatBusinessDateLong(order.deliveryDate, 'id') : null],
					[t('printDoc.so.subject'), order.title],
					[t('printDoc.so.paymentTerms'), order.paymentTerms],
				]}
			/>
			<ItemsTable
				head={[
					{ label: t('printDoc.no'), className: 'w-[6%]' },
					{ label: t('printDoc.item') },
					{ label: t('printDoc.qty'), className: 'w-[9%] text-right' },
					{ label: t('printDoc.unit'), className: 'w-[9%]' },
					{ label: t('printDoc.so.unitPrice'), className: 'w-[17%] text-right' },
					{ label: t('printDoc.so.lineTotal'), className: 'w-[18%] text-right' },
				]}
				rows={order.items.map((item, index) => ({
					key: item.id,
					cells: [index + 1, <ItemName key='n' name={item.name} extra={[item.specification]} />, qty(item.quantity), item.unit, rp(item.unitPrice), rp(item.lineTotal)],
				}))}
			/>
			<table className='mt-3 ml-auto w-[50%] border-collapse [break-inside:avoid]'>
				<tbody>
					<tr>
						<td className={docCell}>{t('printDoc.so.subtotal')}</td>
						<td className={`${docCell} ${right}`}>{rp(order.subtotal)}</td>
					</tr>
					{order.discountTotal > 0 && (
						<tr>
							<td className={docCell}>{t('printDoc.so.discount')}</td>
							<td className={`${docCell} ${right}`}>{rp(order.discountTotal)}</td>
						</tr>
					)}
					{order.vatEnabled && (
						<tr>
							<td className={docCell}>{t('printDoc.so.vat', { percent: percent(order.vatRateBps) })}</td>
							<td className={`${docCell} ${right}`}>{rp(order.taxTotal)}</td>
						</tr>
					)}
					<tr className='font-bold'>
						<td className={docCell}>{t('printDoc.so.grandTotal')}</td>
						<td className={`${docCell} ${right}`}>{rp(order.grandTotal)}</td>
					</tr>
				</tbody>
			</table>
			<DocNotes label={t('printDoc.notes')} text={order.status === 'cancelled' ? order.cancellationReason : order.notes} />
			<DocSignatures
				slots={[
					{ label: t('printDoc.preparedBy'), name: order.salesPerson?.name },
					{ label: t('printDoc.approvedBy'), name: profile?.signatoryName, title: profile?.signatoryTitle },
					{ label: t('printDoc.customer'), name: customer.name },
				]}
			/>
		</PrintDocument>
	);
}

/** Goods receipt (BPB) print (B-37). */
export function GoodsReceiptDocument({ receipt, profile }: { receipt: TGoodsReceiptDetail; profile: TProfile }) {
	const { t } = useDocT();
	const place = [receipt.warehouse?.name, receipt.bin ? receipt.bin.name ?? receipt.bin.code : null].filter(Boolean).join(' / ');
	return (
		<PrintDocument profile={profile} title={t('printDoc.gr.title')}>
			<DocFields
				rows={[
					[t('printDoc.number'), receipt.code],
					[t('printDoc.date'), formatBusinessDateLong(receipt.receiptDate, 'id')],
					[t('printDoc.supplier'), receipt.supplierName],
					[t('printDoc.gr.po'), receipt.purchaseOrderCode],
					[t('printDoc.warehouse'), place],
					[t('printDoc.gr.deliveryRef'), receipt.supplierDeliveryRef],
				]}
			/>
			<ItemsTable
				head={[
					{ label: t('printDoc.no'), className: 'w-[6%]' },
					{ label: t('printDoc.sku'), className: 'w-[16%]' },
					{ label: t('printDoc.item') },
					{ label: t('printDoc.qty'), className: 'w-[10%] text-right' },
					{ label: t('printDoc.unit'), className: 'w-[10%]' },
				]}
				rows={receipt.items.map((item, index) => ({
					key: item.id,
					cells: [index + 1, item.sku, <ItemName key='n' name={item.name} extra={[serialText(t('printDoc.serials'), item.serialNumbers)]} />, qty(item.quantity), item.unit],
				}))}
			/>
			<DocNotes label={t('printDoc.notes')} text={receipt.notes} />
			<DocSignatures
				slots={[
					{ label: t('printDoc.handedBy'), name: receipt.supplierName },
					{ label: t('printDoc.receivedBy') },
					{ label: t('printDoc.acknowledgedBy'), name: profile?.signatoryName, title: profile?.signatoryTitle },
				]}
			/>
		</PrintDocument>
	);
}

/** Purchase return letter to the supplier (B-37); goes with the goods. */
export function PurchaseReturnDocument({ purchaseReturn, profile }: { purchaseReturn: TPurchaseReturnDetail; profile: TProfile }) {
	const { t } = useDocT();
	return (
		<PrintDocument profile={profile} title={t('printDoc.pr.title')} cancelled={purchaseReturn.status === 'cancelled'}>
			<DocFields
				rows={[
					[t('printDoc.number'), purchaseReturn.code],
					[t('printDoc.date'), formatBusinessDateLong(purchaseReturn.returnDate, 'id')],
					[t('printDoc.supplier'), purchaseReturn.supplierName],
					[t('printDoc.gr.po'), purchaseReturn.purchaseOrderCode],
					[t('printDoc.reason'), purchaseReturn.reason],
					[t('printDoc.pr.receipt'), purchaseReturn.goodsReceiptCode],
				]}
			/>
			<p className='mt-4'>{t('printDoc.pr.intro')}</p>
			<ItemsTable
				head={[
					{ label: t('printDoc.no'), className: 'w-[6%]' },
					{ label: t('printDoc.sku'), className: 'w-[16%]' },
					{ label: t('printDoc.item') },
					{ label: t('printDoc.qty'), className: 'w-[10%] text-right' },
					{ label: t('printDoc.unit'), className: 'w-[10%]' },
				]}
				rows={purchaseReturn.items.map((item, index) => ({
					key: item.id,
					cells: [index + 1, item.sku, <ItemName key='n' name={item.name} extra={[serialText(t('printDoc.serials'), item.serialNumbers)]} />, qty(item.quantity), item.unit],
				}))}
			/>
			<DocNotes label={t('printDoc.notes')} text={purchaseReturn.status === 'cancelled' ? purchaseReturn.cancelledReason : purchaseReturn.notes} />
			<DocSignatures
				slots={[
					{ label: t('printDoc.sentBy') },
					{ label: t('printDoc.receivedBy'), name: purchaseReturn.supplierName },
					{ label: t('printDoc.approvedBy'), name: profile?.signatoryName, title: profile?.signatoryTitle },
				]}
			/>
		</PrintDocument>
	);
}

/** Receipt for goods a customer returned (B-37). */
export function SalesReturnDocument({ salesReturn, profile }: { salesReturn: TSalesReturnDetail; profile: TProfile }) {
	const { t, ts } = useDocT();
	return (
		<PrintDocument profile={profile} title={t('printDoc.sr.title')} cancelled={salesReturn.status === 'cancelled'}>
			<DocFields
				rows={[
					[t('printDoc.number'), salesReturn.code],
					[t('printDoc.date'), formatBusinessDateLong(salesReturn.returnDate, 'id')],
					[t('printDoc.customer'), salesReturn.customerName],
					[t('printDoc.sr.order'), salesReturn.orderCode],
					[t('printDoc.reason'), salesReturn.reason],
					[t('printDoc.sr.delivery'), salesReturn.deliveryNoteCode],
				]}
			/>
			<p className='mt-4'>{t('printDoc.sr.intro')}</p>
			<ItemsTable
				head={[
					{ label: t('printDoc.no'), className: 'w-[6%]' },
					{ label: t('printDoc.item') },
					{ label: t('printDoc.qty'), className: 'w-[10%] text-right' },
					{ label: t('printDoc.unit'), className: 'w-[10%]' },
					{ label: t('printDoc.condition'), className: 'w-[16%]' },
				]}
				rows={salesReturn.items.map((item, index) => ({
					key: item.id,
					cells: [
						index + 1,
						<ItemName key='n' name={item.name} extra={[item.sku, serialText(t('printDoc.serials'), item.serialNumbers)]} />,
						qty(item.quantity),
						item.unit,
						item.condition ? ts(`returnCondition.${item.condition}` as const) : '-',
					],
				}))}
			/>
			<DocNotes label={t('printDoc.notes')} text={salesReturn.status === 'cancelled' ? salesReturn.cancelledReason : salesReturn.notes} />
			<DocSignatures
				slots={[
					{ label: t('printDoc.handedBy'), name: salesReturn.customerName },
					{ label: t('printDoc.receivedBy') },
				]}
			/>
		</PrintDocument>
	);
}
