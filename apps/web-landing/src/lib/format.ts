import { formatIdr, rupiah } from "@ims-erp/common/money";

/**
 * "Rp 38.500.000" - matches the design's price formatting.
 *
 * `value` is whole rupiah (the public API contract); the shared money module
 * (ADR-0032) does the formatting, without sen. Not a number prints "—".
 */
export function formatRupiah(value: number): string {
  if (!Number.isFinite(value)) return formatIdr(Number.NaN);
  return formatIdr(rupiah(Math.round(value)), { fraction: "none", prefix: "space" });
}