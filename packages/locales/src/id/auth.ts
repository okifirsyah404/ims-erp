import type auth from '../en/auth';

/** Indonesian — mirrors `en/auth` keys exactly (values are free-form). */
const auth_: Record<keyof typeof auth, string> = {
	'login.title': 'Selamat datang kembali',
	'login.subtitle': 'Masuk ke akun {{app}} Anda',
	'login.identifier': 'Nama pengguna atau email',
	'login.identifierPlaceholder': 'Nama pengguna atau email kantor, mis. budi.santoso',
	// U-11: investor masuk dengan email pribadi, bukan email kantor.
	'login.identifierPlaceholderInvestor': 'Nama pengguna atau email, mis. budi@gmail.com',
	'login.passwordPlaceholder': 'Kata sandi Anda',
	'login.showPassword': 'Tampilkan kata sandi',
	'login.hidePassword': 'Sembunyikan kata sandi',
	// U-11 (E1): identitas per aplikasi di halaman masuk dan tautan antaraplikasi.
	'login.otherApps': 'Salah aplikasi? Masuk ke:',
	'brand.admin.name': 'Admin ERP',
	'brand.admin.audience': 'Untuk staf kantor: penjualan, pembelian, gudang, keuangan, dan SDM.',
	'brand.employee.name': 'Portal Karyawan',
	'brand.employee.audience': 'Untuk teknisi dan karyawan lapangan: absensi, tugas, laporan kerja, cuti, dan slip gaji.',
	'brand.investor.name': 'Portal Investor',
	'brand.investor.audience': 'Untuk investor: modal, bagi hasil, laporan, dan pengajuan dana.',
	// Still used by the forgot-password form (email-only flow).
	'login.email': 'Email',
	'login.emailPlaceholder': 'm@example.com',
	'login.password': 'Kata sandi',
	'login.forgotPassword': 'Lupa kata sandi Anda?',
	'login.submit': 'Masuk',
	'login.submitting': 'Sedang masuk…',
	'login.invalidCredentials': 'Email/username atau kata sandi salah',
	'login.accountDeactivated': 'Akun ini dinonaktifkan. Hubungi Pemilik.',
	'login.invitationPending':
		'Akun ini belum siap dipakai. Selesaikan undangan dari tautan yang dikirim ke email Anda.',
	'login.noAccess': 'Akun ini tidak memiliki akses ke ERP. Hubungi administrator.',
	'login.banned': 'Akun ini diblokir. Hubungi administrator.',
	'login.tooManyAttempts': 'Terlalu banyak percobaan masuk. Tunggu beberapa menit, lalu coba lagi.',

	// B-51 (B51-7): Teknisi dan Pekerja Lepas yang punya data karyawan.
	'employeePortal.title': 'Gunakan portal karyawan',
	'employeePortal.body':
		'Pekerjaan Anda (absensi, tugas, check-in lokasi, laporan kerja) ada di portal karyawan. Masuk di sana dengan akun yang sama.',
	'employeePortal.open': 'Buka portal karyawan',
	'employeePortal.signOut': 'Keluar',

	'forgot.title': 'Lupa kata sandi Anda?',
	'forgot.subtitle':
		'Masukkan email Anda dan kami akan mengirimkan tautan reset',
	'forgot.sent':
		'Jika akun dengan email tersebut ada, tautan reset kata sandi telah dikirim. Periksa kotak masuk Anda.',
	'forgot.submit': 'Kirim tautan reset',
	'forgot.submitting': 'Mengirim…',
	'forgot.backToLogin': 'Kembali ke halaman masuk',

	'reset.title': 'Reset kata sandi Anda',
	'reset.subtitle': 'Pilih kata sandi baru untuk akun Anda',
	'reset.newPassword': 'Kata sandi baru',
	'reset.confirmPassword': 'Konfirmasi kata sandi',
	'reset.passwordHint': 'Minimal 8 karakter.',
	'reset.submit': 'Reset kata sandi',
	'reset.submitting': 'Mereset…',
	'reset.requestNewLink': 'Minta tautan reset baru',
	'reset.mismatch': 'Kata sandi tidak cocok',
	'reset.invalidLink': 'Tautan reset tidak valid atau kedaluwarsa',
};

export default auth_;
