/** Lonceng notifikasi dalam aplikasi dan teks templatnya (ERP-0047). */
const notifications = {
	'title': 'Notifikasi',
	'unreadLabel': 'Notifikasi, {{count}} belum dibaca',
	'markAllRead': 'Tandai semua dibaca',
	'empty': 'Belum ada notifikasi',
	'loadFailed': 'Tidak dapat memuat notifikasi',
	'offline': 'Pembaruan langsung tidak tersedia',

	// Dirender dari `templateCode` + `variables`; teks Inggris yang tersimpan di
	// server hanya cadangan untuk kode yang tidak dikenal bundel ini. Nama kunci
	// camelCase, bukan snake_case milik kode: kunci bertipe i18next memperlakukan
	// `_` sebagai sufiks plural dan akan menolak `template.org.member_added.title`.
	'template.org.memberAdded.title': 'Anda bergabung dengan {{organizationName}}',
	'template.org.memberAdded.body':
		'Anda ditambahkan ke {{organizationName}} sebagai {{role}}.',
	'template.org.orgCreated.title': '{{organizationName}} siap',
	'template.org.orgCreated.body':
		'Anda membuat {{organizationName}}. Undang tim Anda untuk memulai.',
	'template.sales.invoiceIssued.title': 'Invoice {{invoiceNumber}} diterbitkan',
	'template.sales.invoiceIssued.body':
		'Invoice {{invoiceNumber}} untuk {{customerName}} diterbitkan sebesar {{amount}}.',
	'template.document.signatureRequested.title':
		'Tanda tangan diminta: {{documentName}}',
	'template.document.signatureRequested.body':
		'{{requesterName}} meminta tanda tangan Anda pada {{documentName}}.',
	'template.document.signatureSigned.title':
		'Dokumen ditandatangani: {{documentName}}',
	'template.document.signatureSigned.body':
		'{{signerName}} menandatangani {{documentName}}.',
	'template.document.signatureDeclined.title':
		'Tanda tangan ditolak: {{documentName}}',
	'template.document.signatureDeclined.body':
		'{{signerName}} menolak menandatangani {{documentName}}.',
	'template.hr.taskAssigned.title': 'Tugas baru: {{title}}',
	'template.hr.taskAssigned.body':
		'Anda diberi tugas {{title}} dengan tenggat {{dueDate}}.',
	'template.hr.leaveDecided.title':
		'Pengajuan {{requestType}} Anda {{decision}}',
	'template.hr.leaveDecided.body':
		'Pengajuan {{requestType}} Anda untuk {{period}} {{decision}}.',
	'template.project.attendanceRecorded.title':
		'Absensi tercatat di {{projectName}}',
	'template.project.attendanceRecorded.body':
		'{{employeeName}} check-in di {{projectName}} pada {{checkedAt}}.',
	'template.hr.payrollDraftReady.title': 'Penggajian {{period}} siap disetujui',
	'template.hr.payrollDraftReady.body': 'Proses hari gajian membuat {{records}} draf gaji untuk {{period}}.',
	'template.hr.payslipReady.title': 'Slip gaji {{period}} tersedia',
	'template.hr.payslipReady.body': 'Slip gaji {{period}} dapat diunduh dari halaman akun Anda.',
	'template.hr.workReportMissing.title': 'Laporan harian {{date}} belum diisi',
	'template.project.taskAssigned.title': 'Tugas baru: {{title}}',
	'template.project.taskAssigned.body': 'Anda diberi tugas {{title}} di proyek {{projectCode}} dengan tenggat {{dueDate}}. Buka dari menu Proyek.',
	'template.project.taskDue.title': 'Tenggat besok: {{title}}',
	'template.project.taskDue.body': 'Tugas {{title}} di proyek {{projectCode}} jatuh tempo {{dueDate}}.',
	'template.task.due.title': 'Tenggat besok: {{title}}',
	'template.task.due.body': 'Tugas {{title}} jatuh tempo {{dueDate}}.',
	'template.automation.businessEvent.leadCreated.title': 'Lead baru {{reference}}',
	'template.automation.businessEvent.leadCreated.body': 'Lead baru {{reference}} dicatat untuk Anda.',
	'template.automation.businessEvent.leadFollowUpDue.title': 'Tindak lanjut lead {{reference}}',
	'template.automation.businessEvent.leadFollowUpDue.body': 'Tindak lanjut lead {{reference}} sudah jatuh tempo.',
	'template.automation.businessEvent.quotationFollowUpDue.title': 'Tindak lanjut penawaran {{reference}}',
	'template.automation.businessEvent.quotationFollowUpDue.body': 'Saatnya menindaklanjuti penawaran {{reference}} ke pelanggan.',
	'template.automation.businessEvent.licenseDue.title': 'Lisensi {{reference}} segera berakhir',
	'template.automation.businessEvent.licenseDue.body': 'Kontrak lisensi {{reference}} akan atau sudah berakhir; siapkan perpanjangannya.',
	'template.automation.businessEvent.supplierBillDue.title': 'Tagihan pemasok {{reference}} jatuh tempo',
	'template.automation.businessEvent.supplierBillDue.body': 'Tagihan pemasok {{reference}} segera atau sudah jatuh tempo.',
	'template.automation.businessEvent.serviceTicketUpdated.title': 'Tiket {{reference}} diperbarui',
	'template.automation.businessEvent.serviceTicketUpdated.body': 'Tiket layanan {{reference}} yang Anda tangani diperbarui.',
	'template.automation.businessEvent.quotationSubmitted.title': 'Penawaran {{reference}} menunggu persetujuan',
	'template.automation.businessEvent.quotationSubmitted.body': 'Penawaran {{reference}} diajukan dan menunggu persetujuan Anda.',
	'template.hr.workReportMissing.body': 'Laporan kerja harian {{date}} belum diisi. Isi dari halaman Laporan harian.',
	'template.investor.requestSubmitted.title': 'Request investor baru {{code}}',
	'template.investor.requestSubmitted.bodyIn': '{{investorName}} mengajukan tambah modal {{code}} sebesar {{amount}}. Cek transfernya lalu putuskan.',
	'template.investor.requestSubmitted.bodyOut': '{{investorName}} mengajukan penarikan modal {{code}} sebesar {{amount}}. Setujui atau tolak.',
	'template.investor.installmentDue.title': 'Cicilan pinjaman jatuh tempo {{dueDate}}',
	'template.investor.installmentDue.body':
		'Cicilan ke-{{sequence}} pinjaman {{agreementCode}} ({{investorName}}) sebesar {{amount}} jatuh tempo pada {{dueDate}}.',
} as const;

export default notifications;
