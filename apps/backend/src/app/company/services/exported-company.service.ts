import type { TTx } from '@drizzle/types';
import { documentImageUrl } from '@providers/s3/document-image';
import { type IObjectStorage, OBJECT_STORAGE_TOKEN } from '@providers/s3/object-storage';
import { inject, injectable } from 'tsyringe';
import {
	COMPANY_CONTACT_REPOSITORY_TOKEN,
	COMPANY_PROFILE_REPOSITORY_TOKEN,
	LETTERHEAD_REPOSITORY_TOKEN,
} from '../constants/di';
import { ADDRESS_SERVICE_TOKEN } from '@app/location/constants/di';
import type { AddressService } from '@app/location/services/address.service';
import type { TCompanyProfileSnapshot } from '../contracts/company.contract';
import type {
	ICompanyContactRepository,
	ICompanyProfileRepository,
	ILetterheadRepository,
	TCompanyProfileRecord,
} from '../contracts/company.repository.interface';
import type { TLetterheadPrint } from '../contracts/letterhead.contract';
import { CompanyProfileRequiredError, LetterheadNotFoundError } from '../errors/company.errors';
import { toSnapshot } from '../utils/profile-mapper';

/**
 * Repository-only facade over the company profile.
 *
 * @remarks
 * Every module that prints or numbers documents reads the letterhead and the
 * `{COMPANY}` document code here and never touches `company.*` tables.
 * Depends only on repositories, so a consumer that itself depends on many
 * modules cannot create a cycle. `tx` lets a caller read inside its own
 * transaction (e.g. a number allocated while a document is created).
 */
@injectable()
export class ExportedCompanyService {
	constructor(
		@inject(COMPANY_PROFILE_REPOSITORY_TOKEN)
		private readonly profiles: ICompanyProfileRepository,
		@inject(ADDRESS_SERVICE_TOKEN)
		private readonly addresses: Pick<AddressService, 'listByOwner'>,
		@inject(COMPANY_CONTACT_REPOSITORY_TOKEN)
		private readonly contacts: ICompanyContactRepository,
		@inject(LETTERHEAD_REPOSITORY_TOKEN)
		private readonly letterheads: ILetterheadRepository,
		@inject(OBJECT_STORAGE_TOKEN)
		private readonly storage: Pick<IObjectStorage, 'presignGet'>,
	) {}

	private async record(tx?: TTx): Promise<TCompanyProfileRecord | null> {
		const profile = await this.profiles.find(tx);
		if (!profile) return null;
		const [addresses, contacts] = await Promise.all([
			this.addresses.listByOwner('company', profile.id, tx),
			this.contacts.findAll(tx),
		]);
		return { profile, address: addresses[0] ?? null, contacts };
	}

	/** The letterhead: profile, primary address and primary contacts; `null` before the first save. */
	async getLetterhead(tx?: TTx): Promise<TCompanyProfileSnapshot | null> {
		const record = await this.record(tx);
		return record ? toSnapshot(record) : null;
	}

	/** The `{COMPANY}` token of document numbers (e.g. `IMS`); `null` before the first save. */
	async getDocumentCode(tx?: TTx): Promise<string | null> {
		return (await this.profiles.find(tx))?.documentCode ?? null;
	}

	/**
	 * The `{COMPANY}` token, or an error when the profile was never saved —
	 * what numbering needs, because a document number cannot be issued without it.
	 *
	 * @throws {CompanyProfileRequiredError} Before the profile was first saved
	 */
	async requireDocumentCode(tx?: TTx): Promise<string> {
		const code = await this.getDocumentCode(tx);
		if (!code) throw new CompanyProfileRequiredError();
		return code;
	}

	/** Display name for user-facing surfaces: `tradingName ?? legalName`. */
	async getDisplayName(): Promise<string | null> {
		const profile = await this.profiles.find();
		return profile ? (profile.tradingName ?? profile.legalName) : null;
	}

	/**
	 * Checks a letterhead a document is about to reference (ERP-0165).
	 *
	 * @throws {LetterheadNotFoundError} No live letterhead with this id
	 */
	async assertLetterhead(id: string): Promise<void> {
		if (!(await this.letterheads.findLive(id))) throw new LetterheadNotFoundError();
	}

	/**
	 * The letterhead a document prints with: the one it picked (even when it
	 * was deleted since), else the live default, else `null` (the generated
	 * header). Image URLs are short-lived inline links.
	 */
	async getLetterheadForPrint(id: string | null): Promise<TLetterheadPrint | null> {
		const row = (id ? await this.letterheads.findAny(id) : null) ?? (await this.letterheads.findDefault());
		if (!row) return null;
		return {
			id: row.id,
			name: row.name,
			headerUrl: documentImageUrl(this.storage, row.headerObjectKey),
			footerUrl: documentImageUrl(this.storage, row.footerObjectKey),
		};
	}
}
