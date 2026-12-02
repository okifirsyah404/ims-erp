/** Email transaksional (verifikasi, reset kata sandi) yang dikirim backend. */
const email = {
	'verification.subject': 'Verifikasi alamat email Anda',
	'verification.greeting': 'Hai {{name}},',
	'verification.body':
		'Selamat datang di {{app}}. Silakan konfirmasi alamat email Anda dengan menekan tombol di bawah. Tautan kedaluwarsa bersama permintaan verifikasinya.',
	'verification.action': 'Verifikasi email',
	'verification.fallback':
		'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	'resetPassword.subject': 'Atur ulang kata sandi Anda',
	'resetPassword.greeting': 'Hai {{name}},',
	'resetPassword.body':
		'Kami menerima permintaan untuk mengatur ulang kata sandi akun {{app}} Anda. Tekan tombol di bawah untuk memilih kata sandi baru. Jika Anda tidak meminta ini, abaikan email ini.',
	'resetPassword.action': 'Atur ulang kata sandi',
	'resetPassword.fallback':
		'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	// Undangan aplikasi (invitation.type = 'app'): undangan membuat akun di
	// aplikasi — tanpa konteks organisasi.
	'appInvitation.subject': 'Anda diundang membuat akun {{app}} Anda',
	'appInvitation.greeting': 'Hai {{name}},',
	'appInvitation.body':
		'Anda diundang untuk membuat akun di {{app}}. Terima undangan ini untuk menyiapkan akun Anda dan mulai menggunakan aplikasi.',
	'appInvitation.action': 'Buat akun',
	'appInvitation.fallback':
		'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	// Undangan portal pelanggan (ERP-0022): tautan untuk membuat kata sandi
	// pertama di portal pelanggan.
	'portalInvitation.subject': 'Akun portal pelanggan {{app}} Anda',
	'portalInvitation.greeting': 'Hai {{name}},',
	'portalInvitation.body':
		'Akun Anda di portal pelanggan {{app}} sudah dibuat. Di sana Anda dapat memantau proyek, garansi, dan tiket servis Anda. Buat kata sandi untuk masuk. Tautan berlaku 3 hari.',
	'portalInvitation.action': 'Buat kata sandi',
	'portalInvitation.fallback':
		'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	// Kode pendaftaran portal pelanggan (ERP-0022): memverifikasi email
	// pelanggan individu yang mendaftar.
	'portalSignupCode.subject': '{{code}} adalah kode portal {{app}} Anda',
	'portalSignupCode.greeting': 'Hai {{name}},',
	'portalSignupCode.body': 'Gunakan kode ini untuk menyelesaikan pembuatan akun portal pelanggan {{app}} Anda.',
	'portalSignupCode.expiry': 'Kode berlaku 10 menit. Jika Anda tidak mendaftar, abaikan email ini.',

	// Kredensial akun pelanggan (ERP-0114): staf membuat akun dengan kata
	// sandi bawaan yang wajib diganti saat pertama kali masuk.
	'customerCredentials.subject': 'Akun pelanggan {{app}} Anda',
	'customerCredentials.greeting': 'Hai {{name}},',
	'customerCredentials.body': 'Akun pelanggan {{app}} untuk Anda sudah dibuat. Masuk ke portal pelanggan dengan data berikut.',
	'customerCredentials.username': 'Nama pengguna',
	'customerCredentials.password': 'Kata sandi',
	'customerCredentials.changeNotice': 'Demi keamanan, Anda akan diminta mengganti kata sandi ini saat pertama kali masuk.',
	'customerCredentials.action': 'Masuk',

	// Undangan organisasi (invitation.type = 'org'): undangan bergabung ke
	// organisasi tertentu dengan peran.
	'organizationInvitation.subject':
		'Anda diundang untuk bergabung dengan {{organization}}',
	'organizationInvitation.greeting': 'Hai {{name}},',
	'organizationInvitation.intro':
		'Anda diundang untuk bergabung dengan {{organization}} di {{app}} sebagai {{role}}. Terima undangan ini untuk membuat akun Anda dan mulai berkolaborasi.',
	'organizationInvitation.expires':
		'Undangan ini kedaluwarsa pada {{expiresAt}}.',
	'organizationInvitation.action': 'Terima undangan',
	'organizationInvitation.fallback':
		'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	// Undangan portal investor (invitation.type = 'investor', ERP-0254).
	'investorInvitation.subject': 'Undangan portal investor {{app}} untuk Anda',
	'investorInvitation.greeting': 'Hai {{name}},',
	'investorInvitation.body':
		'Anda diundang ke portal investor {{app}}. Di sana Anda dapat memantau modal, pinjaman, dana proyek, dan bagi hasil Anda. Terima undangan ini untuk memilih nama pengguna dan kata sandi.',
	'investorInvitation.expires': 'Undangan ini kedaluwarsa pada {{expiresAt}}.',
	'investorInvitation.action': 'Terima undangan',
	'investorInvitation.fallback':
		'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	// Keputusan dana investor (ERP-0254, keputusan 16): satu email per keputusan.
	'investorFund.subject.received': 'Setoran {{code}} Anda sudah diterima',
	'investorFund.subject.rejected': 'Request {{code}} Anda ditolak',
	'investorFund.subject.approved': 'Penarikan {{code}} Anda disetujui',
	'investorFund.subject.paid': 'Penarikan {{code}} Anda sudah dibayar',
	'investorFund.greeting': 'Hai {{name}},',
	'investorFund.body.received': 'Setoran {{code}} sebesar {{amount}} sudah kami terima dan dihitung sebagai modal sejak {{date}}.',
	'investorFund.body.rejected': 'Request {{code}} sebesar {{amount}} ditolak. Alasan: {{reason}}',
	'investorFund.body.approved':
		'Penarikan {{code}} sebesar {{amount}} disetujui. Tim keuangan akan mentransfernya ke rekening bank Anda.',
	'investorFund.body.paid': 'Penarikan {{code}} sebesar {{amount}} sudah ditransfer pada {{date}}.',
	'investorFund.action': 'Buka portal investor',
	'investorFund.fallback': 'Jika tombol tidak berfungsi, salin dan tempel tautan ini ke peramban Anda:',

	// ERP-0254 (IV-9): kode yang mempercayai perangkat baru di portal investor.
	'investorDeviceCode.subject': '{{code}} adalah kode perangkat portal investor {{app}} Anda',
	'investorDeviceCode.greeting': 'Hai {{name}},',
	'investorDeviceCode.body': 'Gunakan kode ini untuk memverifikasi perangkat baru di portal investor {{app}}.',
	'investorDeviceCode.expiry':
		'Kode berlaku 5 menit. Jika Anda tidak baru saja masuk, segera ganti kata sandi Anda.',

	'footer.noReply':
		'Ini pesan otomatis dari {{app}}; balasan ke alamat ini tidak dipantau.',
} as const;

export default email;
