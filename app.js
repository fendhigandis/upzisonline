// =========================================================================
// 1. INISIALISASI FIREBASE & AUTHENTICATION
// =========================================================================
const firebaseConfig = {
    apiKey: "AIzaSyDT38-hADO7UhE31gRbBQ9_zOfu-N5PbzA",
    authDomain: "bumdes-karang-makmur.firebaseapp.com",
    databaseURL: "https://bumdes-karang-makmur-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "bumdes-karang-makmur",
    storageBucket: "bumdes-karang-makmur.firebasestorage.app",
    messagingSenderId: "292265079535",
    appId: "1:292265079535:web:9de0c7e448ca56965fa11a",
    measurementId: "G-97S2Z1C58Z"
};
// Inisialisasi Firebase
firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();
const rdb = firebase.database();
// PENAMBAHAN: Firebase Storage untuk menyimpan berkas legal BUMDes (AD/ART/SK/Perdes/NPWP/dll)
const storageBumdes = firebase.storage();
// Instance Firebase kedua khusus untuk membuat akun baru (unit usaha)
// tanpa membuat sesi Admin yang sedang login ikut ter-logout/tergantikan.
function getSecondaryAuth() {
    let secondaryApp;
    try {
        secondaryApp = firebase.app("SecondaryAuthApp");
    } catch (e) {
        secondaryApp = firebase.initializeApp(firebaseConfig, "SecondaryAuthApp");
    }
    return secondaryApp.auth();
}
// =========================================================================
// 2. VARIABEL GLOBAL & STATE APLIKASI
// =========================================================================
let currentUser = JSON.parse(sessionStorage.getItem('siak_bumdes_session')) || null;
let unitUsahaData = [];
let aksesUnitData = []; // Menyimpan daftar akun akses per unit usaha (dari koleksi "unitAccounts")
let editUnitDocId = null; // ID unit usaha yang sedang diedit lewat modal Edit Unit
let asetTetapData = [];
let historiModalData = [];
let riwayatJurnal = [];
let logAktivitasData = [];
let userAccounts = [];
let chartKeuanganInstance = null;
let dokumenLegalData = []; // Menyimpan daftar berkas legal BUMDes (AD/ART/SK/Perdes/NPWP/dll) dari koleksi "dokumenLegal"
let profilBUMDes = {
    nama: 'KARANG MAKMUR', sk: 'Perdes No. 04 Tahun 2021', jabatanAwal: '2024', jabatanAkhir: '2029',
    penasihat: 'Kepala Desa', pengawas: 'Ketua Pengawas BPD', direktur: 'Muhamad Efendhi, S. Ak',
    sekretaris: 'Sekretaris BUMDes', bendahara: 'Bendahara BUMDes', foto: 'logo.png', kodeAkses: '1234',
    kontakWA: '', alamat: 'Desa Karangdowo Kecamatan Weleri Kabupaten Kendal', anggotaLain: [],
    // PENAMBAHAN: nama pejabat pengesahan LPJ (Kepala Desa & Ketua BPD), terpisah dari struktur internal pengurus BUMDes
    kepalaDesa: '', ketuaBPD: ''
};
let historiTutupBukuData = [];
// PERBAIKAN: penanda agar listener realtime Firestore hanya dipasang sekali per sesi
let listenerRealtimeAktif = false;
// PENAMBAHAN: state untuk fitur Laporan Perubahan Ekuitas, Data Pembanding Tahun Lalu, & Catatan Pengawasan
let riwayatJurnalTahunLalu = []; // Data jurnal tahun sebelumnya (khusus kolom pembanding pada Laba Rugi/Neraca/Arus Kas)
let pengawasanData = []; // Catatan hasil pengawasan Badan Pengawas (koleksi "pengawasan")
let jurnalSortDir = 'asc'; // Arah sortir kolom Tanggal pada tabel Jurnal Umum ('asc' / 'desc')
const KATEGORI_PADES = 'Pembagian Laba PADes'; // dicatat oleh Bendahara Umum (bukan unit usaha)
let padesConfigList = JSON.parse(localStorage.getItem('siak_pades_list')) || [
    { ket: 'PADes (Kas Desa)', persen: 40, warna: 'text-success' },
    { ket: 'Cadangan Modal BUMDes', persen: 30, warna: 'text-primary' },
    { ket: 'Bonus Pengurus & Pegawai', persen: 20, warna: 'text-warning' },
    { ket: 'Dana Sosial & Pembinaan', persen: 10, warna: 'text-info' }
];
// =========================================================================
// 3. FUNGSI UTILITAS & NOTIFIKASI
// =========================================================================
function playBeepSound() {
    try {
        let audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        let oscillator = audioCtx.createOscillator();
        let gainNode = audioCtx.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(880, audioCtx.currentTime); 
        gainNode.gain.setValueAtTime(0.05, audioCtx.currentTime); 
        oscillator.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        oscillator.start(); oscillator.stop(audioCtx.currentTime + 0.1); 
    } catch (e) { console.log("Audio API tidak didukung"); }
}
const Toast = Swal.mixin({
    toast: true, position: 'top-end', showConfirmButton: false, timer: 1500,
    timerProgressBar: true, background: '#ffffff', color: '#0f172a',
    customClass: { popup: 'rounded-3 shadow-lg border border-light' },
    didOpen: (toast) => {
        toast.onmouseenter = Swal.stopTimer; toast.onmouseleave = Swal.resumeTimer;
    }
});
const originalToastFire = Toast.fire;
Toast.fire = function(options) {
    if (options.icon === 'success' || options.icon === 'info') playBeepSound();
    return originalToastFire.call(Toast, options);
};
function escapeHtml(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[&<>"']/g, function(m) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[m];
    });
}
function formatTanggalIndo(tanggalStr) {
    if (!tanggalStr) return '-';
    let parts = tanggalStr.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return tanggalStr;
}
function formatRupiah(angka) { return new Intl.NumberFormat('id-ID').format(angka); }
function ambilAngka(teks) {
    if (typeof teks !== 'string') return parseFloat(teks) || 0;
    return parseFloat(teks.replace(/\./g, "").replace(/,/g, ".")) || 0;
}
function formatInputRupiah(e) {
    let value = e.target.value.replace(/[^,\d]/g, '');
    if(!value) { e.target.value = ''; return; }
    let split = value.split(',');
    let sisa = split[0].length % 3;
    let rupiah = split[0].substr(0, sisa);
    let ribuan = split[0].substr(sisa).match(/\d{3}/gi);
    if (ribuan) { let separator = sisa ? '.' : ''; rupiah += separator + ribuan.join('.'); }
    rupiah = split[1] != undefined ? rupiah + ',' + split[1] : rupiah;
    e.target.value = rupiah;
}
async function hashString(teks) {
    const encoder = new TextEncoder();
    const data = encoder.encode(teks);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}
function catatLog(kategori, detail) {
    let skrg = new Date();
    let formatWaktu = String(skrg.getDate()).padStart(2, '0') + '/' + String(skrg.getMonth() + 1).padStart(2, '0') + '/' + skrg.getFullYear() + ' ' + String(skrg.getHours()).padStart(2, '0') + ':' + String(skrg.getMinutes()).padStart(2, '0');
    let namaUser = currentUser ? `${currentUser.name} (${currentUser.role})` : 'System';
    db.collection("logs").add({ waktu: formatWaktu, waktuUnix: skrg.getTime(), user: namaUser, kategori: kategori, detail: detail }).catch(e => console.warn('Gagal mencatat log:', e.message));
}
// Cek Koneksi Realtime
rdb.ref(".info/connected").on("value", function(snap) {
    let lamp = document.getElementById('firebase-status-lamp');
    let container = document.getElementById('firebase-indicator-wrapper');
    if (snap.val() === true) {
        if (lamp) lamp.classList.add('connected');
        if (container) container.title = "Firebase Terhubung Aktif & Aman";
    } else {
        if (lamp) lamp.classList.remove('connected');
        if (container) container.title = "Firebase Terputus / Offline";
    }
});
// =========================================================================
// 4. AUTENTIKASI AMAN DENGAN FIREBASE AUTH (PERBAIKAN)
// =========================================================================
// ================= 1. FUNGSI LOGIN PINTAR (AUTO-REGISTER) =================
async function prosesLogin(e) {
    e.preventDefault();
    let emailLogin = document.getElementById('login-username').value.trim();
    let p = document.getElementById('login-password').value;
    Swal.fire({ 
        title: 'Otentikasi...', 
        text: 'Menghubungkan ke server BUMDes...', 
        allowOutsideClick: false, 
        didOpen: () => { Swal.showLoading(); }
    });
    let emailLower = emailLogin.toLowerCase();
    try {
        // Langkah 1: Coba login normal ke Firebase
        await auth.signInWithEmailAndPassword(emailLogin, p);
        await berhasilMasuk(emailLogin);
    } catch (error) {
        // Langkah 2: Jika belum terdaftar, hanya izinkan pendaftaran otomatis untuk
        // akun Super Admin ATAU akun yang memang sudah dibuatkan admin di menu
        // "Unit Usaha & Hak Akses" (tercatat di koleksi unitAccounts).
        if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-credential') {
            try {
                let isAdmin = emailLower === 'bumdes@karangmakmur.com';
                let akunTerdaftar = isAdmin;
                if (!isAdmin) {
                    let cekDoc = await db.collection("unitAccounts").doc(emailLower).get();
                    akunTerdaftar = cekDoc.exists;
                }
                if (!akunTerdaftar) {
                    Swal.fire({ icon: 'error', title: 'Akun Tidak Terdaftar', text: 'Username ini belum memiliki akses. Hubungi admin BUMDes untuk dibuatkan akun pada menu Unit Usaha & Hak Akses.' });
                    return;
                }
                await auth.createUserWithEmailAndPassword(emailLogin, p);
                await berhasilMasuk(emailLogin); // Langsung masuk setelah berhasil daftar otomatis
            } catch (regError) {
                // Jika gagal mendaftar karena email sudah ada, berarti passwordnya yang salah
                if (regError.code === 'auth/email-already-in-use') {
                    Swal.fire({ icon: 'error', title: 'Akses Ditolak!', text: 'Password yang Anda masukkan salah.' });
                } else {
                    Swal.fire({ icon: 'error', title: 'Gagal Akses!', text: regError.message });
                }
            }
        } else {
            Swal.fire({ icon: 'error', title: 'Akses Ditolak!', text: error.message });
        }
    }
}
// ================= 2. FUNGSI BANTUAN MASUK DASHBOARD =================
async function berhasilMasuk(emailLogin) {
    let emailLower = emailLogin.toLowerCase();
    let roleUser = 'Pengelola Unit';
    let namaUnit = 'Unit Usaha';
    let namaTampil = 'PENGELOLA';
    // Pengecekan Hak Akses
    if (emailLower === 'bumdes@karangmakmur.com') {
        roleUser = 'Super Admin';
        namaUnit = 'Semua';
        namaTampil = 'PENGURUS BUMDES';
    } else {
        try {
            // Ambil data unit dari akun resmi yang dibuat admin (koleksi unitAccounts)
            let akunDoc = await db.collection("unitAccounts").doc(emailLower).get();
            if (akunDoc.exists) {
                let dataAkun = akunDoc.data();
                if (dataAkun.aktif === false) {
                    Swal.fire({ icon: 'error', title: 'Akses Dinonaktifkan', text: 'Akun ini telah dinonaktifkan oleh admin BUMDes. Silakan hubungi pengurus untuk info lebih lanjut.' });
                    try { await auth.signOut(); } catch (e) {}
                    return;
                }
                namaUnit = dataAkun.unitNama || namaUnit;
                namaTampil = (dataAkun.unitNama || namaTampil).toUpperCase();
            } else if (emailLogin.includes('@')) {
                // Fallback untuk akun lama yang dibuat sebelum fitur ini ada
                namaTampil = emailLogin.split('@')[0].toUpperCase();
                namaUnit = namaTampil;
            }
        } catch (e) {
            if (emailLogin.includes('@')) { namaTampil = emailLogin.split('@')[0].toUpperCase(); namaUnit = namaTampil; }
        }
    }
    // Menyimpan sesi dan membuka UI
    currentUser = { name: namaTampil, role: roleUser, unit: namaUnit };
    sessionStorage.setItem('siak_bumdes_session', JSON.stringify(currentUser));
    catatLog('Autentikasi Login', `User '${currentUser.name}' berhasil masuk.`);
    Swal.close();
    inisialisasiSistemAkses();
    Toast.fire({ icon: 'success', title: `Selamat datang, ${currentUser.name}!` });
}
// ================= 2b. FUNGSI LOGOUT & LUPA PASSWORD =================
async function prosesLogout() {
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Keluar dari Aplikasi?', text: 'Anda harus login kembali untuk mengakses sistem.',
        showCancelButton: true, confirmButtonText: 'Ya, Keluar', cancelButtonText: 'Batal',
        confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    catatLog('Autentikasi Logout', `User '${currentUser ? currentUser.name : '-'}' keluar dari sistem.`);
    try { await auth.signOut(); } catch (e) { console.warn(e); }
    currentUser = null;
    sessionStorage.removeItem('siak_bumdes_session');
    inisialisasiSistemAkses();
    Toast.fire({ icon: 'info', title: 'Anda telah keluar.' });
}
async function mintaResetPasswordWA() {
    let emailLogin = document.getElementById('login-username').value.trim();
    if (!emailLogin || !emailLogin.includes('@')) {
        Swal.fire({ icon: 'warning', title: 'Isi Email Terlebih Dahulu', text: 'Ketikkan email/username Anda pada kolom login, lalu klik "Lupa Password?" kembali.' });
        return;
    }
    // Coba kirim link reset resmi via Firebase (jika akun terdaftar berbasis email valid)
    try { await auth.sendPasswordResetEmail(emailLogin); } catch (e) { /* diamkan, tetap arahkan ke WA admin */ }
    let noWA = (profilBUMDes.kontakWA || '').replace(/[^0-9]/g, '');
    let pesan = encodeURIComponent(`Assalamualaikum, saya ingin mengajukan reset password akun SIAK BUMDes atas email: ${emailLogin}`);
    if (noWA) {
        window.open(`https://wa.me/${noWA}?text=${pesan}`, '_blank');
        Toast.fire({ icon: 'info', title: 'Membuka WhatsApp admin...' });
    } else {
        Swal.fire({ icon: 'info', title: 'Hubungi Admin', text: 'Nomor WhatsApp admin belum diatur. Silakan hubungi pengurus BUMDes secara langsung untuk reset password, atau cek email Anda jika akun terdaftar via email valid.' });
    }
}
function inisialisasiSistemAkses() {
    if (!currentUser) {
        document.getElementById('dashboard-aplikasi').style.display = 'none';
        document.getElementById('halaman-login').style.display = 'flex';
        document.getElementById('mobile-nav-bar').style.display = 'none';
        return;
    }
    document.getElementById('halaman-login').style.display = 'none';
    document.getElementById('dashboard-aplikasi').style.display = 'flex';
    document.getElementById('mobile-nav-bar').style.display = 'flex';
    document.getElementById('user-display-name').innerText = currentUser.name;
    document.getElementById('user-display-role').innerText = `${currentUser.role} - ${currentUser.unit}`;
    if (currentUser.role !== 'Super Admin') {
        document.querySelectorAll('.menu-admin-only').forEach(el => el.style.display = 'none');
    } else {
        document.querySelectorAll('.menu-admin-only').forEach(el => el.style.display = '');
    }
    let inputTanggal = document.getElementById('input-tanggal');
    if (inputTanggal && !inputTanggal.value) inputTanggal.value = new Date().toISOString().slice(0, 10);
    // PERBAIKAN: aktifkan listener realtime Firestore hanya sekali agar seluruh data (jurnal,
    // unit usaha, aset, modal desa, profil, dll) benar-benar termuat & terupdate otomatis setelah login.
    if (!listenerRealtimeAktif) {
        inisialisasiFirebaseRealtimeListeners();
        listenerRealtimeAktif = true;
    }
    // Muat semua fungsi render UI
    renderProfilBUMDes(); renderUnitUsaha(); renderJurnalUmum(); 
    renderBukuBesar(); renderNeracaSaldo(); renderAsetTetap(); 
    hitungLabaRugi(); renderNeraca(); renderModalPades(); renderArusKas();
    renderRasioFinansial(); renderLogAktivitas(); renderHistoriTutupBuku(); renderCalkRingkasan();
    renderDokumenLegal();
    renderRingkasanLaporan(); renderArsipLaporan();
    renderBendaharaUmum(); renderRincianUnitKartu();
    buatGrafik();
}
// =========================================================================
// 5. NAVIGASI, UI, DAN MODAL INJECTION
// =========================================================================
function togglePassword(inputId, iconId) {
    let input = document.getElementById(inputId);
    let icon = document.getElementById(iconId);
    if (input.type === 'password') { input.type = 'text'; icon.classList.replace('fa-eye', 'fa-eye-slash'); } 
    else { input.type = 'password'; icon.classList.replace('fa-eye-slash', 'fa-eye'); }
}
function toggleSidebar() { document.getElementById('sidebar').classList.toggle('show-sidebar'); }
let pendingTabId = null, pendingTombol = null;
function bukaTab(idTab, tombol) {
    let menuKhususAdmin = ['tab-unit-usaha', 'tab-bukubesar', 'tab-neraca-saldo', 'tab-aset', 'tab-modal-pades', 'tab-labarugi', 'tab-neraca', 'tab-aruskas', 'tab-calk', 'tab-rasio', 'tab-audit-tahunan', 'tab-log-aktivitas', 'tab-profil-bumdes', 'tab-pengaturan', 'tab-lpj', 'tab-perubahan-ekuitas', 'tab-pengawasan', 'tab-ringkasan-laporan', 'tab-arsip', 'tab-bendahara-umum'];
    if (currentUser && currentUser.role !== 'Super Admin' && menuKhususAdmin.includes(idTab)) {
        Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Hanya Admin yang dapat mengakses menu ini.' }); return;
    }
    let menuTerkunci = ['tab-profil-bumdes', 'tab-unit-usaha', 'tab-pengaturan', 'tab-audit-tahunan'];
    if (!tombol) { let keyClass = idTab.replace('tab-', ''); tombol = document.querySelector(`.sidebar-menu .btn-nav-${keyClass}`); }
    if (menuTerkunci.includes(idTab)) {
        pendingTabId = idTab; pendingTombol = tombol;
        document.getElementById('input-pin-akses').value = '';
        new bootstrap.Modal(document.getElementById('modalPinAkses')).show(); return;
    }
    tampilkanTab(idTab, tombol);
}
async function verifikasiPinAkses() {
    let pinInput = document.getElementById('input-pin-akses').value.trim();
    let hashedInput = await hashString(pinInput);
    if (hashedInput === profilBUMDes.kodeAkses || pinInput === profilBUMDes.kodeAkses) {
        bootstrap.Modal.getInstance(document.getElementById('modalPinAkses')).hide();
        if (pendingTabId) { tampilkanTab(pendingTabId, pendingTombol); pendingTabId = null; pendingTombol = null; }
    } else {
        Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Kode PIN salah.' });
    }
}
function tampilkanTab(idTab, tombol) {
    document.querySelectorAll('.konten-tab').forEach(tab => tab.style.display = 'none');
    document.querySelectorAll('.sidebar-menu button').forEach(btn => btn.classList.remove('active'));
    let elemTarget = document.getElementById(idTab); if (elemTarget) elemTarget.style.display = 'block';
    if (tombol) tombol.classList.add('active');
    let judulTxt = tombol ? tombol.innerText.trim() : 'Dashboard';
    document.getElementById('judul-halaman').innerText = judulTxt;
    if (idTab === 'tab-ringkasan-laporan') renderRingkasanLaporan();
    if (idTab === 'tab-arsip') renderArsipLaporan();
    if (idTab === 'tab-bendahara-umum') { try { renderBendaharaUmum(); sesuaikanFormBU(); let tg = document.getElementById('bu-tanggal'); if (tg && !tg.value) tg.value = new Date().toISOString().slice(0, 10); } catch (e) { console.warn(e.message); } }
    if (idTab === 'tab-lpj') { try { isiPreviewLPJTambahan(); } catch (e) { console.warn(e.message); } }
    if (idTab === 'tab-input') { try { aturOpsiKategoriBendaharaUmum(); } catch (e) { console.warn(e.message); } }
    if (window.innerWidth <= 991) document.getElementById('sidebar').classList.remove('show-sidebar');
}
function bukaTabMobile(idTab, tombol) {
    document.querySelectorAll('.mobile-bottom-nav button').forEach(btn => btn.classList.remove('active'));
    tombol.classList.add('active');
    let keyClass = idTab.replace('tab-', '');
    let sidebarBtn = document.querySelector(`.sidebar-menu .btn-nav-${keyClass}`);
    bukaTab(idTab, sidebarBtn || tombol);
}
// Injeksi Modal ke dalam Body untuk menjaga kebersihan index.html
function injectModals() {
    const modalHTML = `
        <!-- Tambah Unit -->
        <div class="modal fade" id="modalTambahUnit" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold">Tambah Unit Usaha</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanUnitUsahaBaru(event)"><div class="mb-3"><label class="form-label small fw-bold">Nama Unit</label><input type="text" class="form-control" id="add-nama-unit" required></div><div class="mb-3"><label class="form-label small fw-bold">Pengelola</label><input type="text" class="form-control" id="add-pengelola-unit" required></div><div class="mb-3"><label class="form-label small fw-bold">Jabatan</label><input type="text" class="form-control" id="add-jabatan-unit" required></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);">Simpan Unit</button></form></div></div></div></div>
        <!-- Edit Unit -->
        <div class="modal fade" id="modalEditUnit" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold">Edit Unit Usaha</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanEditUnit(event)"><div class="mb-3"><label class="form-label small fw-bold">Nama Unit</label><input type="text" class="form-control" id="edit-nama-unit" required></div><div class="mb-3"><label class="form-label small fw-bold">Pengelola</label><input type="text" class="form-control" id="edit-pengelola-unit" required></div><div class="mb-3"><label class="form-label small fw-bold">Jabatan</label><input type="text" class="form-control" id="edit-jabatan-unit"></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);">Simpan Perubahan</button></form></div></div></div></div>
        <!-- Tambah Akun Akses Unit -->
        <div class="modal fade" id="modalTambahAkunUnit" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold">Buat Akun Akses Unit</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanAkunUnitBaru(event)"><div class="mb-3"><label class="form-label small fw-bold">Pilih Unit Usaha</label><select class="form-select" id="add-unit-akun" required></select></div><div class="mb-3"><label class="form-label small fw-bold">Username (format email)</label><input type="email" class="form-control" id="add-username-akun" placeholder="contoh: warungdesa@bumdes.id" required></div><div class="mb-3"><label class="form-label small fw-bold">Password</label><div class="input-group"><input type="password" class="form-control" id="add-password-akun" minlength="6" required autocomplete="new-password"><span class="input-group-text" style="cursor:pointer;" onclick="togglePassword('add-password-akun','toggle-icon-akun')"><i class="fas fa-eye text-muted" id="toggle-icon-akun"></i></span></div><small class="text-muted">Minimal 6 karakter. Akun ini hanya bisa melihat & input data untuk unitnya sendiri.</small></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);">Buat Akun</button></form></div></div></div></div>
        <!-- Tambah Aset -->
        <div class="modal fade" id="modalTambahAset" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold">Tambah Aset Tetap</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanAsetBaru(event)"><div class="mb-3"><label class="form-label small fw-bold">Nama Aset</label><input type="text" class="form-control" id="add-nama-aset" required></div><div class="mb-3"><label class="form-label small fw-bold">Jumlah Barang</label><input type="number" class="form-control" id="add-jumlah-aset" min="1" value="1" required></div><div class="mb-3"><label class="form-label small fw-bold">Pilih Unit</label><select class="form-select" id="add-unit-aset" required></select></div><div class="mb-3"><label class="form-label small fw-bold">Tahun Perolehan</label><input type="number" class="form-control" id="add-tahun-aset" value="2026" required></div><div class="mb-3"><label class="form-label small fw-bold">Harga Perolehan</label><input type="text" class="form-control input-rupiah" id="add-harga-aset" required></div><div class="mb-3"><label class="form-label small fw-bold">Masa Manfaat (Tahun)</label><select class="form-select" id="add-manfaat-aset" required><option value="4">4 Tahun (Elektronik)</option><option value="8">8 Tahun (Mesin/Kendaraan)</option><option value="20">20 Tahun (Bangunan)</option></select></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);">Simpan Aset</button></form></div></div></div></div>
        <!-- Tambah Modal Desa -->
        <div class="modal fade" id="modalTambahModal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold">Setor Penyertaan Modal</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanModalDesaBaru(event)"><div class="mb-3"><label class="form-label small fw-bold">Tahun Anggaran</label><input type="number" class="form-control" id="add-tahun-modal" value="2026" required></div><div class="mb-3"><label class="form-label small fw-bold">Sumber Dana</label><input type="text" class="form-control" id="add-sumber-modal" required></div><div class="mb-3"><label class="form-label small fw-bold">Keterangan</label><input type="text" class="form-control" id="add-keterangan-modal" placeholder="Contoh: Penyertaan Modal APBDes"></div><div class="mb-3"><label class="form-label small fw-bold">Nominal (Rp)</label><input type="text" class="form-control input-rupiah" id="add-nominal-modal" required></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);">Simpan Setoran</button></form></div></div></div></div>
        <!-- Tambah / Edit Anggota Pengurus Tambahan (Bagan Struktur) -->
        <div class="modal fade" id="modalAnggotaPengurus" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold" id="judul-modal-anggota">Tambah Anggota Pengurus</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanAnggotaPengurus(event)"><input type="hidden" id="anggota-index" value=""><div class="mb-3"><label class="form-label small fw-bold">Nama Lengkap</label><input type="text" class="form-control" id="anggota-nama" placeholder="Contoh: Siti Aminah" required></div><div class="mb-3"><label class="form-label small fw-bold">Jabatan / Posisi</label><input type="text" class="form-control" id="anggota-jabatan" placeholder="Contoh: Staf Administrasi / Karyawan Unit Usaha" required></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);"><i class="fas fa-save me-1"></i> Simpan Anggota</button></form></div></div></div></div>
        <!-- PENAMBAHAN: Tambah Catatan Pengawasan (Badan Pengawas) -->
        <div class="modal fade" id="modalTambahPengawasan" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold"><i class="fas fa-user-shield me-1"></i> Tambah Catatan Pengawasan</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form id="form-pengawasan" onsubmit="simpanPengawasanBaru(event)"><div class="mb-3"><label class="form-label small fw-bold">Tanggal Pengawasan</label><input type="date" class="form-control" id="pengawasan-tanggal" required></div><div class="mb-3"><label class="form-label small fw-bold">Catatan / Temuan Pengawasan</label><textarea class="form-control" id="pengawasan-catatan" rows="3" placeholder="Contoh: Pemeriksaan kas unit usaha telah sesuai dengan jurnal tercatat." required></textarea></div><div class="mb-3"><label class="form-label small fw-bold">Rekomendasi (opsional)</label><textarea class="form-control" id="pengawasan-rekomendasi" rows="2" placeholder="Contoh: Tingkatkan ketertiban penyimpanan bukti transaksi."></textarea></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);"><i class="fas fa-save me-1"></i> Simpan Catatan</button></form></div></div></div></div>
        <!-- PENAMBAHAN: Edit Transaksi dari Buku Besar -->
        <div class="modal fade" id="modalEditJurnal" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold"><i class="fas fa-edit me-1"></i> Edit Transaksi (Buku Besar)</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body"><form onsubmit="simpanEditJurnal(event)"><input type="hidden" id="edit-jurnal-docid" value=""><div class="mb-3"><label class="form-label small fw-bold">Tanggal Transaksi</label><input type="date" class="form-control" id="edit-jurnal-tanggal" required></div><div class="mb-3"><label class="form-label small fw-bold">Unit Usaha</label><select class="form-select" id="edit-jurnal-unit" required></select></div><div class="mb-3"><label class="form-label small fw-bold">Kategori Akun Transaksi</label><select class="form-select" id="edit-jurnal-kategori" required><option value="nilai-pendapatan">1. Pendapatan Operasional Unit Usaha</option><option value="nilai-pendapatan-non">2. Pendapatan Non-Operasional / Lain-Lain</option><option value="nilai-beban">3. Beban Operasional & Administrasi Umum</option><option value="nilai-beban-non">4. Beban Non-Operasional / Lain-Lain</option><option value="nilai-piutang">5. Piutang Usaha (Penambahan)</option><option value="nilai-hutang">6. Hutang Usaha (Penambahan)</option><option value="nilai-pelunasan-piutang">7. Pelunasan Piutang Usaha (Kas Masuk)</option><option value="nilai-pelunasan-hutang">8. Pelunasan Hutang Usaha (Kas Keluar)</option><option value="nilai-kas-lalu">9. Penambahan Kas Tahun Sebelumnya (Saldo Awal)</option><option value="nilai-pades">10. Pembagian Laba PADes (Bendahara Umum)</option></select></div><div class="mb-3"><label class="form-label small fw-bold">Keterangan Transaksi</label><input type="text" class="form-control" id="edit-jurnal-keterangan" required></div><div class="mb-3"><label class="form-label small fw-bold">Nominal (Rp)</label><input type="text" class="form-control input-rupiah" id="edit-jurnal-nominal" required></div><button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);"><i class="fas fa-save me-1"></i> Simpan Perubahan</button></form></div></div></div></div>
        <!-- PENAMBAHAN: Pratinjau Cetak PDF -- hasil PDF (Laporan/LPJ) ditampilkan dulu di sini
             sebelum diunduh atau dicetak, sehingga pengguna bisa mengecek hasilnya terlebih dahulu. -->
        <div class="modal fade" id="modalPreviewCetak" tabindex="-1"><div class="modal-dialog modal-dialog-centered modal-xl"><div class="modal-content border-0 shadow-lg rounded-4"><div class="modal-header border-bottom"><h6 class="modal-title fw-bold" id="judul-modal-preview-cetak"><i class="fas fa-file-pdf me-1"></i> Pratinjau Cetak</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div><div class="modal-body p-0"><iframe id="iframe-preview-cetak" class="iframe-preview-cetak" title="Pratinjau PDF"></iframe></div><div class="modal-footer border-top"><button type="button" class="btn btn-outline-secondary fw-bold" data-bs-dismiss="modal"><i class="fas fa-times me-1"></i> Tutup</button><button type="button" class="btn btn-outline-primary fw-bold" id="btn-cetak-preview-cetak"><i class="fas fa-print me-1"></i> Cetak</button><button type="button" class="btn text-white fw-bold" id="btn-unduh-preview-cetak" style="background: var(--accent-teal);"><i class="fas fa-download me-1"></i> Unduh PDF</button></div></div></div></div>
    `;
    document.body.insertAdjacentHTML('beforeend', modalHTML);
    // Re-attach listener untuk auto format rupiah di modal
    document.querySelectorAll('.input-rupiah').forEach(inp => { inp.addEventListener('input', formatInputRupiah); });
}
// =========================================================================
// 6. LOGIKA LISTENER REAL-TIME & RENDER DATA
// =========================================================================
function inisialisasiFirebaseRealtimeListeners() {
    let tahunIni = new Date().getFullYear().toString();
    db.collection("jurnal").where("tanggal", ">=", `${tahunIni}-01-01`).where("tanggal", "<=", `${tahunIni}-12-31`).orderBy("tanggal", "desc").onSnapshot((snapshot) => {
        riwayatJurnal = []; snapshot.forEach((doc) => { riwayatJurnal.push({ docId: doc.id, ...doc.data() }); });
        renderJurnalUmum(); renderBukuBesar(); renderNeracaSaldo(); hitungLabaRugi();
        renderNeraca(); renderArusKas(); renderRasioFinansial(); renderCalkRingkasan(); renderHistoriTutupBuku();
        // PENAMBAHAN: perbarui opsi filter Bulan pada Jurnal Umum & laporan tambahan (Pembanding Tahun Lalu, Perubahan Ekuitas)
        perbaruiOpsiBulanJurnal(); renderPembandingTahunLalu(); renderPerubahanEkuitas();
        // Menu Bendahara Umum, kartu rincian unit usaha, dan modal rincian unit ikut diperbarui real-time
        renderBendaharaUmum(); renderRincianUnitKartu();
        if (document.getElementById('modalRincianUnit')?.classList.contains('show')) renderRincianUnit();
    });
    db.collection("units").onSnapshot((snapshot) => {
        unitUsahaData = []; snapshot.forEach((doc) => { unitUsahaData.push({ docId: doc.id, ...doc.data() }); });
        renderUnitUsaha();
    });
    db.collection("unitAccounts").onSnapshot((snapshot) => {
        aksesUnitData = []; snapshot.forEach((doc) => { aksesUnitData.push({ docId: doc.id, ...doc.data() }); });
        renderTabelAksesUnit();
    });
    db.collection("asets").onSnapshot((snapshot) => {
        asetTetapData = []; snapshot.forEach((doc) => { asetTetapData.push({ docId: doc.id, ...doc.data() }); });
        renderAsetTetap(); hitungLabaRugi(); renderArusKas(); renderRasioFinansial(); renderCalkRingkasan();
        renderPembandingTahunLalu(); renderPerubahanEkuitas(); // PENAMBAHAN
    });
    db.collection("settings").doc("profil").onSnapshot((doc) => {
        if (doc.exists) { profilBUMDes = Object.assign({}, profilBUMDes, doc.data()); renderProfilBUMDes(); }
    });
    db.collection("modals").orderBy("tahun", "desc").onSnapshot((snapshot) => {
        historiModalData = []; snapshot.forEach((doc) => { historiModalData.push({ docId: doc.id, ...doc.data() }); });
        renderModalPades(); renderNeraca(); renderArusKas(); hitungLabaRugi();
        renderPembandingTahunLalu(); renderPerubahanEkuitas(); // PENAMBAHAN
    });
    db.collection("logs").orderBy("waktuUnix", "desc").limit(150).onSnapshot((snapshot) => {
        logAktivitasData = []; snapshot.forEach((doc) => { logAktivitasData.push({ docId: doc.id, ...doc.data() }); });
        renderLogAktivitas();
    });
    db.collection("settings").doc("calk").onSnapshot((doc) => {
        let area = document.getElementById('calk-textarea');
        if (doc.exists && area && !area.dataset.dirty) { area.value = doc.data().isi || area.value; }
    });
    db.collection("tutupbuku").orderBy("tahun", "desc").onSnapshot((snapshot) => {
        historiTutupBukuData = []; snapshot.forEach((doc) => { historiTutupBukuData.push({ docId: doc.id, ...doc.data() }); });
        renderHistoriTutupBuku(); renderPerubahanEkuitas(); // PENAMBAHAN: laba ditahan tahun lalu memengaruhi Perubahan Ekuitas
    });
    db.collection("dokumenLegal").orderBy("waktuUnix", "desc").onSnapshot((snapshot) => {
        dokumenLegalData = []; snapshot.forEach((doc) => { dokumenLegalData.push({ docId: doc.id, ...doc.data() }); });
        renderDokumenLegal();
    }, (err) => { console.warn('Gagal memuat dokumen legal:', err.message); });
    // PENAMBAHAN: Data Jurnal Tahun Lalu, dipakai khusus untuk kolom pembanding "Tahun Lalu"
    // pada Laporan Laba Rugi, Neraca, & Arus Kas, tanpa mengubah query/listener tahun berjalan di atas.
    let tahunLaluQuery = (new Date().getFullYear() - 1).toString();
    db.collection("jurnal").where("tanggal", ">=", `${tahunLaluQuery}-01-01`).where("tanggal", "<=", `${tahunLaluQuery}-12-31`).orderBy("tanggal", "desc").onSnapshot((snapshot) => {
        riwayatJurnalTahunLalu = []; snapshot.forEach((doc) => { riwayatJurnalTahunLalu.push({ docId: doc.id, ...doc.data() }); });
        renderPembandingTahunLalu();
        jurnalLaluSiap = true; jalankanArsipOtomatis();
    }, (err) => { console.warn('Gagal memuat data jurnal tahun lalu:', err.message); });
    // Konfigurasi persentase PADes disinkronkan ke cloud (sebelumnya hanya di localStorage sehingga beda tiap perangkat)
    db.collection("settings").doc("pades").onSnapshot((doc) => {
        if (doc.exists && Array.isArray(doc.data().list)) {
            padesConfigList = doc.data().list;
            try { localStorage.setItem('siak_pades_list', JSON.stringify(padesConfigList)); } catch (e) {}
            renderModalPades();
        }
    }, (err) => { console.warn('Gagal memuat konfigurasi PADes:', err.message); });
    // Arsip laporan keuangan (khusus Super Admin)
    if (currentUser && currentUser.role === 'Super Admin') {
        db.collection("arsipLaporan").orderBy("tahun", "desc").onSnapshot((snapshot) => {
            arsipData = []; snapshot.forEach((doc) => { arsipData.push({ docId: doc.id, ...doc.data() }); });
            arsipListenerSiap = true; renderArsipLaporan(); jalankanArsipOtomatis();
        }, (err) => { console.warn('Gagal memuat arsip laporan:', err.message); });
    }
    // PENAMBAHAN: Catatan Hasil Pengawasan Badan Pengawas (Laporan Pengawasan Internal BUMDes)
    db.collection("pengawasan").orderBy("tanggal", "desc").onSnapshot((snapshot) => {
        pengawasanData = []; snapshot.forEach((doc) => { pengawasanData.push({ docId: doc.id, ...doc.data() }); });
        renderCatatanPengawasan();
    }, (err) => { console.warn('Gagal memuat catatan pengawasan:', err.message); });
}
function getAkunInfo(namaKategori) {
    switch(namaKategori) {
        case 'Pendapatan Operasional': return { no: '4100', nama: 'Pendapatan Operasional', arus: 'Pemasukan' };
        case 'Pendapatan Non-Operasional': return { no: '4200', nama: 'Pendapatan Non-Operasional', arus: 'Pemasukan' };
        case 'Beban Operasional': return { no: '5100', nama: 'Beban Operasional', arus: 'Pengeluaran' };
        case 'Beban Non-Operasional': return { no: '5200', nama: 'Beban Non-Operasional', arus: 'Pengeluaran' };
        case 'Modal & Pendanaan': return { no: '3100', nama: 'Modal Disetor Desa', arus: 'Pemasukan' };
        case 'Piutang Usaha': return { no: '1200', nama: 'Piutang Usaha', arus: 'Pengeluaran' }; 
        case 'Hutang Usaha': return { no: '2100', nama: 'Hutang Usaha', arus: 'Pemasukan' }; 
        case 'Pelunasan Piutang Usaha': return { no: '1200', nama: 'Piutang Usaha (Pelunasan)', arus: 'Pemasukan' };
        case 'Pelunasan Hutang Usaha': return { no: '2100', nama: 'Hutang Usaha (Pelunasan)', arus: 'Pengeluaran' };
        case 'Kas Tahun Sebelumnya': return { no: '3200', nama: 'Saldo Awal / Laba Ditahan', arus: 'Pemasukan' };
        case 'Pembagian Laba PADes': return { no: '3300', nama: 'Pembagian Laba (Setoran PADes)', arus: 'Pengeluaran' };
        default: return { no: '9999', nama: namaKategori, arus: 'Pengeluaran' };
    }
}
// TRANSAKSI
function ubahTampilanKeterangan() {
    let container = document.getElementById('container-keterangan');
    let manualInput = document.getElementById('input-keterangan-manual');
    container.innerHTML = `<input type="text" class="form-control" id="input-keterangan" placeholder="Contoh: Pembayaran Kas" autocomplete="off" required>`;
    manualInput.style.display = 'none'; manualInput.removeAttribute('required'); manualInput.value = '';
}
async function tambahTransaksi(event) {
    event.preventDefault();
    let unitUsaha = document.getElementById('input-unit-usaha').value;
    let tanggal = document.getElementById('input-tanggal').value;
    let kategori = document.getElementById('input-kategori').value;
    let elKet = document.getElementById('input-keterangan');
    // PERBAIKAN: opsi "Lainnya" hanya berlaku untuk dropdown PADes; bila diketik manual di kolom teks biasa, jangan dianggap kosong.
    let keterangan = ((elKet.tagName === 'SELECT' && elKet.value === 'Lainnya') ? document.getElementById('input-keterangan-manual').value : elKet.value).trim();
    if (!keterangan) { Toast.fire({ icon: 'warning', title: 'Keterangan transaksi wajib diisi.' }); return; }
    let nominal = ambilAngka(document.getElementById('input-nominal').value);
    let komponenPades = '';
    if (kategori === 'nilai-pades') {
        // Pembagian laba PADes hanya boleh dicatat oleh Bendahara Umum (Super Admin), BUKAN oleh akun unit usaha.
        if (!adalahBendaharaUmum()) { Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Pembagian laba PADes hanya dapat dicatat oleh Bendahara Umum BUMDes (bukan akun unit usaha).' }); return; }
        unitUsaha = 'Semua';
        let selKet = document.getElementById('input-keterangan');
        komponenPades = (selKet && selKet.selectedOptions && selKet.selectedOptions[0] && selKet.selectedOptions[0].dataset.komponen) || '';
    }
    if (!unitUsaha) { Toast.fire({ icon: 'warning', title: 'Pilih unit usaha terlebih dahulu.' }); return; }
    if (!(nominal > 0)) { Toast.fire({ icon: 'warning', title: 'Nominal harus lebih dari 0.' }); return; }
    if (tanggal.slice(0, 4) !== String(new Date().getFullYear())) {
        let lanjut = await Swal.fire({ icon: 'warning', title: 'Tanggal di Luar Tahun Berjalan', text: 'Transaksi bertanggal tahun ' + tanggal.slice(0, 4) + ' tidak akan tampil pada Jurnal Umum tahun ini (hanya tersimpan di database). Lanjutkan?', showCancelButton: true, confirmButtonText: 'Ya, Simpan', cancelButtonText: 'Batal' });
        if (!lanjut.isConfirmed) return;
    }
    let namaKategori = 'Pendapatan Operasional';
    if (kategori === 'nilai-pendapatan-non') namaKategori = 'Pendapatan Non-Operasional';
    else if (kategori === 'nilai-beban') namaKategori = 'Beban Operasional';
    else if (kategori === 'nilai-beban-non') namaKategori = 'Beban Non-Operasional';
    else if (kategori === 'nilai-modal') namaKategori = 'Modal & Pendanaan';
    else if (kategori === 'nilai-piutang') namaKategori = 'Piutang Usaha';
    else if (kategori === 'nilai-hutang') namaKategori = 'Hutang Usaha';
    else if (kategori === 'nilai-pelunasan-piutang') namaKategori = 'Pelunasan Piutang Usaha';
    else if (kategori === 'nilai-pelunasan-hutang') namaKategori = 'Pelunasan Hutang Usaha';
    else if (kategori === 'nilai-kas-lalu') namaKategori = 'Kas Tahun Sebelumnya';
    else if (kategori === 'nilai-pades') namaKategori = KATEGORI_PADES;
    let dataTransaksiBaru = { tanggal: tanggal, unitUsaha: unitUsaha, keterangan: keterangan, namaKategori: namaKategori, nominal: nominal, dicatatOleh: (unitUsaha === UNIT_UMUM ? PENCATAT_BU : PENCATAT_UNIT) };
    if (namaKategori === KATEGORI_PADES) dataTransaksiBaru.komponenPades = komponenPades;
    try { await db.collection("jurnal").add(dataTransaksiBaru); }
    catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Menyimpan Transaksi', text: err.message }); return; }
    catatLog('Input Transaksi', `Tambah transaksi '${keterangan}' nominal Rp ${formatRupiah(nominal)} untuk ${unitUsaha === 'Semua' ? 'Bendahara Umum BUMDes' : unitUsaha}`);
    document.getElementById('form-transaksi').reset(); sesuaikanFormTransaksi(); 
    document.getElementById('input-tanggal').value = new Date().toISOString().slice(0, 10);
    Toast.fire({ icon: 'success', title: 'Transaksi berhasil disimpan!' });
}
// =========================================================================
// PEMBAGIAN LABA PADes - dicatat oleh Bendahara Umum BUMDes (BUKAN oleh unit usaha)
// Transaksi ini mengurangi Kas & Ekuitas (pembagian laba), bukan beban usaha.
// =========================================================================
function adalahBendaharaUmum() { return !!(currentUser && currentUser.role === 'Super Admin'); }
// Total simulasi PADes satu komponen (dasar: laba bersih konsolidasi, hanya laba positif)
function hitungNilaiSimulasiKomponen(p) {
    let dasar = Math.max(0, hitungNilaiLaporanUntukNeraca().laba || 0);
    return Math.round(dasar * (Number(p.persen) || 0) / 100);
}
// Realisasi pembagian yang sudah dicatat Bendahara Umum pada transaksi tahun berjalan
function hitungRealisasiPades() {
    let perKomponen = {}, total = 0;
    (riwayatJurnal || []).forEach(j => {
        if (j.namaKategori !== KATEGORI_PADES) return;
        let n = Number(j.nominal) || 0;
        let kunci = j.komponenPades || '';
        if (!kunci) { // transaksi tanpa label komponen (mis. hasil impor): cocokkan lewat keterangan
            let cocok = padesConfigList.find(p => p.ket && String(j.keterangan || '').indexOf(p.ket) !== -1);
            kunci = cocok ? cocok.ket : '';
        }
        perKomponen[kunci] = (perKomponen[kunci] || 0) + n; total += n;
    });
    return { perKomponen: perKomponen, total: total };
}
// Opsi kategori PADes hanya tampil untuk Bendahara Umum
function aturOpsiKategoriBendaharaUmum() {
    let kat = document.getElementById('input-kategori'); if (!kat) return;
    let admin = adalahBendaharaUmum();
    Array.from(kat.options).forEach(o => { if (o.value === 'nilai-pades') { o.hidden = !admin; o.disabled = !admin; } });
    if (!admin && kat.value === 'nilai-pades') kat.value = 'nilai-pendapatan';
}
function isiOpsiUnitFormTransaksi() {
    let selectForm = document.getElementById('input-unit-usaha'); if (!selectForm) return;
    let htmlSel = '';
    if (currentUser && currentUser.role !== 'Super Admin') {
        htmlSel = `<option value="${escapeHtml(currentUser.unit)}">${escapeHtml(currentUser.unit)}</option>`;
    } else {
        if (unitUsahaData.length === 0) htmlSel = `<option value="">Belum ada unit</option>`;
        unitUsahaData.forEach(u => htmlSel += `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`);
    }
    selectForm.innerHTML = htmlSel;
}
// Saat kategori PADes dipilih, "unit" dikunci ke Bendahara Umum (bukan unit usaha)
function terapkanModeUnitPades() {
    let kat = document.getElementById('input-kategori'), sel = document.getElementById('input-unit-usaha');
    if (!kat || !sel || kat.value !== 'nilai-pades') return;
    sel.innerHTML = '<option value="Semua">Bendahara Umum BUMDes (bukan unit usaha)</option>';
    sel.value = 'Semua'; sel.disabled = true;
}
function sesuaikanFormTransaksi() {
    let kat = document.getElementById('input-kategori'); if (!kat) return;
    aturOpsiKategoriBendaharaUmum();
    let sel = document.getElementById('input-unit-usaha');
    let info = document.getElementById('info-pades-transaksi');
    let container = document.getElementById('container-keterangan');
    let manual = document.getElementById('input-keterangan-manual');
    if (kat.value === 'nilai-pades') {
        terapkanModeUnitPades();
        let opsi = padesConfigList.map(p => `<option value="${escapeHtml('Pembagian Laba PADes - ' + p.ket + ' (' + (Number(p.persen) || 0) + '%)')}" data-komponen="${escapeHtml(p.ket)}">${escapeHtml(p.ket)} (${Number(p.persen) || 0}%)</option>`).join('');
        container.innerHTML = `<select class="form-select" id="input-keterangan" onchange="isiNominalDariSimulasiPades()" required>${opsi}<option value="Lainnya" data-komponen="">Lainnya (ketik keterangan manual)</option></select>`;
        if (manual) { manual.style.display = 'none'; manual.removeAttribute('required'); manual.value = ''; }
        if (info) { info.classList.remove('d-none'); info.innerHTML = '<i class="fas fa-circle-info me-1"></i> Pembagian laba dicatat oleh <strong>Bendahara Umum</strong> (bukan unit usaha). Transaksi ini <strong>mengurangi kas dan ekuitas</strong>, tidak dihitung sebagai beban usaha. Nominal terisi otomatis dari sisa simulasi PADes dan boleh diubah.'; }
        isiNominalDariSimulasiPades();
    } else {
        if (sel) { let sebelumnya = sel.disabled ? '' : sel.value; sel.disabled = false; isiOpsiUnitFormTransaksi(); if (sebelumnya && Array.from(sel.options).some(o => o.value === sebelumnya)) sel.value = sebelumnya; }
        if (info) { info.classList.add('d-none'); info.innerHTML = ''; }
        ubahTampilanKeterangan();
    }
}
// Mengisi nominal dari sisa simulasi komponen PADes yang dipilih (simulasi - realisasi tercatat)
function isiNominalDariSimulasiPades() {
    let sel = document.getElementById('input-keterangan');
    let manual = document.getElementById('input-keterangan-manual');
    let nom = document.getElementById('input-nominal');
    if (!sel) return;
    let lainnya = sel.value === 'Lainnya';
    if (manual) {
        manual.style.display = lainnya ? '' : 'none';
        if (lainnya) manual.setAttribute('required', 'required'); else { manual.removeAttribute('required'); manual.value = ''; }
    }
    let ket = sel.selectedOptions[0] ? sel.selectedOptions[0].dataset.komponen : '';
    let p = padesConfigList.find(x => x.ket === ket);
    if (!p || !nom) return;
    let sisa = Math.max(0, hitungNilaiSimulasiKomponen(p) - (hitungRealisasiPades().perKomponen[p.ket] || 0));
    nom.value = sisa > 0 ? formatRupiah(sisa) : '';
}
// Pintasan dari menu Modal Desa & PADes: buka form input transaksi dengan kategori PADes terpilih
function bukaInputRealisasiPades() {
    bukaTab('tab-input');
    let kat = document.getElementById('input-kategori');
    if (kat && adalahBendaharaUmum()) { kat.value = 'nilai-pades'; sesuaikanFormTransaksi(); }
}
function renderJurnalUmum(dataManual) {
    let tbody = document.getElementById('tabel-jurnal-umum');
    if (!tbody) return;
    // PENAMBAHAN: Data dasar (mengikuti hak akses & filter unit) dipakai untuk menghitung SALDO KAS BERJALAN
    // yang akurat (kas bulan sebelumnya & total/kas akhir bulan), terlepas dari filter tanggal/arus yang
    // sedang aktif pada tampilan, agar saldo yang ditampilkan tetap benar secara akuntansi.
    let unitFilterJurnalEl = document.getElementById('filter-unit-jurnal');
    let unitFilterJurnal = unitFilterJurnalEl ? unitFilterJurnalEl.value : 'Semua';
    let baseData = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(i => i.unitUsaha === currentUser.unit) : [...riwayatJurnal];
    if (unitFilterJurnal && unitFilterJurnal !== 'Semua') baseData = baseData.filter(i => cocokFilterUnit(i, unitFilterJurnal));
    baseData.sort((a, b) => new Date(a.tanggal) - new Date(b.tanggal));
    // PENAMBAHAN: Hitung ringkasan Kas Awal Bulan, Total Pendapatan, Total Pengeluaran, dan Kas Akhir Bulan
    // per bulan (berjalan/kumulatif), berdasarkan seluruh data dasar (baseData) agar saldo selalu akurat.
    const namaBulanArr = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    let monthStats = new Map();
    let saldoBerjalan = 0;
    baseData.forEach(item => {
        let d = new Date(item.tanggal);
        let key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        if (!monthStats.has(key)) {
            monthStats.set(key, { label: namaBulanArr[d.getMonth()] + ' ' + d.getFullYear(), saldoAwal: saldoBerjalan, totalDebit: 0, totalKredit: 0, saldoAkhir: saldoBerjalan });
        }
        let stat = monthStats.get(key);
        let akun = getAkunInfo(item.namaKategori);
        if (akun.arus === 'Pemasukan') { stat.totalDebit += item.nominal; saldoBerjalan += item.nominal; }
        else { stat.totalKredit += item.nominal; saldoBerjalan -= item.nominal; }
        stat.saldoAkhir = saldoBerjalan;
    });
    // Data yang benar-benar ditampilkan: mengikuti filter tanggal (dataManual) jika ada, lalu disortir per Arus (Pendapatan/Pengeluaran) jika dipilih.
    let dataTampil = dataManual || baseData;
    let arusFilterEl = document.getElementById('filter-arus-jurnal');
    let arusFilter = arusFilterEl ? arusFilterEl.value : 'Semua';
    // PENAMBAHAN: arah sortir kolom Tanggal (asc/desc) khusus untuk urutan TAMPILAN saja;
    // baseData & monthStats di atas tetap dihitung ascending agar saldo berjalan per bulan selalu akurat.
    let arahSortir = (jurnalSortDir === 'desc') ? -1 : 1;
    let dataTampilUrut = [...dataTampil].sort((a, b) => (new Date(a.tanggal) - new Date(b.tanggal)) * arahSortir);
    if (arusFilter === 'Pendapatan') dataTampilUrut = dataTampilUrut.filter(i => getAkunInfo(i.namaKategori).arus === 'Pemasukan');
    else if (arusFilter === 'Pengeluaran') dataTampilUrut = dataTampilUrut.filter(i => getAkunInfo(i.namaKategori).arus === 'Pengeluaran');
    let htmlString = '';
    if (dataTampilUrut.length === 0) {
        htmlString = `<tr><td colspan="9" class="text-center text-muted py-4">Belum ada transaksi.</td></tr>`;
    } else {
        let bulanKeyAktif = null;
        dataTampilUrut.forEach((item, idx) => {
            let d = new Date(item.tanggal);
            let bulanKey = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
            let stat = monthStats.get(bulanKey) || { label: namaBulanArr[d.getMonth()] + ' ' + d.getFullYear(), saldoAwal: 0, totalDebit: 0, totalKredit: 0, saldoAkhir: 0 };
            if (bulanKey !== bulanKeyAktif) {
                bulanKeyAktif = bulanKey;
                htmlString += `
                <tr class="table-light no-print-border"><td colspan="9" class="fw-bold" style="background:#eef6ff; color:#0d6efd;">
                    <i class="fas fa-calendar-alt me-1"></i> ${stat.label} &mdash; Kas Bulan Sebelumnya: Rp ${formatRupiah(stat.saldoAwal)}
                </td></tr>`;
            }
            let akunLawan = getAkunInfo(item.namaKategori);
            let nominalDebit = akunLawan.arus === 'Pemasukan' ? 'Rp ' + formatRupiah(item.nominal) : '-';
            let nominalKredit = akunLawan.arus === 'Pengeluaran' ? 'Rp ' + formatRupiah(item.nominal) : '-';
            htmlString += `
                <tr>
                    <td>${escapeHtml(formatTanggalIndo(item.tanggal))}</td>
                    <td>${badgeUnitHtml(item.unitUsaha)}</td>
                    <td>${badgePencatatHtml(item)}</td>
                    <td class="fw-bold text-dark">${escapeHtml(item.keterangan)}${item.pihak ? `<div class="small text-muted fw-normal">${(akunLawan.arus === 'Pemasukan' ? 'Dari: ' : 'Kepada: ') + escapeHtml(item.pihak)}${item.noBukti ? ' &bull; Bukti: ' + escapeHtml(item.noBukti) : ''}</div>` : ''}</td>
                    <td><small class="text-muted fw-bold">${akunLawan.no}</small></td>
                    <td><small class="text-muted fw-bold">${akunLawan.nama}</small></td>
                    <td class="text-end fw-bold text-success">${nominalDebit}</td>
                    <td class="text-end fw-bold text-danger">${nominalKredit}</td>
                    <td class="text-center no-print">
                        <button class="btn btn-sm btn-outline-success p-1 px-2 me-1" onclick="cetakKuitansi('${item.docId}')" title="Cetak Kuitansi"><i class="fas fa-receipt"></i></button>
                        ${bolehUbahTransaksi(item) ? `<button class="btn btn-sm btn-outline-primary p-1 px-2 me-1" onclick="bukaEditJurnal('${item.docId}')" title="Edit Transaksi"><i class="fas fa-edit"></i></button>
                        <button class="btn btn-sm btn-outline-danger p-1 px-2" onclick="hapusJurnal('${item.docId}')" title="Hapus"><i class="fas fa-trash"></i></button>` : '<span class="badge bg-light text-muted border" title="Dicatat oleh Bendahara Umum, hanya dapat diubah oleh Bendahara Umum"><i class="fas fa-lock"></i></span>'}
                    </td>
                </tr>
            `;
            let itemBerikut = dataTampilUrut[idx + 1];
            let bulanKeyBerikut = itemBerikut ? (new Date(itemBerikut.tanggal).getFullYear() + '-' + String(new Date(itemBerikut.tanggal).getMonth() + 1).padStart(2, '0')) : null;
            if (bulanKeyBerikut !== bulanKey) {
                htmlString += `
                <tr class="fw-bold" style="background:#f8f9fa;">
                    <td colspan="6" class="text-end">Total ${stat.label}:</td>
                    <td class="text-end text-success">Rp ${formatRupiah(stat.totalDebit)}</td>
                    <td class="text-end text-danger">Rp ${formatRupiah(stat.totalKredit)}</td>
                    <td class="no-print"></td>
                </tr>
                <tr class="fw-bold" style="background:#e6f7f0;">
                    <td colspan="9" style="color:#0d9488;"><i class="fas fa-wallet me-1"></i> Kas Akhir Bulan ${stat.label}: Rp ${formatRupiah(stat.saldoAkhir)}</td>
                </tr>`;
            }
        });
    }
    tbody.innerHTML = htmlString;
    renderRingkasPencatatJurnal(dataTampilUrut);
}
async function hapusJurnal(docId) {
    let itemHapus = riwayatJurnal.find(i => i.docId === docId);
    if (itemHapus && !bolehUbahTransaksi(itemHapus)) { Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Transaksi ini dicatat oleh Bendahara Umum dan hanya dapat dihapus oleh Bendahara Umum.' }); return; }
    Swal.fire({
        title: 'Hapus Transaksi?', text: "Tindakan ini tidak bisa dibatalkan!", icon: 'warning',
        showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Ya, Hapus!'
    }).then(async (result) => {
        if (result.isConfirmed) {
            try { await db.collection("jurnal").doc(docId).delete(); if (itemHapus) catatLog('Hapus Transaksi', `Menghapus transaksi '${itemHapus.keterangan}' Rp ${formatRupiah(itemHapus.nominal || 0)} (${itemHapus.namaKategori}) untuk ${labelUnitTampil(itemHapus.unitUsaha)}.`); Toast.fire({ icon: 'success', title: 'Transaksi dihapus!' }); }
            catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Menghapus', text: err.message }); }
        }
    });
}
function renderBukuBesar() {
    let tbody = document.getElementById('tabel-buku-besar');
    if (!tbody) return;
    let runningBalance = 0;
    let htmlString = '';
    let unitFilter = document.getElementById('filter-unit-bukubesar')?.value || 'Semua';
    let akunFilter = document.getElementById('filter-akun-bukubesar')?.value || 'Semua';
    let dataBase = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(i => i.unitUsaha === currentUser.unit) : riwayatJurnal;
    if (unitFilter !== 'Semua') dataBase = dataBase.filter(i => cocokFilterUnit(i, unitFilter));
    if (akunFilter !== 'Semua') dataBase = dataBase.filter(i => i.namaKategori === akunFilter);
    let sortedData = [...dataBase].sort((a, b) => new Date(a.tanggal) - new Date(b.tanggal));
    sortedData.forEach(item => {
        let akunLawan = getAkunInfo(item.namaKategori);
        let valDebit = akunLawan.arus === 'Pemasukan' ? item.nominal : 0;
        let valKredit = akunLawan.arus === 'Pengeluaran' ? item.nominal : 0;
        runningBalance += (valDebit - valKredit);
        htmlString += `
            <tr>
                <td>${escapeHtml(formatTanggalIndo(item.tanggal))}</td>
                <td>${badgeUnitHtml(item.unitUsaha)}</td>
                <td class="fw-bold">${escapeHtml(item.keterangan)}</td>
                <td><small>${akunLawan.no}</small></td>
                <td><small>${akunLawan.nama}</small></td>
                <td class="text-end text-success">${valDebit > 0 ? 'Rp '+formatRupiah(valDebit) : '-'}</td>
                <td class="text-end text-danger">${valKredit > 0 ? 'Rp '+formatRupiah(valKredit) : '-'}</td>
                <td class="text-end fw-bold text-primary">Rp ${formatRupiah(runningBalance)}</td>
                <td class="text-center no-print"><button class="btn btn-sm btn-outline-primary p-1 px-2" onclick="bukaEditJurnal('${item.docId}')" title="Edit Transaksi"><i class="fas fa-edit"></i></button></td>
            </tr>
        `;
    });
    tbody.innerHTML = htmlString || `<tr><td colspan="9" class="text-center text-muted">Tidak ada data.</td></tr>`;
}
// PENAMBAHAN: Pemetaan nilai <option> kategori (form input transaksi) <-> nama kategori akuntansi tersimpan,
// dipakai bersama oleh form Tambah Transaksi maupun modal Edit Transaksi (Buku Besar) agar konsisten.
function kategoriValueToNamaKategori(kategori) {
    let namaKategori = 'Pendapatan Operasional';
    if (kategori === 'nilai-pendapatan-non') namaKategori = 'Pendapatan Non-Operasional';
    else if (kategori === 'nilai-beban') namaKategori = 'Beban Operasional';
    else if (kategori === 'nilai-beban-non') namaKategori = 'Beban Non-Operasional';
    else if (kategori === 'nilai-modal') namaKategori = 'Modal & Pendanaan';
    else if (kategori === 'nilai-piutang') namaKategori = 'Piutang Usaha';
    else if (kategori === 'nilai-hutang') namaKategori = 'Hutang Usaha';
    else if (kategori === 'nilai-pelunasan-piutang') namaKategori = 'Pelunasan Piutang Usaha';
    else if (kategori === 'nilai-pelunasan-hutang') namaKategori = 'Pelunasan Hutang Usaha';
    else if (kategori === 'nilai-kas-lalu') namaKategori = 'Kas Tahun Sebelumnya';
    else if (kategori === 'nilai-pades') namaKategori = KATEGORI_PADES;
    return namaKategori;
}
function namaKategoriToKategoriValue(namaKategori) {
    switch (namaKategori) {
        case 'Pendapatan Non-Operasional': return 'nilai-pendapatan-non';
        case 'Beban Operasional': return 'nilai-beban';
        case 'Beban Non-Operasional': return 'nilai-beban-non';
        case 'Modal & Pendanaan': return 'nilai-modal';
        case 'Piutang Usaha': return 'nilai-piutang';
        case 'Hutang Usaha': return 'nilai-hutang';
        case 'Pelunasan Piutang Usaha': return 'nilai-pelunasan-piutang';
        case 'Pelunasan Hutang Usaha': return 'nilai-pelunasan-hutang';
        case 'Kas Tahun Sebelumnya': return 'nilai-kas-lalu';
        case 'Pembagian Laba PADes': return 'nilai-pades';
        default: return 'nilai-pendapatan';
    }
}
// PENAMBAHAN: Tombol "Edit" pada Buku Besar membuka modal ini untuk mengoreksi transaksi yang sudah tercatat.
function bukaEditJurnal(docId) {
    let item = riwayatJurnal.find(i => i.docId === docId);
    if (!item) { Swal.fire({ icon: 'error', title: 'Data Tidak Ditemukan', text: 'Transaksi mungkin sudah dihapus atau berubah. Silakan muat ulang.' }); return; }
    if (!bolehUbahTransaksi(item)) { Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Transaksi ini dicatat oleh Bendahara Umum dan hanya dapat diubah oleh Bendahara Umum.' }); return; }
    let selUnit = document.getElementById('edit-jurnal-unit');
    if (selUnit) {
        let htmlSel = '';
        if (currentUser && currentUser.role !== 'Super Admin') {
            htmlSel = `<option value="${escapeHtml(currentUser.unit)}">${escapeHtml(currentUser.unit)}</option>`;
        } else {
            htmlSel += `<option value="${UNIT_UMUM}">Umum / Bendahara Umum (tanpa unit usaha)</option>`;
            unitUsahaData.forEach(u => htmlSel += `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`);
            if (item.unitUsaha !== UNIT_UMUM && !unitUsahaData.some(u => u.nama === item.unitUsaha)) htmlSel += `<option value="${escapeHtml(item.unitUsaha)}">${escapeHtml(item.unitUsaha)}</option>`;
        }
        selUnit.innerHTML = htmlSel;
        selUnit.value = item.unitUsaha;
    }
    document.getElementById('edit-jurnal-docid').value = docId;
    document.getElementById('edit-jurnal-tanggal').value = item.tanggal || '';
    Array.from(document.getElementById('edit-jurnal-kategori').options).forEach(o => { if (o.value === 'nilai-pades') { o.hidden = !adalahBendaharaUmum(); o.disabled = !adalahBendaharaUmum(); } });
    document.getElementById('edit-jurnal-kategori').value = namaKategoriToKategoriValue(item.namaKategori);
    document.getElementById('edit-jurnal-keterangan').value = item.keterangan || '';
    document.getElementById('edit-jurnal-nominal').value = formatRupiah(item.nominal || 0);
    new bootstrap.Modal(document.getElementById('modalEditJurnal')).show();
}
async function simpanEditJurnal(event) {
    event.preventDefault();
    let docId = document.getElementById('edit-jurnal-docid').value;
    if (!docId) { Toast.fire({ icon: 'error', title: 'ID transaksi tidak valid.' }); return; }
    let itemCek = riwayatJurnal.find(i => i.docId === docId);
    if (itemCek && !bolehUbahTransaksi(itemCek)) { Toast.fire({ icon: 'error', title: 'Transaksi Bendahara Umum hanya dapat diubah oleh Bendahara Umum.' }); return; }
    let tanggal = document.getElementById('edit-jurnal-tanggal').value;
    let unitUsaha = document.getElementById('edit-jurnal-unit').value;
    let kategori = document.getElementById('edit-jurnal-kategori').value;
    let keterangan = document.getElementById('edit-jurnal-keterangan').value.trim();
    let nominal = ambilAngka(document.getElementById('edit-jurnal-nominal').value);
    if (!tanggal || !unitUsaha || !keterangan || !(nominal > 0)) {
        Toast.fire({ icon: 'warning', title: 'Lengkapi semua data dengan benar (nominal harus lebih dari 0).' });
        return;
    }
    if (kategori === 'nilai-pades') {
        if (!adalahBendaharaUmum()) { Toast.fire({ icon: 'warning', title: 'Pembagian laba PADes hanya dapat dicatat oleh Bendahara Umum.' }); return; }
        unitUsaha = 'Semua';
    }
    let namaKategori = kategoriValueToNamaKategori(kategori);
    try {
        let dataUbah = { tanggal, unitUsaha, keterangan, namaKategori, nominal };
        // PERBAIKAN: bila kategori diubah dari PADes ke kategori lain, label komponen PADes lama ikut dibersihkan.
        let itemLama = riwayatJurnal.find(i => i.docId === docId);
        if (namaKategori !== KATEGORI_PADES && itemLama && itemLama.komponenPades !== undefined) dataUbah.komponenPades = firebase.firestore.FieldValue.delete();
        await db.collection("jurnal").doc(docId).update(dataUbah);
        catatLog('Edit Transaksi', `Mengubah transaksi '${keterangan}' menjadi Rp ${formatRupiah(nominal)} (${namaKategori}) untuk ${unitUsaha}.`);
        let modalEl = document.getElementById('modalEditJurnal');
        if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
        Toast.fire({ icon: 'success', title: 'Transaksi berhasil diperbarui!' });
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Memperbarui Transaksi', text: err.message });
    }
}
function hitungLabaRugi() {
    let tPop = 0, tPnon = 0, tBop = 0, tBnon = 0, tPiutang = 0, tHutang = 0, tKasLalu = 0, tPades = 0;
    let dataFiltered = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(i => i.unitUsaha === currentUser.unit) : riwayatJurnal;
    dataFiltered.forEach(i => {
        if (i.namaKategori === 'Pendapatan Operasional') tPop += i.nominal;
        else if (i.namaKategori === 'Pendapatan Non-Operasional') tPnon += i.nominal;
        else if (i.namaKategori === 'Beban Operasional') tBop += i.nominal;
        else if (i.namaKategori === 'Beban Non-Operasional') tBnon += i.nominal;
        else if (i.namaKategori === 'Piutang Usaha') tPiutang += i.nominal;
        else if (i.namaKategori === 'Hutang Usaha') tHutang += i.nominal;
        else if (i.namaKategori === 'Pelunasan Piutang Usaha') tPiutang -= i.nominal;
        else if (i.namaKategori === 'Pelunasan Hutang Usaha') tHutang -= i.nominal;
        else if (i.namaKategori === 'Kas Tahun Sebelumnya') tKasLalu += i.nominal;
        else if (i.namaKategori === KATEGORI_PADES) tPades += i.nominal;
    });
    let tBebanKasOperasional = tBop; // beban operasional murni tunai (tanpa penyusutan), dipakai utk Kas & Arus Kas
    // Tambah susut aset ke beban (untuk kebutuhan Laba Rugi akrual)
    let totalSusutTahunIni = 0;
    let dataAsetFiltered = (currentUser && currentUser.role !== 'Super Admin') ? asetTetapData.filter(a => a.unit === currentUser.unit) : asetTetapData;
    dataAsetFiltered.forEach(aset => { totalSusutTahunIni += (aset.susutPerTahun || Math.round(aset.harga / (aset.masaManfaat || 4))); });
    tBop += totalSusutTahunIni;
    let tPendapatan = tPop + tPnon;
    let tBeban = tBop + tBnon;
    let laba = tPendapatan - tBeban;
    // Update UI - Laporan Laba Rugi
    let set = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    set('total-pendapatan-op', "Rp " + formatRupiah(tPop));
    set('total-pendapatan-non', "Rp " + formatRupiah(tPnon));
    set('total-pendapatan', "Rp " + formatRupiah(tPendapatan));
    set('total-beban-op', "(Rp " + formatRupiah(tBop) + ")");
    set('total-beban-non', "(Rp " + formatRupiah(tBnon) + ")");
    set('total-beban', "(Rp " + formatRupiah(tBeban) + ")");
    set('laba-bersih', (laba < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(laba)));
    set('dash-laba-bersih', (laba < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(laba)));
    // Update Kartu Dashboard Ringkasan (Kas & Bank, Piutang, Hutang)
    let totalPembelianAset = 0;
    dataAsetFiltered.forEach(a => totalPembelianAset += (a.harga || 0));
    let totalModalTahunIni = 0;
    let tahunIni = new Date().getFullYear();
    (historiModalData || []).forEach(m => { if (parseInt(m.tahun) === tahunIni) totalModalTahunIni += (m.nominal || 0); });
    // PERBAIKAN: Penyertaan Modal Desa hanya masuk Kas & Bank konsolidasi (admin), bukan kas satu unit usaha.
    let kasBank = (tPop + tPnon + tHutang + tKasLalu + (adalahBendaharaUmum() ? totalModalTahunIni : 0)) - (tBebanKasOperasional + tBnon + tPiutang + totalPembelianAset + tPades);
    set('dash-kas-bank', "Rp " + formatRupiah(kasBank));
    set('dash-piutang', "Rp " + formatRupiah(tPiutang));
    set('dash-hutang', "Rp " + formatRupiah(tHutang));
    buatGrafik();
    return { tPop, tPnon, tBop, tBnon, tBebanKasOperasional, tPiutang, tHutang, tKasLalu, tPades, kasBank, tPendapatan, tBeban, laba, totalPembelianAset, totalSusutTahunIni };
}
function buatGrafik() {
    const ctx = document.getElementById('grafikKeuangan');
    if (!ctx) return;
    let rPend = Array(12).fill(0), rBeb = Array(12).fill(0);
    riwayatJurnal.forEach(i => {
        if (i.tanggal) {
            let b = new Date(i.tanggal).getMonth();
            if (i.namaKategori.includes('Pendapatan')) rPend[b] += i.nominal;
            else if (i.namaKategori.includes('Beban')) rBeb[b] += i.nominal;
        }
    });
    if (chartKeuanganInstance) chartKeuanganInstance.destroy();
    chartKeuanganInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'],
            datasets: [
                { label: 'Pendapatan', data: rPend, backgroundColor: '#0d9488', borderRadius: 6 },
                { label: 'Beban', data: rBeb, backgroundColor: '#ef4444', borderRadius: 6 }
            ]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
}
// =========================================================================
// PENAMBAHAN: DATA PEMBANDING TAHUN LALU (Laba Rugi, Neraca, & Arus Kas)
// =========================================================================
// Menghitung ringkasan Laba Rugi & Arus Kas untuk sembarang dataset/tahun (dipakai khusus untuk kolom
// pembanding "Tahun Lalu"), tanpa mengubah sedikit pun logika hitungLabaRugi()/hitungNilaiLaporanUntukNeraca()
// yang sudah berjalan untuk tahun berjalan.
function hitungRingkasanPeriodeLain(dataJurnalPeriode, tahunTarget) {
    let tPop = 0, tPnon = 0, tBop = 0, tBnon = 0, tPiutang = 0, tHutang = 0, pAdd = 0, hAdd = 0, pLunas = 0, hLunas = 0, padesKeluar = 0;
    (dataJurnalPeriode || []).forEach(i => {
        if (i.namaKategori === 'Pendapatan Operasional') tPop += i.nominal;
        else if (i.namaKategori === 'Pendapatan Non-Operasional') tPnon += i.nominal;
        else if (i.namaKategori === 'Beban Operasional') tBop += i.nominal;
        else if (i.namaKategori === 'Beban Non-Operasional') tBnon += i.nominal;
        else if (i.namaKategori === 'Piutang Usaha') { tPiutang += i.nominal; pAdd += i.nominal; }
        else if (i.namaKategori === 'Hutang Usaha') { tHutang += i.nominal; hAdd += i.nominal; }
        else if (i.namaKategori === 'Pelunasan Piutang Usaha') { tPiutang -= i.nominal; pLunas += i.nominal; }
        else if (i.namaKategori === 'Pelunasan Hutang Usaha') { tHutang -= i.nominal; hLunas += i.nominal; }
        else if (i.namaKategori === KATEGORI_PADES) padesKeluar += i.nominal;
    });
    let totalSusutTahun = 0, investasiTahun = 0;
    (asetTetapData || []).forEach(a => {
        let masaManfaat = a.masaManfaat || 4;
        let susutThn = a.susutPerTahun || Math.round((a.harga || 0) / masaManfaat);
        if (parseInt(a.tahun) <= tahunTarget) totalSusutTahun += susutThn;
        if (parseInt(a.tahun) === tahunTarget) investasiTahun += (a.harga || 0);
    });
    let pendanaanTahun = 0;
    (historiModalData || []).forEach(m => { if (parseInt(m.tahun) === tahunTarget) pendanaanTahun += (m.nominal || 0); });
    let tPendapatan = tPop + tPnon;
    let tBebanAkrual = (tBop + totalSusutTahun) + tBnon;
    let laba = tPendapatan - tBebanAkrual;
    let masukOp = tPop + tPnon + hAdd + pLunas;
    let keluarOp = tBop + tBnon + pAdd + hLunas;
    let bersihOp = masukOp - keluarOp;
    let kenaikanBersih = bersihOp - investasiTahun + pendanaanTahun - padesKeluar;
    return { tBopAkrual: tBop + totalSusutTahun, tPop, tPnon, tBop, tBnon, tPiutang, tHutang, tPendapatan, tBebanAkrual, laba, masukOp, keluarOp, bersihOp, investasiTahun, pendanaanTahun, padesKeluar, kenaikanBersih };
}
// Merender kolom pembanding "Tahun Lalu" pada tabel Laba Rugi, Arus Kas, dan Neraca (jika elemen tersedia di HTML).
function renderPembandingTahunLalu() {
    let set = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    let tahunSekarang = new Date().getFullYear();
    let tahunLalu = tahunSekarang - 1;
    set('label-tahun-lalu-labarugi', tahunLalu);
    set('label-tahun-lalu-aruskas', tahunLalu);
    set('label-tahun-lalu-neraca', tahunLalu);
    // --- Laba Rugi & Arus Kas Tahun Lalu: dihitung langsung dari transaksi riil tahun lalu (data flow, valid tanpa histori kumulatif) ---
    let dataLaluFiltered = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnalTahunLalu.filter(i => i.unitUsaha === currentUser.unit) : riwayatJurnalTahunLalu;
    let hasilLalu = hitungRingkasanPeriodeLain(dataLaluFiltered, tahunLalu);
    set('lalu-pendapatan-op', "Rp " + formatRupiah(hasilLalu.tPop));
    set('lalu-pendapatan-non', "Rp " + formatRupiah(hasilLalu.tPnon));
    set('lalu-total-pendapatan', "Rp " + formatRupiah(hasilLalu.tPendapatan));
    set('lalu-beban-op', "(Rp " + formatRupiah(hasilLalu.tBopAkrual) + ")");
    set('lalu-beban-non', "(Rp " + formatRupiah(hasilLalu.tBnon) + ")");
    set('lalu-total-beban', "(Rp " + formatRupiah(hasilLalu.tBebanAkrual) + ")");
    set('lalu-laba-bersih', (hasilLalu.laba < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(hasilLalu.laba)));
    set('lalu-ak-op-masuk', "Rp " + formatRupiah(hasilLalu.masukOp));
    set('lalu-ak-op-keluar', "(Rp " + formatRupiah(hasilLalu.keluarOp) + ")");
    set('lalu-ak-op-bersih', (hasilLalu.bersihOp < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(hasilLalu.bersihOp)));
    set('lalu-ak-investasi', "(Rp " + formatRupiah(hasilLalu.investasiTahun) + ")");
    set('lalu-ak-pendanaan', "Rp " + formatRupiah(hasilLalu.pendanaanTahun));
    set('lalu-ak-pades', "(Rp " + formatRupiah(hasilLalu.padesKeluar || 0) + ")");
    set('lalu-ak-kenaikan-bersih', (hasilLalu.kenaikanBersih < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(hasilLalu.kenaikanBersih)));
    // --- Neraca Tahun Lalu: HANYA akurat memakai catatan resmi Tutup Buku Tahunan (snapshot akhir tahun) ---
    let riwayatTutupLalu = (historiTutupBukuData || []).find(h => parseInt(h.tahun) === tahunLalu);
    if (riwayatTutupLalu) {
        set('lalu-neraca-kas-bank', "Rp " + formatRupiah(riwayatTutupLalu.saldoDibawa || 0));
        set('lalu-neraca-laba-berjalan', "Rp " + formatRupiah((riwayatTutupLalu.totalPendapatan || 0) - (riwayatTutupLalu.totalBeban || 0)));
    } else {
        set('lalu-neraca-kas-bank', 'Tutup buku belum dilakukan');
        set('lalu-neraca-laba-berjalan', 'Tutup buku belum dilakukan');
    }
}
// =========================================================================
// PENAMBAHAN: LAPORAN PERUBAHAN EKUITAS
// =========================================================================
// Komponen ke-3 dari 5 laporan keuangan standar (Neraca, Laba Rugi, Perubahan Ekuitas, Arus Kas, & CaLK),
// dihitung murni dari data yang sudah tercatat di sistem: Ekuitas Awal = Modal Disetor s.d. akhir tahun lalu
// + akumulasi Laba Ditahan dari riwayat Tutup Buku Tahunan. Ekuitas Akhir = Ekuitas Awal + Penyertaan Modal
// Tahun Ini + Laba Bersih Tahun Berjalan.
function renderPerubahanEkuitas() {
    let tbody = document.getElementById('tabel-perubahan-ekuitas');
    if (!tbody) return;
    let tahunSekarang = new Date().getFullYear();
    let modalSebelumTahunIni = 0, modalTahunIni = 0;
    (historiModalData || []).forEach(m => {
        let t = parseInt(m.tahun);
        if (t < tahunSekarang) modalSebelumTahunIni += (m.nominal || 0);
        else if (t === tahunSekarang) modalTahunIni += (m.nominal || 0);
    });
    let labaDitahanSebelumnya = 0;
    (historiTutupBukuData || []).forEach(h => {
        if (parseInt(h.tahun) < tahunSekarang) labaDitahanSebelumnya += ((h.totalPendapatan || 0) - (h.totalBeban || 0) - (h.totalPades || 0));
    });
    let ekuitasAwal = modalSebelumTahunIni + labaDitahanSebelumnya;
    let hasilTahunIni = hitungNilaiLaporanUntukNeraca();
    let labaTahunIni = hasilTahunIni.laba || 0;
    let padesTahunIni = hasilTahunIni.tPades || 0;
    let ekuitasAkhir = ekuitasAwal + modalTahunIni + labaTahunIni - padesTahunIni;
    let fmt = (n) => (n < 0 ? '-Rp ' : 'Rp ') + formatRupiah(Math.abs(n));
    let baris = (label, nilai, tebal, indent) => `
        <tr class="${tebal ? 'fw-bold bg-light' : ''}">
            <td${indent ? ' style="padding-left:32px;"' : ''}>${label}</td>
            <td class="text-end">${fmt(nilai)}</td>
        </tr>`;
    tbody.innerHTML = `
        ${baris(`Ekuitas Awal per 1 Januari ${tahunSekarang}`, ekuitasAwal, true, false)}
        ${baris('Modal Disetor s.d. Akhir Tahun Lalu', modalSebelumTahunIni, false, true)}
        ${baris('Laba Ditahan Akumulasi Tahun Lalu (Riwayat Tutup Buku)', labaDitahanSebelumnya, false, true)}
        ${baris('(+) Penyertaan Modal Desa Tahun Ini', modalTahunIni, false, false)}
        ${baris(`(+/-) Laba (Rugi) Bersih Tahun Berjalan ${tahunSekarang}`, labaTahunIni, false, false)}
        ${baris('(-) Pembagian Laba kepada Desa (PADes) Tahun Berjalan', -padesTahunIni, false, false)}
        <tr class="baris-total fs-6"><td class="text-teal fw-bold">EKUITAS AKHIR PERIODE (${tahunSekarang})</td><td class="text-end text-teal fw-bold">${fmt(ekuitasAkhir)}</td></tr>
    `;
    let elCatatan = document.getElementById('catatan-perubahan-ekuitas');
    if (elCatatan) {
        if ((historiTutupBukuData || []).length === 0 && modalSebelumTahunIni === 0) {
            elCatatan.innerHTML = `<i class="fas fa-circle-info me-1"></i> Ekuitas Awal bernilai Rp 0 karena belum ada riwayat Tutup Buku Tahunan maupun Modal Desa dari tahun-tahun sebelumnya.`;
        } else {
            elCatatan.innerHTML = `<i class="fas fa-circle-info me-1"></i> Ekuitas Awal dihitung dari akumulasi Modal Desa & Laba Ditahan sebelum tahun ${tahunSekarang}. Lakukan "Tutup Buku Tahunan" di akhir periode agar Laba Ditahan tahun ini ikut terhitung pada Ekuitas Awal tahun depan.`;
        }
    }
}
// =========================================================================
// PENAMBAHAN: CATATAN HASIL PENGAWASAN (BADAN PENGAWAS)
// =========================================================================
function bukaModalTambahPengawasan() {
    let f = document.getElementById('form-pengawasan'); if (f) f.reset();
    let t = document.getElementById('pengawasan-tanggal'); if (t) t.value = new Date().toISOString().slice(0, 10);
    new bootstrap.Modal(document.getElementById('modalTambahPengawasan')).show();
}
async function simpanPengawasanBaru(event) {
    event.preventDefault();
    let tanggal = document.getElementById('pengawasan-tanggal').value;
    let catatan = document.getElementById('pengawasan-catatan').value.trim();
    let rekomendasi = document.getElementById('pengawasan-rekomendasi').value.trim();
    if (!tanggal || !catatan) { Toast.fire({ icon: 'warning', title: 'Tanggal & catatan pengawasan wajib diisi.' }); return; }
    let namaPengawas = (currentUser && currentUser.nama) ? currentUser.nama : (profilBUMDes.pengawas || 'Badan Pengawas');
    try {
        await db.collection("pengawasan").add({ tanggal, catatan, rekomendasi: rekomendasi || '-', pengawas: namaPengawas });
        catatLog('Catatan Pengawasan', `Menambahkan catatan pengawasan tanggal ${formatTanggalIndo(tanggal)}.`);
        let modalEl = document.getElementById('modalTambahPengawasan');
        if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
        Toast.fire({ icon: 'success', title: 'Catatan pengawasan berhasil disimpan!' });
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Menyimpan Catatan', text: err.message });
    }
}
function renderCatatanPengawasan() {
    let tbody = document.getElementById('tabel-pengawasan');
    if (!tbody) return;
    if (!pengawasanData || pengawasanData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">Belum ada catatan pengawasan.</td></tr>`;
        return;
    }
    tbody.innerHTML = pengawasanData.map(p => `
        <tr>
            <td>${escapeHtml(formatTanggalIndo(p.tanggal))}</td>
            <td>${escapeHtml(p.catatan)}</td>
            <td>${escapeHtml(p.rekomendasi || '-')}</td>
            <td class="text-center no-print"><button class="btn btn-sm btn-outline-danger p-1 px-2" onclick="hapusPengawasan('${p.docId}')" title="Hapus"><i class="fas fa-trash"></i></button></td>
        </tr>
    `).join('');
}
async function hapusPengawasan(docId) {
    let konfirmasi = await Swal.fire({ title: 'Hapus Catatan Pengawasan?', text: 'Tindakan ini tidak bisa dibatalkan!', icon: 'warning', showCancelButton: true, confirmButtonColor: '#d33', confirmButtonText: 'Ya, Hapus!' });
    if (!konfirmasi.isConfirmed) return;
    await db.collection("pengawasan").doc(docId).delete();
    catatLog('Catatan Pengawasan', 'Menghapus satu catatan pengawasan.');
    Toast.fire({ icon: 'success', title: 'Catatan pengawasan dihapus.' });
}
// =========================================================================
// PERBAIKAN KRITIS: siapkanKontenLPJ() dipanggil oleh cetakLPJPDF() namun SEBELUMNYA TIDAK PERNAH
// didefinisikan di manapun pada file ini -- akibatnya tombol "Generate & Unduh LPJ" selalu gagal
// total (JavaScript ReferenceError) dan TIDAK PERNAH berhasil menghasilkan file PDF apapun.
// Fungsi ini mengisi seluruh bagian template LPJ (Sampul, Profil Pengurus, Laba Rugi, Neraca, Arus Kas,
// Daftar Aset, & Lembar Pengesahan/Tanda Tangan) dengan data terkini sebelum dirender menjadi PDF.
// =========================================================================
function siapkanKontenLPJ() {
    let tahunSekarang = new Date().getFullYear();
    let setTxt = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    setTxt('lpj-cover-nama', 'BUMDES ' + (profilBUMDes.nama || '-'));
    setTxt('lpj-cover-tahun', tahunSekarang);
    setTxt('lpj-cover-alamat', profilBUMDes.alamat || '-');
    isiPreviewLPJTambahan();
    // Tabel Profil Kepengurusan
    let anggotaLain = Array.isArray(profilBUMDes.anggotaLain) ? profilBUMDes.anggotaLain : [];
    let pengurusInti = [
        ['Penasihat', profilBUMDes.penasihat], ['Pengawas', profilBUMDes.pengawas],
        ['Direktur', profilBUMDes.direktur], ['Sekretaris', profilBUMDes.sekretaris], ['Bendahara', profilBUMDes.bendahara]
    ];
    let elPengurus = document.getElementById('lpj-tabel-pengurus');
    if (elPengurus) {
        let baris = pengurusInti.map(([jab, nama]) => `<tr><td style="width:35%;"><strong>${escapeHtml(jab)}</strong></td><td>${escapeHtml(nama || '-')}</td></tr>`).join('');
        baris += anggotaLain.map(a => `<tr><td>${escapeHtml(a.jabatan || '-')}</td><td>${escapeHtml(a.nama || '-')}</td></tr>`).join('');
        elPengurus.innerHTML = `<tr><th style="width:35%;">Jabatan</th><th>Nama</th></tr>${baris}`;
    }
    // Tabel Laba Rugi
    let hasilLR = hitungLabaRugi();
    let elLR = document.getElementById('lpj-tabel-labarugi');
    if (elLR) {
        elLR.innerHTML = `
            <tr><th colspan="2">1. PENDAPATAN</th></tr>
            <tr><td>Pendapatan Operasional</td><td class="text-end">Rp ${formatRupiah(hasilLR.tPop)}</td></tr>
            <tr><td>Pendapatan Non-Operasional</td><td class="text-end">Rp ${formatRupiah(hasilLR.tPnon)}</td></tr>
            <tr class="fw-bold"><td>TOTAL PENDAPATAN</td><td class="text-end">Rp ${formatRupiah(hasilLR.tPendapatan)}</td></tr>
            <tr><th colspan="2">2. BEBAN</th></tr>
            <tr><td>Beban Operasional & Penyusutan</td><td class="text-end">(Rp ${formatRupiah(hasilLR.tBop)})</td></tr>
            <tr><td>Beban Non-Operasional</td><td class="text-end">(Rp ${formatRupiah(hasilLR.tBnon)})</td></tr>
            <tr class="fw-bold"><td>TOTAL BEBAN</td><td class="text-end">(Rp ${formatRupiah(hasilLR.tBeban)})</td></tr>
            <tr class="fw-bold fs-6"><td>LABA BERSIH</td><td class="text-end">${hasilLR.laba < 0 ? '-Rp ' : 'Rp '}${formatRupiah(Math.abs(hasilLR.laba))}</td></tr>
        `;
    }
    // Tabel Neraca
    let hasilNeraca = hitungNilaiLaporanUntukNeraca();
    let elNeraca = document.getElementById('lpj-tabel-neraca');
    if (elNeraca) {
        elNeraca.innerHTML = `
            <tr><th colspan="2">ASET</th><th colspan="2">KEWAJIBAN & MODAL</th></tr>
            <tr><td>Kas & Bank</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.kasBank)}</td><td>Hutang Usaha</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.tHutang)}</td></tr>
            <tr><td>Piutang Usaha</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.tPiutang)}</td><td>Modal Disetor</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.totalModalKumulatif)}</td></tr>
            <tr><td></td><td></td><td>Saldo Awal / Laba Ditahan</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.saldoAwal)}</td></tr>
            <tr><td>Peralatan & Inventaris (Nilai Sisa)</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.nilaiSisaAsetTotal)}</td><td>Laba Berjalan</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.laba)}</td></tr>
            <tr class="fw-bold"><td>TOTAL ASET</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.totalAset)}</td><td>TOTAL PASIVA</td><td class="text-end">Rp ${formatRupiah(hasilNeraca.totalPasiva)}</td></tr>
        `;
    }
    // Tabel Arus Kas (memakai ulang tampilan tab Arus Kas yang sudah dirender oleh renderArusKas())
    renderArusKas();
    let elAK = document.getElementById('lpj-tabel-aruskas');
    if (elAK) {
        let ambil = (id) => document.getElementById(id)?.innerText || '-';
        elAK.innerHTML = `
            <tr><th colspan="2">A. AKTIVITAS OPERASIONAL</th></tr>
            <tr><td>Penerimaan Kas dari Pendapatan Usaha</td><td class="text-end">${ambil('ak-op-masuk')}</td></tr>
            <tr><td>Pembayaran Kas untuk Beban Operasional</td><td class="text-end">${ambil('ak-op-keluar')}</td></tr>
            <tr class="fw-bold"><td>Arus Kas Bersih Operasional</td><td class="text-end">${ambil('ak-op-bersih')}</td></tr>
            <tr><th colspan="2">B. AKTIVITAS INVESTASI</th></tr>
            <tr class="fw-bold"><td>Pembelian Aset Tetap</td><td class="text-end">${ambil('ak-investasi')}</td></tr>
            <tr><th colspan="2">C. AKTIVITAS PENDANAAN</th></tr>
            <tr class="fw-bold"><td>Penyertaan Modal Desa</td><td class="text-end">${ambil('ak-pendanaan')}</td></tr>
            <tr class="fw-bold"><td>Kenaikan (Penurunan) Kas Bersih</td><td class="text-end">${ambil('ak-kenaikan-bersih')}</td></tr>
            <tr><td>Saldo Kas Awal Periode</td><td class="text-end">${ambil('ak-saldo-awal')}</td></tr>
            <tr class="fw-bold fs-6"><td>SALDO KAS AKHIR PERIODE</td><td class="text-end">${ambil('ak-saldo-akhir')}</td></tr>
        `;
    }
    // Tabel Daftar Aset
    let elAset = document.getElementById('lpj-tabel-aset');
    if (elAset) {
        let barisAset = (asetTetapData || []).map(a => {
            let masaManfaat = a.masaManfaat || 4;
            let susutThn = a.susutPerTahun || Math.round((a.harga || 0) / masaManfaat);
            let usiaAset = Math.max(0, tahunSekarang - a.tahun);
            let nilaiSisa = Math.max(0, (a.harga || 0) - Math.min(a.harga || 0, usiaAset * susutThn));
            return `<tr><td>${escapeHtml(a.nama)}</td><td class="text-center">${a.jumlah || 1}</td><td>${escapeHtml(a.unit || '-')}</td><td class="text-center">${a.tahun || '-'}</td><td class="text-end">Rp ${formatRupiah(a.harga || 0)}</td><td class="text-end">Rp ${formatRupiah(nilaiSisa)}</td></tr>`;
        }).join('');
        elAset.innerHTML = `<tr><th>Nama Aset</th><th>Jml</th><th>Unit</th><th>Tahun</th><th class="text-end">Harga Beli</th><th class="text-end">Nilai Sisa</th></tr>${barisAset || '<tr><td colspan="6" class="text-center text-muted">Tidak ada data aset.</td></tr>'}`;
    }
    // Blok Tanda Tangan Pengurus + Lembar Pengesahan Pemerintah Desa & BPD (PENAMBAHAN)
    let elTtd = document.getElementById('lpj-ttd-area');
    if (elTtd) {
        let tglSekarang = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
        elTtd.innerHTML = `
            <p style="margin-top:20px;">${escapeHtml(ambilNamaDesa())}, ${tglSekarang}</p>
            <div style="display:flex; justify-content:space-between; margin-top:20px; text-align:center; gap:16px;">
                <div style="flex:1;"><p>Direktur BUMDes</p><div style="height:60px;"></div><p><strong>${escapeHtml(profilBUMDes.direktur || '-')}</strong></p></div>
                <div style="flex:1;"><p>Sekretaris</p><div style="height:60px;"></div><p><strong>${escapeHtml(profilBUMDes.sekretaris || '-')}</strong></p></div>
                <div style="flex:1;"><p>Bendahara</p><div style="height:60px;"></div><p><strong>${escapeHtml(profilBUMDes.bendahara || '-')}</strong></p></div>
            </div>
            <h4 style="margin-top:40px;">Lembar Pengesahan</h4>
            <p>Laporan Pertanggungjawaban ini telah diperiksa dan disahkan oleh:</p>
            <div style="display:flex; justify-content:space-between; margin-top:20px; text-align:center; gap:16px;">
                <div style="flex:1;"><p>Kepala Desa</p><div style="height:60px;"></div><p><strong>${escapeHtml(profilBUMDes.kepalaDesa || '-')}</strong></p></div>
                <div style="flex:1;"><p>Ketua BPD</p><div style="height:60px;"></div><p><strong>${escapeHtml(profilBUMDes.ketuaBPD || '-')}</strong></p></div>
                <div style="flex:1;"><p>Ketua Pengawas</p><div style="height:60px;"></div><p><strong>${escapeHtml(profilBUMDes.pengawas || '-')}</strong></p></div>
            </div>
        `;
    }
}
// =========================================================================
// PERBAIKAN TOTAL & MENDASAR: mesin cetak PDF diganti dari "screenshot HTML" (html2canvas)
// menjadi "gambar langsung dari data" (jsPDF + AutoTable murni vektor teks/tabel).
// =========================================================================
// AKAR MASALAH SEBELUMNYA: html2canvas bekerja dengan cara memotret tampilan visual sebuah elemen
// DOM. Cara ini SANGAT rapuh -- kalau elemen (atau leluhurnya) sedang "display:none" karena aturan
// CSS responsif (mis. class Bootstrap "d-none d-md-flex" yang dipakai di area cetak LPJ & kop surat
// resmi aplikasi ini), atau CSS lain yang tidak didukung penuh oleh html2canvas, hasil tangkapannya
// diam-diam KOSONG tanpa memunculkan pesan error apapun. Sudah dicoba ditambal berkali-kali dengan
// memaksa elemen tampil sementara, namun tetap tidak konsisten di berbagai perangkat/browser.
//
// SOLUSI PROFESIONAL & 100% ANDAL: PDF sekarang digambar LANGSUNG dari data aplikasi (bukan dari
// tampilan layar), memakai jsPDF (pembuat dokumen PDF) + AutoTable (penggambar tabel). Cara ini tidak
// pernah bergantung pada apakah sebuah elemen sedang terlihat di layar atau tidak, tidak peduli lebar
// layar perangkat, dan tidak pernah menghasilkan file kosong -- karena yang digambar adalah teks &
// angka dari variabel data itu sendiri, bukan hasil "foto" tampilan HTML.
// =========================================================================
// PENAMBAHAN: memastikan library jsPDF + plugin AutoTable sudah termuat sebelum mencetak, dan
// menampilkan pesan yang jelas (bukan gagal diam-diam) jika koneksi internet pengguna bermasalah
// saat memuat library dari CDN.
function pastikanMesinPdfSiap() {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        Swal.fire({ icon: 'error', title: 'Modul PDF Belum Siap', text: 'Library pembuat PDF gagal dimuat. Pastikan koneksi internet aktif, lalu muat ulang (refresh) halaman ini dan coba lagi.' });
        return null;
    }
    let ujiDoc = new window.jspdf.jsPDF();
    if (typeof ujiDoc.autoTable !== 'function') {
        Swal.fire({ icon: 'error', title: 'Modul Tabel PDF Belum Siap', text: 'Komponen tabel PDF (AutoTable) gagal dimuat. Pastikan koneksi internet aktif, lalu muat ulang (refresh) halaman ini dan coba lagi.' });
        return null;
    }
    return window.jspdf.jsPDF;
}
// PENAMBAHAN: menampilkan hasil PDF (Laporan/LPJ) dalam jendela pratinjau terlebih dahulu, agar
// pengguna bisa mengecek isinya sebelum benar-benar mengunduh atau mengirimnya ke printer. Dipakai
// bersama oleh cetakLaporanAktif() dan cetakLPJPDF() supaya perilakunya konsisten di semua laporan.
function tampilkanPreviewPDF(doc, namaFile, judulPreview) {
    let modalEl = document.getElementById('modalPreviewCetak');
    let iframe = document.getElementById('iframe-preview-cetak');
    let btnUnduh = document.getElementById('btn-unduh-preview-cetak');
    let btnCetak = document.getElementById('btn-cetak-preview-cetak');
    if (!modalEl || !iframe || !btnUnduh || !btnCetak) {
        // Jaga-jaga (mis. injectModals belum sempat jalan): tetap unduh langsung agar tidak gagal total.
        doc.save(namaFile);
        return;
    }
    let judulEl = document.getElementById('judul-modal-preview-cetak');
    if (judulEl) judulEl.innerHTML = `<i class="fas fa-file-pdf me-1"></i> Pratinjau Cetak${judulPreview ? ' - ' + judulPreview : ''}`;
    let blobUrl = doc.output('bloburl');
    iframe.src = blobUrl;
    btnUnduh.onclick = () => {
        doc.save(namaFile);
        Toast.fire({ icon: 'success', title: 'Berkas PDF berhasil diunduh!' });
    };
    btnCetak.onclick = () => {
        try {
            iframe.contentWindow.focus();
            iframe.contentWindow.print();
        } catch (e) {
            // Jaga-jaga jika browser memblokir print dari dalam iframe: buka di tab baru sebagai cadangan.
            window.open(blobUrl, '_blank');
        }
    };
    let modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modalEl.addEventListener('hidden.bs.modal', () => {
        URL.revokeObjectURL(blobUrl);
        iframe.src = 'about:blank';
    }, { once: true });
    modal.show();
}
// =========================================================================
// CETAK UNIVERSAL: menghasilkan berkas PDF asli untuk laporan/tab APAPUN yang sedang aktif dilihat
// pengguna, dengan cara mengekstrak TEKS dari tabel yang sedang tampil di layar (bukan memotretnya
// sebagai gambar), lalu menggambarnya ulang sebagai tabel PDF yang rapi & profesional.
// =========================================================================
// Profil Rendering
function renderProfilBUMDes() {
    document.querySelectorAll('.lbl-nama-bumdes').forEach(el => el.innerText = "BUMDES " + profilBUMDes.nama);
    let loginNama = document.getElementById('login-nama-bumdes'); if(loginNama) loginNama.innerText = "BUMDES " + profilBUMDes.nama;
    isiFormProfilDariState();
    renderOrgChart();
}
// Membuka UI Modal
function bukaModalTambahUnit() { new bootstrap.Modal(document.getElementById('modalTambahUnit')).show(); }
function bukaModalTambahAset() { new bootstrap.Modal(document.getElementById('modalTambahAset')).show(); }
function bukaModalTambahModal() { new bootstrap.Modal(document.getElementById('modalTambahModal')).show(); }
// =========================================================================
// 7. FUNGSI RENDER TAMPILAN TAMBAHAN (SEBELUMNYA TERPOTONG)
// =========================================================================
function renderUnitUsaha() {
    let container = document.getElementById('container-unit-usaha');
    let selectForm = document.getElementById('input-unit-usaha');
    let selectAset = document.getElementById('add-unit-aset');
    let selectsLaporanFilter = document.querySelectorAll('.filter-laporan-unit');
    // 1. Menggambar kartu unit usaha
    if (container) {
        let htmlString = '';
        if(unitUsahaData.length === 0) {
            htmlString = `<div class="col-12 text-center text-muted py-5 border rounded-3 bg-light">Belum ada unit usaha. Silakan tambahkan unit baru.</div>`;
        } else {
            unitUsahaData.forEach(unit => {
                htmlString += `
                    <div class="col-12 col-md-6 col-lg-4">
                        <div class="card-unit bg-serat-card p-3 h-100 d-flex flex-column justify-content-between">
                            <div>
                                <div class="d-flex align-items-start justify-content-between mb-3">
                                    <div class="d-flex align-items-center">
                                        <div class="rounded-3 p-3 me-3 text-white shadow-sm" style="background: linear-gradient(135deg, var(--accent-teal), #047857);">
                                            <i class="fas ${escapeHtml(unit.icon || 'fa-store')} fa-xl"></i>
                                        </div>
                                        <div>
                                            <h6 class="fw-bold mb-0 text-dark">${escapeHtml(unit.nama)}</h6>
                                            <small class="text-muted" style="font-size:0.72rem;">Unit Usaha BUMDes</small>
                                        </div>
                                    </div>
                                    <div class="d-flex gap-1">
                                        <button class="btn btn-sm btn-light border" onclick="bukaModalEditUnit('${unit.docId}')" title="Edit Unit"><i class="fas fa-pen text-primary" style="font-size:0.75rem;"></i></button>
                                        <button class="btn btn-sm btn-light border" onclick="hapusUnitUsaha('${unit.docId}')" title="Hapus Unit"><i class="fas fa-trash text-danger" style="font-size:0.75rem;"></i></button>
                                    </div>
                                </div>
                                <div class="p-3 bg-light rounded-3 mb-3 border">
                                    <small class="text-muted d-block fw-bold" style="font-size:0.68rem;">PENGELOLA UTAMA</small>
                                    <span class="fw-bold text-dark d-block mb-1">${escapeHtml(unit.pengelola)}</span>
                                    <span class="badge bg-opacity-10 text-teal border" style="color: var(--accent-teal); background-color: rgba(13,148,136,0.1); font-size:0.68rem;">${escapeHtml(unit.jabatan)}</span>
                                </div>
                                <div id="unit-rincian-${unit.docId}"></div>
                            </div>
                        </div>
                    </div>
                `;
            });
        }
        // PENAMBAHAN: kartu khusus transaksi umum (Bendahara Umum, tanpa alokasi unit)
        if (unitUsahaData.length > 0) {
            htmlString += `<div class="col-12 col-md-6 col-lg-4"><div class="card-unit bg-serat-card p-3 h-100"><div class="d-flex align-items-center mb-3"><div class="rounded-3 p-3 me-3 text-white shadow-sm" style="background: linear-gradient(135deg, #d97706, #b45309);"><i class="fas fa-landmark fa-xl"></i></div><div><h6 class="fw-bold mb-0 text-dark">Bendahara Umum</h6><small class="text-muted" style="font-size:0.72rem;">Bukan unit usaha - transaksi umum</small></div></div><div id="unit-rincian-umum"></div></div></div>`;
        }
        container.innerHTML = htmlString;
        renderRincianUnitKartu();
    }
    // 2. Memperbarui dropdown (pilihan) unit di form input
    if (selectForm) {
        let htmlSel = '';
        if (currentUser && currentUser.role !== 'Super Admin') {
            htmlSel = `<option value="${escapeHtml(currentUser.unit)}">${escapeHtml(currentUser.unit)}</option>`;
        } else {
            if(unitUsahaData.length === 0) htmlSel = `<option value="">Belum ada unit</option>`;
            unitUsahaData.forEach(u => htmlSel += `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`);
        }
        selectForm.innerHTML = htmlSel;
        terapkanModeUnitPades();
    }
    if (selectAset) {
        let htmlAset = '';
        unitUsahaData.forEach(u => htmlAset += `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`);
        selectAset.innerHTML = htmlAset;
    }
    // 3. Memperbarui filter laporan
    selectsLaporanFilter.forEach(sel => {
        let currentVal = sel.value; 
        let htmlFilter = '<option value="Semua">-- Konsolidasi Semua Unit --</option>';
        htmlFilter += `<option value="${FILTER_UMUM}">Umum / Bendahara Umum (tanpa unit)</option>`;
        unitUsahaData.forEach(u => htmlFilter += `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`);
        sel.innerHTML = htmlFilter;
        sel.value = currentVal || "Semua";
        if (sel.value !== (currentVal || 'Semua')) sel.value = 'Semua'; // PERBAIKAN: bila unit terpilih sudah dihapus, kembali ke Semua (bukan kosong)
    });
    renderRingkasanLaporan();
}
function renderNeracaSaldo() {
    let tbody = document.getElementById('tabel-neraca-saldo');
    if (!tbody) return;
    let totalPendapatanOp = 0, totalPendapatanNon = 0, totalBebanOp = 0, totalBebanNon = 0, totalModal = 0, totalKasLalu = 0, totalPades = 0;
    let dataFiltered = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(item => item.unitUsaha === currentUser.unit) : riwayatJurnal;
    dataFiltered.forEach(item => {
        if (item.namaKategori === 'Pendapatan Operasional') totalPendapatanOp += item.nominal;
        else if (item.namaKategori === 'Pendapatan Non-Operasional') totalPendapatanNon += item.nominal;
        else if (item.namaKategori === 'Beban Operasional') totalBebanOp += item.nominal;
        else if (item.namaKategori === 'Beban Non-Operasional') totalBebanNon += item.nominal;
        else if (item.namaKategori === 'Modal & Pendanaan') totalModal += item.nominal;
        else if (item.namaKategori === 'Kas Tahun Sebelumnya') totalKasLalu += item.nominal;
        else if (item.namaKategori === KATEGORI_PADES) totalPades += item.nominal;
    });
    let totalDebit = totalBebanOp + totalBebanNon + totalKasLalu + totalPades;
    let totalKredit = totalPendapatanOp + totalPendapatanNon + totalModal;
    tbody.innerHTML = `
        <tr><td class="fw-bold">1. Pendapatan Operasional Unit Usaha</td><td class="text-end text-muted">-</td><td class="text-end fw-bold">Rp ${formatRupiah(totalPendapatanOp)}</td></tr>
        <tr><td class="fw-bold">2. Pendapatan Non-Operasional</td><td class="text-end text-muted">-</td><td class="text-end fw-bold">Rp ${formatRupiah(totalPendapatanNon)}</td></tr>
        <tr><td class="fw-bold">3. Beban Operasional & Admin</td><td class="text-end fw-bold">Rp ${formatRupiah(totalBebanOp)}</td><td class="text-end text-muted">-</td></tr>
        <tr><td class="fw-bold">4. Beban Non-Operasional</td><td class="text-end fw-bold">Rp ${formatRupiah(totalBebanNon)}</td><td class="text-end text-muted">-</td></tr>
        <tr><td class="fw-bold">5. Penyertaan Modal & Pendanaan</td><td class="text-end text-muted">-</td><td class="text-end fw-bold">Rp ${formatRupiah(totalModal)}</td></tr>
        <tr><td class="fw-bold">6. Penambahan Kas Tahun Sebelumnya</td><td class="text-end fw-bold">Rp ${formatRupiah(totalKasLalu)}</td><td class="text-end text-muted">-</td></tr>
        <tr><td class="fw-bold">7. Pembagian Laba kepada Desa (PADes)</td><td class="text-end fw-bold">Rp ${formatRupiah(totalPades)}</td><td class="text-end text-muted">-</td></tr>
        <tr class="baris-total fs-6"><td style="color: var(--accent-teal);">TOTAL NERACA SALDO</td><td class="text-end" style="color: var(--accent-teal);">Rp ${formatRupiah(totalDebit)}</td><td class="text-end" style="color: var(--accent-teal);">Rp ${formatRupiah(totalKredit)}</td></tr>
    `;
}
function renderAsetTetap() {
    let tbody = document.getElementById('tabel-aset-tetap');
    if (!tbody) return;
    let dataFiltered = (currentUser && currentUser.role !== 'Super Admin') ? asetTetapData.filter(i => i.unit === currentUser.unit) : asetTetapData;
    let htmlString = '';
    let totalNilaiSisa = 0;
    let tahunSekarang = new Date().getFullYear();
    if (dataFiltered.length === 0) {
        htmlString = `<tr><td colspan="9" class="text-center text-muted py-4">Belum ada daftar inventaris / aset tetap.</td></tr>`;
    } else {
        dataFiltered.forEach(item => {
            let masaManfaat = item.masaManfaat || 4;
            let susutThn = item.susutPerTahun || Math.round(item.harga / masaManfaat);
            let usiaAset = Math.max(0, tahunSekarang - item.tahun);
            let totalPenyusutan = Math.min(item.harga, usiaAset * susutThn);
            let nilaiSisa = Math.max(0, item.harga - totalPenyusutan);
            totalNilaiSisa += nilaiSisa;
            htmlString += `
                <tr>
                    <td class="fw-bold text-dark">${escapeHtml(item.nama)}</td>
                    <td class="text-center">${item.jumlah || 1} Unit</td>
                    <td><span class="badge bg-info bg-opacity-10 text-dark border">${escapeHtml(item.unit)}</span></td>
                    <td>${item.tahun}</td>
                    <td class="text-end">Rp ${formatRupiah(item.harga)}</td>
                    <td class="text-center">${masaManfaat} Thn</td>
                    <td class="text-end text-danger">(Rp ${formatRupiah(susutThn)})</td>
                    <td class="text-end fw-bold text-success">Rp ${formatRupiah(nilaiSisa)}</td>
                    <td class="text-center no-print"><button class="btn btn-sm btn-outline-danger p-1 px-2" onclick="hapusAsetTetap('${item.docId}')" title="Hapus Aset"><i class="fas fa-trash"></i></button></td>
                </tr>
            `;
        });
    }
    tbody.innerHTML = htmlString;
    let neracaAset = document.getElementById('neraca-aset-tetap'); if(neracaAset) neracaAset.innerText = "Rp " + formatRupiah(totalNilaiSisa);
    renderNeraca();
}
// PENAMBAHAN: Fitur hapus data pada menu Inventaris & Aset Tetap.
async function hapusAsetTetap(docId) {
    let item = asetTetapData.find(a => a.docId === docId);
    let nama = item ? item.nama : 'aset ini';
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Hapus Aset Tetap?',
        html: `Aset <b>${escapeHtml(nama)}</b> akan dihapus permanen dari daftar inventaris.<br><small class="text-muted">Nilai penyusutan & neraca akan otomatis diperbarui setelah dihapus.</small>`,
        showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    try {
        await db.collection("asets").doc(docId).delete();
        catatLog('Aset Tetap', `Menghapus aset '${nama}' dari daftar inventaris.`);
        Toast.fire({ icon: 'success', title: 'Aset berhasil dihapus.' });
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Menghapus Aset', text: err.message });
    }
}
// =========================================================================
// 8. POSISI KEUANGAN (NERACA) & FUNGSI SIMPAN DATA YANG SEBELUMNYA HILANG
// =========================================================================
function renderNeraca() {
    let hasil = hitungNilaiLaporanUntukNeraca();
    let set = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    set('neraca-kas-bank', formatRupiah(hasil.kasBank));
    set('neraca-piutang-usaha', formatRupiah(hasil.tPiutang));
    set('neraca-hutang-usaha', formatRupiah(hasil.tHutang));
    set('neraca-modal-disetor', formatRupiah(hasil.totalModalKumulatif));
    set('neraca-saldo-awal', formatRupiah(hasil.saldoAwal));
    set('neraca-laba-berjalan', formatRupiah(hasil.laba));
    set('neraca-pembagian-pades', hasil.tPades > 0 ? '(' + formatRupiah(hasil.tPades) + ')' : '0');
    set('total-aset', formatRupiah(hasil.totalAset));
    set('total-pasiva', formatRupiah(hasil.totalPasiva));
    renderRingkasanLaporan();
}
function hitungNilaiLaporanUntukNeraca() {
    let tPop = 0, tPnon = 0, tBopKas = 0, tBnon = 0, tPiutang = 0, tHutang = 0, tKasLalu = 0, tPades = 0;
    let dataFiltered = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(i => i.unitUsaha === currentUser.unit) : riwayatJurnal;
    dataFiltered.forEach(i => {
        if (i.namaKategori === 'Pendapatan Operasional') tPop += i.nominal;
        else if (i.namaKategori === 'Pendapatan Non-Operasional') tPnon += i.nominal;
        else if (i.namaKategori === 'Beban Operasional') tBopKas += i.nominal;
        else if (i.namaKategori === 'Beban Non-Operasional') tBnon += i.nominal;
        else if (i.namaKategori === 'Piutang Usaha') tPiutang += i.nominal;
        else if (i.namaKategori === 'Hutang Usaha') tHutang += i.nominal;
        else if (i.namaKategori === 'Pelunasan Piutang Usaha') tPiutang -= i.nominal;
        else if (i.namaKategori === 'Pelunasan Hutang Usaha') tHutang -= i.nominal;
        else if (i.namaKategori === 'Kas Tahun Sebelumnya') tKasLalu += i.nominal;
        else if (i.namaKategori === KATEGORI_PADES) tPades += i.nominal;
    });
    let dataAsetFiltered = (currentUser && currentUser.role !== 'Super Admin') ? asetTetapData.filter(a => a.unit === currentUser.unit) : asetTetapData;
    let totalSusut = 0, totalPembelianAset = 0, nilaiSisaAsetTotal = 0;
    let tahunSekarang = new Date().getFullYear();
    dataAsetFiltered.forEach(a => {
        let masaManfaat = a.masaManfaat || 4;
        let susutThn = a.susutPerTahun || Math.round(a.harga / masaManfaat);
        totalSusut += susutThn;
        totalPembelianAset += (a.harga || 0);
        let usiaAset = Math.max(0, tahunSekarang - a.tahun);
        let totalPenyusutan = Math.min(a.harga, usiaAset * susutThn);
        nilaiSisaAsetTotal += Math.max(0, a.harga - totalPenyusutan);
    });
    let totalModalKumulatif = 0, totalModalTahunIni = 0;
    (historiModalData || []).forEach(m => {
        totalModalKumulatif += (m.nominal || 0);
        if (parseInt(m.tahun) === tahunSekarang) totalModalTahunIni += (m.nominal || 0);
    });
    let tPendapatan = tPop + tPnon;
    let tBebanAkrual = (tBopKas + totalSusut) + tBnon;
    let laba = tPendapatan - tBebanAkrual;
    let kasBank = (tPop + tPnon + tHutang + tKasLalu + totalModalTahunIni) - (tBopKas + tBnon + tPiutang + totalPembelianAset + tPades);
    let totalAset = kasBank + tPiutang + nilaiSisaAsetTotal;
    let totalPasiva = tHutang + totalModalKumulatif + tKasLalu + laba - tPades;
    return { saldoAwal: tKasLalu, tPades, tPop, tPnon, tBopKas, tBnon, tPiutang, tHutang, totalSusut, totalPembelianAset, nilaiSisaAsetTotal, totalModalKumulatif, totalModalTahunIni, tPendapatan, tBebanAkrual, laba, kasBank, totalAset, totalPasiva };
}
// ================= MODAL DESA & PADes =================
function renderModalPades() {
    let totalEl = document.getElementById('val-total-modal-desa');
    let listSimulasi = document.getElementById('list-simulasi-pades');
    let tabelHistori = document.getElementById('tabel-histori-modal');
    if (!totalEl && !listSimulasi && !tabelHistori) return;
    let totalModal = (historiModalData || []).reduce((a, b) => a + (b.nominal || 0), 0);
    let hasil = hitungNilaiLaporanUntukNeraca();
    let dasarSimulasi = Math.max(0, hasil.laba);
    if (totalEl) totalEl.innerText = "Rp " + formatRupiah(totalModal);
    if (listSimulasi) {
        if (padesConfigList.length === 0) {
            listSimulasi.innerHTML = `<li class="list-group-item text-muted text-center small">Belum ada konfigurasi alokasi PADes. Klik tombol "Tambah" untuk membuat komponen alokasi.</li>`;
        } else {
            let real = hitungRealisasiPades();
            let totalPersen = Math.round(padesConfigList.reduce((a, p) => a + (Number(p.persen) || 0), 0) * 100) / 100;
            let totalSimulasi = 0, realTerpetakan = 0;
            let barisHtml = padesConfigList.map((p, idx) => {
                let nilai = Math.round(dasarSimulasi * (Number(p.persen) || 0) / 100);
                let r = real.perKomponen[p.ket] || 0;
                totalSimulasi += nilai; realTerpetakan += r;
                return `
                <li class="list-group-item px-0">
                    <div class="d-flex justify-content-between align-items-center gap-2">
                        <span class="${escapeHtml(p.warna || 'text-dark')}"><i class="fas fa-circle me-2" style="font-size:0.5rem;"></i>${escapeHtml(p.ket)} (${Number(p.persen) || 0}%)</span>
                        <span class="d-flex align-items-center gap-1">
                            <span class="fw-bold text-dark me-1">Rp ${formatRupiah(nilai)}</span>
                            <button type="button" class="btn btn-sm btn-outline-primary p-1 px-2" title="Edit komponen" onclick="editKomponenPADes(${idx})"><i class="fas fa-pen"></i></button>
                            <button type="button" class="btn btn-sm btn-outline-danger p-1 px-2" title="Hapus komponen" onclick="hapusKomponenPADes(${idx})"><i class="fas fa-trash"></i></button>
                        </span>
                    </div>
                    <small class="text-muted fw-normal d-block mt-1">Realisasi tercatat: Rp ${formatRupiah(r)}</small>
                </li>`;
            }).join('');
            let selisihPersen = Math.round((100 - totalPersen) * 100) / 100;
            let badgePersen = Math.abs(selisihPersen) < 0.001
                ? `<span class="badge bg-success ms-1">100% - lengkap</span>`
                : `<span class="badge bg-warning text-dark ms-1">${selisihPersen > 0 ? 'kurang ' + selisihPersen : 'lebih ' + Math.abs(selisihPersen)}%</span>`;
            let lainnya = Math.max(0, real.total - realTerpetakan);
            let sisaRealisasi = totalSimulasi - real.total;
            barisHtml += `
                <li class="list-group-item px-0 d-flex justify-content-between align-items-center"><span class="text-muted">Total alokasi</span><span class="fw-bold text-dark">${totalPersen}% ${badgePersen}</span></li>
                <li class="list-group-item px-0 d-flex justify-content-between align-items-center"><span class="text-muted">Total simulasi</span><span class="fw-bold text-dark">Rp ${formatRupiah(totalSimulasi)}</span></li>
                <li class="list-group-item px-0 d-flex justify-content-between align-items-center"><span class="text-muted">Total realisasi (transaksi Bendahara Umum)</span><span class="fw-bold text-primary">Rp ${formatRupiah(real.total)}</span></li>
                ${lainnya > 0 ? `<li class="list-group-item px-0 d-flex justify-content-between align-items-center"><span class="text-muted">Realisasi di luar komponen di atas</span><span class="fw-bold text-dark">Rp ${formatRupiah(lainnya)}</span></li>` : ''}
                <li class="list-group-item px-0 d-flex justify-content-between align-items-center"><span class="text-muted">${sisaRealisasi >= 0 ? 'Sisa belum direalisasikan' : 'Realisasi melebihi simulasi'}</span><span class="fw-bold ${sisaRealisasi >= 0 ? 'text-success' : 'text-danger'}">Rp ${formatRupiah(Math.abs(sisaRealisasi))}</span></li>`;
            listSimulasi.innerHTML = barisHtml;
        }
    }
    renderRingkasanLaporan();
    if (tabelHistori) {
        if (!historiModalData || historiModalData.length === 0) {
            tabelHistori.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">Belum ada histori setoran modal.</td></tr>`;
        } else {
            tabelHistori.innerHTML = historiModalData.map(m => `
                <tr>
                    <td>${escapeHtml(String(m.tahun))}</td>
                    <td>${escapeHtml(m.sumber || '-')}</td>
                    <td>${escapeHtml(m.keterangan || '-')}</td>
                    <td class="text-end fw-bold text-success">Rp ${formatRupiah(m.nominal || 0)}</td>
                </tr>
            `).join('');
        }
    }
}
// Menyimpan konfigurasi simulasi PADes ke perangkat & cloud. Bila cloud gagal, perubahan dibatalkan (tidak lagi
// menampilkan "berhasil" padahal gagal tersimpan) dan nilai tak terdefinisi dibersihkan agar Firestore tidak menolak.
async function simpanKonfigurasiPades(listBaru, pesanLog, pesanToast) {
    let listLama = padesConfigList;
    let bersih = JSON.parse(JSON.stringify(listBaru)).map((p, i) => ({
        ket: String(p.ket || '').trim(), persen: Number(p.persen) || 0, warna: p.warna || ['text-success', 'text-primary', 'text-warning', 'text-info', 'text-danger', 'text-secondary'][i % 6]
    }));
    padesConfigList = bersih;
    try { localStorage.setItem('siak_pades_list', JSON.stringify(padesConfigList)); } catch (e) {}
    renderModalPades();
    try {
        await db.collection("settings").doc("pades").set({ list: padesConfigList });
    } catch (e) {
        padesConfigList = listLama;
        try { localStorage.setItem('siak_pades_list', JSON.stringify(padesConfigList)); } catch (x) {}
        renderModalPades();
        Swal.fire({ icon: 'error', title: 'Gagal Menyimpan ke Cloud', text: e.message });
        return false;
    }
    catatLog('Konfigurasi PADes', pesanLog);
    Toast.fire({ icon: 'success', title: pesanToast });
    return true;
}
// Bila nama komponen diganti, label pada transaksi realisasi ikut diperbarui agar realisasi tidak "hilang"
async function pindahkanLabelRealisasiPades(lama, baru) {
    let target = (riwayatJurnal || []).filter(j => j.namaKategori === KATEGORI_PADES && j.komponenPades === lama && j.docId);
    if (!target.length) return;
    try {
        let batch = db.batch();
        target.forEach(j => batch.update(db.collection("jurnal").doc(j.docId), { komponenPades: baru }));
        await batch.commit();
    } catch (e) { console.warn('Gagal memperbarui label realisasi PADes:', e.message); }
}
function validasiKomponenPades(ket, persen, idxAbaikan) {
    if (!ket) return 'Nama komponen wajib diisi.';
    if (isNaN(persen) || persen < 0 || persen > 100) return 'Persentase harus berupa angka antara 0 sampai 100.';
    if (padesConfigList.some((x, i) => i !== idxAbaikan && String(x.ket || '').trim().toLowerCase() === ket.toLowerCase())) return 'Nama komponen sudah dipakai. Gunakan nama lain.';
    let lain = padesConfigList.reduce((a, x, i) => a + (i === idxAbaikan ? 0 : (Number(x.persen) || 0)), 0);
    if (lain + persen > 100.0001) return 'Total persentase melebihi 100% (komponen lain sudah ' + (Math.round(lain * 100) / 100) + '%).';
    return '';
}
async function tambahKomponenPADes() {
    let totalSaatIni = padesConfigList.reduce((a, p) => a + (Number(p.persen) || 0), 0);
    let sisa = Math.max(0, Math.round((100 - totalSaatIni) * 100) / 100);
    let res = await Swal.fire({
        title: 'Tambah Komponen PADes',
        html: `<div class="text-start">
            <label class="form-label small fw-bold">Nama Komponen</label>
            <input type="text" id="tambah-pades-ket" class="form-control mb-3" maxlength="80" placeholder="Contoh: Dana Cadangan">
            <label class="form-label small fw-bold">Persentase (%)</label>
            <div class="input-group"><input type="number" id="tambah-pades-persen" class="form-control" min="0" max="100" step="0.01" value="${sisa}"><span class="input-group-text">%</span></div>
            <small class="text-muted d-block mt-2">Sisa persentase yang belum dialokasikan: ${sisa}%.</small></div>`,
        showCancelButton: true, confirmButtonText: 'Tambah', cancelButtonText: 'Batal', confirmButtonColor: '#0d9488',
        preConfirm: () => {
            let ket = document.getElementById('tambah-pades-ket').value.trim();
            let persen = parseFloat(document.getElementById('tambah-pades-persen').value);
            let pesan = validasiKomponenPades(ket, persen, -1);
            if (pesan) { Swal.showValidationMessage(pesan); return false; }
            return { ket: ket, persen: Math.round(persen * 100) / 100 };
        }
    });
    if (!res.isConfirmed) return;
    let listBaru = JSON.parse(JSON.stringify(padesConfigList));
    listBaru.push({ ket: res.value.ket, persen: res.value.persen });
    await simpanKonfigurasiPades(listBaru, `Menambah komponen PADes '${res.value.ket}' (${res.value.persen}%).`, 'Komponen PADes ditambahkan!');
}
async function editKomponenPADes(idx) {
    let p = padesConfigList[idx];
    if (!p) { Toast.fire({ icon: 'error', title: 'Komponen tidak ditemukan. Muat ulang halaman.' }); return; }
    let ketAwal = p.ket, persenAwal = Number(p.persen) || 0;
    let lain = Math.round(padesConfigList.reduce((a, x, i) => a + (i === idx ? 0 : (Number(x.persen) || 0)), 0) * 100) / 100;
    let res = await Swal.fire({
        title: 'Edit Komponen PADes',
        html: `<div class="text-start">
            <label class="form-label small fw-bold">Nama Komponen</label>
            <input type="text" id="edit-pades-ket" class="form-control mb-3" maxlength="80" value="${escapeHtml(ketAwal)}">
            <label class="form-label small fw-bold">Persentase (%)</label>
            <div class="input-group"><input type="number" id="edit-pades-persen" class="form-control" min="0" max="100" step="0.01" value="${persenAwal}"><span class="input-group-text">%</span></div>
            <small class="text-muted d-block mt-2">Komponen lain sudah ${lain}%. Total seluruh komponen tidak boleh melebihi 100%.</small></div>`,
        showCancelButton: true, confirmButtonText: 'Simpan', cancelButtonText: 'Batal', confirmButtonColor: '#0d9488',
        preConfirm: () => {
            let ket = document.getElementById('edit-pades-ket').value.trim();
            let persen = parseFloat(document.getElementById('edit-pades-persen').value);
            let pesan = validasiKomponenPades(ket, persen, idx);
            if (pesan) { Swal.showValidationMessage(pesan); return false; }
            return { ket: ket, persen: Math.round(persen * 100) / 100 };
        }
    });
    if (!res.isConfirmed) return;
    let sekarang = padesConfigList[idx];
    if (!sekarang || sekarang.ket !== ketAwal) { Swal.fire({ icon: 'warning', title: 'Data Berubah', text: 'Daftar komponen berubah saat Anda mengedit. Silakan ulangi.' }); return; }
    let listBaru = JSON.parse(JSON.stringify(padesConfigList));
    listBaru[idx].ket = res.value.ket; listBaru[idx].persen = res.value.persen;
    let ok = await simpanKonfigurasiPades(listBaru, `Mengubah komponen PADes '${ketAwal}' (${persenAwal}%) menjadi '${res.value.ket}' (${res.value.persen}%).`, 'Komponen PADes diperbarui!');
    if (ok && ketAwal !== res.value.ket) await pindahkanLabelRealisasiPades(ketAwal, res.value.ket);
}
async function hapusKomponenPADes(idx) {
    let p = padesConfigList[idx];
    if (!p) { Toast.fire({ icon: 'error', title: 'Komponen tidak ditemukan. Muat ulang halaman.' }); return; }
    let realisasi = hitungRealisasiPades().perKomponen[p.ket] || 0;
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Hapus Komponen PADes?',
        html: `Komponen <b>${escapeHtml(p.ket)}</b> (${Number(p.persen) || 0}%) akan dihapus dari simulasi.` + (realisasi > 0 ? `<br><small class="text-muted">Transaksi realisasi yang sudah dicatat (Rp ${formatRupiah(realisasi)}) tetap tersimpan di Jurnal Umum.</small>` : '') + `<br><small class="text-muted">Total persentase sisa komponen akan menjadi ${Math.round(padesConfigList.reduce((a, x, i) => a + (i === idx ? 0 : (Number(x.persen) || 0)), 0) * 100) / 100}%.</small>`,
        showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    let sekarang = padesConfigList[idx];
    if (!sekarang || sekarang.ket !== p.ket) { Swal.fire({ icon: 'warning', title: 'Data Berubah', text: 'Daftar komponen berubah. Silakan ulangi.' }); return; }
    let listBaru = padesConfigList.filter((x, i) => i !== idx);
    await simpanKonfigurasiPades(listBaru, `Menghapus komponen PADes '${p.ket}' (${Number(p.persen) || 0}%).`, 'Komponen PADes dihapus.');
}
function bukaModalEditPADes() {
    if (padesConfigList.length === 0) { Toast.fire({ icon: 'info', title: 'Belum ada komponen. Klik "Tambah" terlebih dahulu.' }); return; }
    let htmlForm = padesConfigList.map((p, idx) => `
        <div class="row g-2 mb-2 align-items-center">
            <div class="col-7"><input type="text" class="form-control form-control-sm" value="${escapeHtml(p.ket)}" data-idx="${idx}" data-field="ket"></div>
            <div class="col-5"><div class="input-group input-group-sm"><input type="number" min="0" max="100" step="0.01" class="form-control" value="${Number(p.persen) || 0}" data-idx="${idx}" data-field="persen"><span class="input-group-text">%</span></div></div>
        </div>
    `).join('');
    Swal.fire({
        title: 'Edit Alokasi Simulasi PADes', html: `<div id="form-edit-pades" class="text-start">${htmlForm}</div><small class="text-muted d-block mt-2">Total persentase harus tepat 100%.</small>`,
        showCancelButton: true, confirmButtonText: 'Simpan Alokasi', cancelButtonText: 'Batal', confirmButtonColor: '#0d9488',
        preConfirm: () => {
            let inputs = document.querySelectorAll('#form-edit-pades input');
            let dataBaru = JSON.parse(JSON.stringify(padesConfigList));
            inputs.forEach(inp => {
                let idx = parseInt(inp.dataset.idx);
                if (inp.dataset.field === 'ket') dataBaru[idx].ket = inp.value.trim();
                else dataBaru[idx].persen = parseFloat(inp.value);
            });
            let namaPakai = {};
            for (let i = 0; i < dataBaru.length; i++) {
                let d = dataBaru[i];
                if (!d.ket) { Swal.showValidationMessage('Nama komponen baris ke-' + (i + 1) + ' wajib diisi.'); return false; }
                if (isNaN(d.persen) || d.persen < 0 || d.persen > 100) { Swal.showValidationMessage('Persentase "' + d.ket + '" harus antara 0 sampai 100.'); return false; }
                let k = d.ket.toLowerCase();
                if (namaPakai[k]) { Swal.showValidationMessage('Nama komponen "' + d.ket + '" dobel. Gunakan nama berbeda.'); return false; }
                namaPakai[k] = true;
            }
            let total = Math.round(dataBaru.reduce((a, p) => a + (Number(p.persen) || 0), 0) * 100) / 100;
            if (Math.abs(total - 100) > 0.001) { Swal.showValidationMessage('Total persentase harus tepat 100% (saat ini ' + total + '%).'); return false; }
            return dataBaru;
        }
    }).then(async res => {
        if (res.isConfirmed) {
            let lama = padesConfigList.map(p => p.ket);
            let ok = await simpanKonfigurasiPades(res.value, 'Mengubah alokasi persentase simulasi PADes.', 'Alokasi PADes disimpan!');
            if (ok) { for (let i = 0; i < res.value.length; i++) { if (lama[i] && lama[i] !== res.value[i].ket) await pindahkanLabelRealisasiPades(lama[i], res.value[i].ket); } }
        }
    });
}
async function simpanUnitUsahaBaru(event) {
    event.preventDefault();
    let nama = document.getElementById('add-nama-unit').value.trim();
    let pengelola = document.getElementById('add-pengelola-unit').value.trim();
    let jabatan = document.getElementById('add-jabatan-unit').value.trim();
    if (!nama || !pengelola) { Toast.fire({ icon: 'warning', title: 'Nama unit & pengelola wajib diisi.' }); return; }
    // PERBAIKAN: "Semua" adalah nilai khusus (transaksi umum Bendahara Umum) dan nama ganda akan mencampur laporan dua unit.
    if (nama.toLowerCase() === 'semua') { Toast.fire({ icon: 'warning', title: 'Nama "Semua" dicadangkan oleh sistem. Gunakan nama lain.' }); return; }
    if (unitUsahaData.some(u => (u.nama || '').trim().toLowerCase() === nama.toLowerCase())) { Toast.fire({ icon: 'warning', title: 'Nama unit usaha sudah ada. Gunakan nama yang berbeda.' }); return; }
    try { await db.collection("units").add({ nama, pengelola, jabatan: jabatan || 'Pengelola Unit', icon: 'fa-store' }); }
    catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Menambah Unit', text: err.message }); return; }
    catatLog('Unit Usaha', `Menambahkan unit usaha baru: ${nama}`);
    let modalEl = document.getElementById('modalTambahUnit');
    if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
    event.target.reset();
    Toast.fire({ icon: 'success', title: 'Unit usaha berhasil ditambahkan!' });
}
function bukaModalEditUnit(docId) {
    let unit = unitUsahaData.find(u => u.docId === docId);
    if (!unit) return;
    editUnitDocId = docId;
    document.getElementById('edit-nama-unit').value = unit.nama || '';
    document.getElementById('edit-pengelola-unit').value = unit.pengelola || '';
    document.getElementById('edit-jabatan-unit').value = unit.jabatan || '';
    new bootstrap.Modal(document.getElementById('modalEditUnit')).show();
}
async function simpanEditUnit(event) {
    event.preventDefault();
    if (!editUnitDocId) return;
    let nama = document.getElementById('edit-nama-unit').value.trim();
    let pengelola = document.getElementById('edit-pengelola-unit').value.trim();
    let jabatan = document.getElementById('edit-jabatan-unit').value.trim();
    if (!nama || !pengelola) { Toast.fire({ icon: 'warning', title: 'Nama unit & pengelola wajib diisi.' }); return; }
    let unitLamaObj = unitUsahaData.find(u => u.docId === editUnitDocId);
    let namaLama = unitLamaObj ? unitLamaObj.nama : nama;
    if (nama.toLowerCase() === 'semua') { Toast.fire({ icon: 'warning', title: 'Nama "Semua" dicadangkan oleh sistem. Gunakan nama lain.' }); return; }
    if (unitUsahaData.some(u => u.docId !== editUnitDocId && (u.nama || '').trim().toLowerCase() === nama.toLowerCase())) { Toast.fire({ icon: 'warning', title: 'Nama unit usaha sudah dipakai unit lain.' }); return; }
    try {
        // PERBAIKAN: bila nama unit diganti, seluruh transaksi (semua tahun), aset, dan akun akses atas nama lama ikut dipindahkan
        // ke nama baru. Sebelumnya data lama "yatim" (tetap bernama lama) sehingga hilang dari laporan & rincian unit tersebut.
        if (nama !== namaLama) {
            let migrasi = async (koleksi, bidang) => {
                let snap = await db.collection(koleksi).where(bidang, '==', namaLama).get();
                let docs = snap.docs || []; let ubah = {}; ubah[bidang] = nama;
                for (let i = 0; i < docs.length; i += 400) {
                    let batch = db.batch();
                    docs.slice(i, i + 400).forEach(d => batch.update(d.ref, ubah));
                    await batch.commit();
                }
                return docs.length;
            };
            let nJ = await migrasi('jurnal', 'unitUsaha'), nA = await migrasi('asets', 'unit'), nU = await migrasi('unitAccounts', 'unitNama');
            catatLog('Unit Usaha', `Nama unit '${namaLama}' diganti '${nama}': ${nJ} transaksi, ${nA} aset, ${nU} akun akses ikut dipindahkan.`);
        }
        await db.collection("units").doc(editUnitDocId).update({ nama, pengelola, jabatan: jabatan || 'Pengelola Unit' });
    } catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Memperbarui Unit', text: err.message }); return; }
    catatLog('Unit Usaha', `Memperbarui data unit usaha: ${nama}`);
    let modalEl = document.getElementById('modalEditUnit');
    if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
    editUnitDocId = null;
    Toast.fire({ icon: 'success', title: 'Unit usaha berhasil diperbarui!' });
}
async function hapusUnitUsaha(docId) {
    let unit = unitUsahaData.find(u => u.docId === docId);
    let nama = unit ? unit.nama : 'unit ini';
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Hapus Unit Usaha?',
        html: `Unit <b>${escapeHtml(nama)}</b> akan dihapus dari daftar.<br><small class="text-muted">Data transaksi/aset yang sudah tercatat atas nama unit ini tidak akan otomatis terhapus.</small>`,
        showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    await db.collection("units").doc(docId).delete();
    catatLog('Unit Usaha', `Menghapus unit usaha: ${nama}`);
    Toast.fire({ icon: 'success', title: 'Unit usaha telah dihapus.' });
}
// =========================================================================
// 6b. KELOLA AKUN AKSES PENANGGUNG JAWAB UNIT USAHA
// =========================================================================
function bukaModalTambahAkunUnit() {
    let selectUnit = document.getElementById('add-unit-akun');
    if (selectUnit) {
        let html = '<option value="">-- Pilih Unit Usaha --</option>';
        unitUsahaData.forEach(u => html += `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`);
        selectUnit.innerHTML = html;
    }
    if (unitUsahaData.length === 0) {
        Toast.fire({ icon: 'warning', title: 'Tambahkan unit usaha terlebih dahulu sebelum membuat akun.' });
        return;
    }
    new bootstrap.Modal(document.getElementById('modalTambahAkunUnit')).show();
}
async function simpanAkunUnitBaru(event) {
    event.preventDefault();
    let unitNama = document.getElementById('add-unit-akun').value;
    let email = document.getElementById('add-username-akun').value.trim().toLowerCase();
    let pass = document.getElementById('add-password-akun').value;
    if (!unitNama) { Toast.fire({ icon: 'warning', title: 'Pilih unit usaha terlebih dahulu.' }); return; }
    if (!email || !email.includes('@')) { Toast.fire({ icon: 'warning', title: 'Username harus berupa format email, contoh: warungdesa@bumdes.id' }); return; }
    if (!pass || pass.length < 6) { Toast.fire({ icon: 'warning', title: 'Password minimal 6 karakter.' }); return; }
    if (email === 'bumdes@karangmakmur.com') { Toast.fire({ icon: 'warning', title: 'Username tersebut dipakai untuk akun Super Admin.' }); return; }
    Swal.fire({ title: 'Membuat Akun...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });
    try {
        let cekDoc = await db.collection("unitAccounts").doc(email).get();
        if (cekDoc.exists) {
            Swal.fire({ icon: 'error', title: 'Gagal', text: 'Username tersebut sudah terdaftar.' });
            return;
        }
        // Buat akun di Firebase Auth lewat instance kedua agar sesi Admin tidak terganggu
        let secAuth = getSecondaryAuth();
        await secAuth.createUserWithEmailAndPassword(email, pass);
        await secAuth.signOut();
        await db.collection("unitAccounts").doc(email).set({
            email: email, unitNama: unitNama, aktif: true, dibuatPada: new Date().toISOString()
        });
        catatLog('Hak Akses Unit', `Membuat akun akses untuk unit '${unitNama}' dengan username ${email}`);
        let modalEl = document.getElementById('modalTambahAkunUnit');
        if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
        event.target.reset();
        Swal.fire({ icon: 'success', title: 'Akun Berhasil Dibuat!', html: `Beritahukan Username <b>${escapeHtml(email)}</b> dan password kepada penanggung jawab unit <b>${escapeHtml(unitNama)}</b>.` });
    } catch (err) {
        let pesan = err.code === 'auth/email-already-in-use' ? 'Username tersebut sudah terdaftar di sistem otentikasi.' : err.message;
        Swal.fire({ icon: 'error', title: 'Gagal Membuat Akun', text: pesan });
    }
}
function renderTabelAksesUnit() {
    let tbody = document.getElementById('tabel-akses-unit');
    if (!tbody) return;
    if (aksesUnitData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">Belum ada akun akses unit yang dibuat.</td></tr>`;
        return;
    }
    let html = '';
    aksesUnitData.forEach(akun => {
        let statusAktif = akun.aktif !== false;
        html += `
            <tr>
                <td class="fw-bold">${escapeHtml(akun.unitNama || '-')}</td>
                <td>${escapeHtml(akun.email || akun.docId)}</td>
                <td><span class="badge bg-success bg-opacity-10 text-success border">Input Laporan</span></td>
                <td>
                    <span class="badge ${statusAktif ? 'bg-success' : 'bg-secondary'}" style="cursor:pointer;" onclick="toggleStatusAksesUnit('${akun.docId}', ${!statusAktif})" title="Klik untuk ubah status">
                        ${statusAktif ? 'Aktif' : 'Nonaktif'}
                    </span>
                </td>
                <td class="text-center">
                    <button class="btn btn-sm btn-outline-danger" onclick="hapusAksesUnit('${akun.docId}')" title="Hapus Akses"><i class="fas fa-trash"></i></button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}
async function toggleStatusAksesUnit(docId, statusBaru) {
    await db.collection("unitAccounts").doc(docId).update({ aktif: statusBaru });
    catatLog('Hak Akses Unit', `Mengubah status akses akun '${docId}' menjadi ${statusBaru ? 'Aktif' : 'Nonaktif'}.`);
    Toast.fire({ icon: 'success', title: `Status akses diubah menjadi ${statusBaru ? 'Aktif' : 'Nonaktif'}.` });
}
async function hapusAksesUnit(docId) {
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Hapus Akses Akun?',
        html: `Akun <b>${escapeHtml(docId)}</b> tidak akan bisa login lagi ke sistem.<br><small class="text-muted">Catatan: akun otentikasinya sendiri tetap ada di Firebase (bila ingin dihapus total, hapus manual lewat Firebase Console &gt; Authentication).</small>`,
        showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    await db.collection("unitAccounts").doc(docId).delete();
    catatLog('Hak Akses Unit', `Menghapus akses akun '${docId}'.`);
    Toast.fire({ icon: 'success', title: 'Akses akun telah dihapus.' });
}
async function simpanAsetBaru(event) {
    event.preventDefault();
    let nama = document.getElementById('add-nama-aset').value.trim();
    let unit = document.getElementById('add-unit-aset').value;
    let tahun = parseInt(document.getElementById('add-tahun-aset').value);
    let harga = ambilAngka(document.getElementById('add-harga-aset').value);
    let masaManfaat = parseInt(document.getElementById('add-manfaat-aset')?.value) || 4;
    let jumlah = parseInt(document.getElementById('add-jumlah-aset')?.value) || 1;
    if (!nama || !harga) { Toast.fire({ icon: 'warning', title: 'Nama & harga aset wajib diisi.' }); return; }
    // PERBAIKAN: tahun kosong/tidak valid sebelumnya tersimpan sebagai NaN dan merusak perhitungan penyusutan.
    if (!tahun || tahun < 1990 || tahun > new Date().getFullYear() + 1) { Toast.fire({ icon: 'warning', title: 'Tahun perolehan aset tidak valid.' }); return; }
    if (!unit) { Toast.fire({ icon: 'warning', title: 'Pilih unit usaha untuk aset ini.' }); return; }
    let susutPerTahun = Math.round(harga / masaManfaat);
    try { await db.collection("asets").add({ nama, unit, tahun, harga, masaManfaat, susutPerTahun, jumlah }); }
    catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Menyimpan Aset', text: err.message }); return; }
    catatLog('Aset Tetap', `Menambahkan aset '${nama}' senilai Rp ${formatRupiah(harga)} untuk ${unit}`);
    let modalEl = document.getElementById('modalTambahAset');
    if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
    event.target.reset();
    Toast.fire({ icon: 'success', title: 'Aset berhasil ditambahkan!' });
}
async function simpanModalDesaBaru(event) {
    event.preventDefault();
    let tahun = parseInt(document.getElementById('add-tahun-modal').value);
    let sumber = document.getElementById('add-sumber-modal').value.trim();
    let keterangan = document.getElementById('add-keterangan-modal').value.trim();
    let nominal = ambilAngka(document.getElementById('add-nominal-modal').value);
    if (!tahun || !nominal) { Toast.fire({ icon: 'warning', title: 'Tahun & nominal wajib diisi.' }); return; }
    try { await db.collection("modals").add({ tahun, sumber: sumber || 'Pemerintah Desa', keterangan: keterangan || '-', nominal }); }
    catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Menyimpan Modal', text: err.message }); return; }
    catatLog('Modal Desa', `Setoran modal desa Rp ${formatRupiah(nominal)} tahun ${tahun}`);
    let modalEl = document.getElementById('modalTambahModal');
    if (modalEl) bootstrap.Modal.getInstance(modalEl)?.hide();
    event.target.reset();
    Toast.fire({ icon: 'success', title: 'Setoran modal berhasil dicatat!' });
}
// ================= FILTER & EKSPOR JURNAL =================
function ambilDataJurnalTerfilter() {
    let unitFilter = document.getElementById('filter-unit-jurnal')?.value || 'Semua';
    let tglMulai = document.getElementById('filter-tgl-mulai')?.value || '';
    let tglSelesai = document.getElementById('filter-tgl-selesai')?.value || '';
    // PENAMBAHAN: filter sortir Pendapatan / Pengeluaran pada Jurnal Umum (juga berlaku saat ekspor CSV)
    let arusFilter = document.getElementById('filter-arus-jurnal')?.value || 'Semua';
    // PENAMBAHAN: filter cepat per Bulan (format value "YYYY-MM"), juga berlaku saat ekspor CSV
    let bulanFilter = document.getElementById('filter-bulan-jurnal')?.value || 'Semua';
    let data = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(i => i.unitUsaha === currentUser.unit) : [...riwayatJurnal];
    if (unitFilter && unitFilter !== 'Semua') data = data.filter(i => cocokFilterUnit(i, unitFilter));
    if (tglMulai) data = data.filter(i => i.tanggal >= tglMulai);
    if (tglSelesai) data = data.filter(i => i.tanggal <= tglSelesai);
    if (bulanFilter && bulanFilter !== 'Semua') data = data.filter(i => (i.tanggal || '').slice(0, 7) === bulanFilter);
    if (arusFilter === 'Pendapatan') data = data.filter(i => getAkunInfo(i.namaKategori).arus === 'Pemasukan');
    else if (arusFilter === 'Pengeluaran') data = data.filter(i => getAkunInfo(i.namaKategori).arus === 'Pengeluaran');
    return data;
}
function filterJurnalTanggal() { renderJurnalUmum(ambilDataJurnalTerfilter()); }
// PENAMBAHAN: isi ulang opsi dropdown "Bulan" pada Jurnal Umum berdasarkan bulan-bulan yang benar-benar
// memiliki transaksi, agar sortir/filter per bulan selalu relevan dengan data yang ada.
function perbaruiOpsiBulanJurnal() {
    let sel = document.getElementById('filter-bulan-jurnal');
    if (!sel) return;
    let nilaiSaatIni = sel.value || 'Semua';
    const namaBulanArr = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    let setBulan = new Set();
    riwayatJurnal.forEach(i => { if (i.tanggal) setBulan.add(i.tanggal.slice(0, 7)); });
    let daftarBulan = Array.from(setBulan).sort().reverse();
    let html = '<option value="Semua">-- Semua Bulan --</option>';
    daftarBulan.forEach(key => {
        let [thn, bln] = key.split('-');
        let label = `${namaBulanArr[parseInt(bln, 10) - 1]} ${thn}`;
        html += `<option value="${key}">${escapeHtml(label)}</option>`;
    });
    sel.innerHTML = html;
    if (daftarBulan.includes(nilaiSaatIni) || nilaiSaatIni === 'Semua') sel.value = nilaiSaatIni;
}
// PENAMBAHAN: klik header kolom "Tanggal" pada tabel Jurnal Umum untuk membalik arah sortir (menaik/menurun)
function toggleSortJurnalTanggal() {
    jurnalSortDir = (jurnalSortDir === 'asc') ? 'desc' : 'asc';
    let ikon = document.getElementById('ikon-sort-jurnal');
    if (ikon) ikon.className = jurnalSortDir === 'asc' ? 'fas fa-sort-up' : 'fas fa-sort-down';
    renderJurnalUmum(ambilDataJurnalTerfilter());
}
function resetFilterTanggal() {
    let u = document.getElementById('filter-unit-jurnal'); if (u) u.value = 'Semua';
    let a = document.getElementById('filter-tgl-mulai'); if (a) a.value = '';
    let b = document.getElementById('filter-tgl-selesai'); if (b) b.value = '';
    let c = document.getElementById('filter-arus-jurnal'); if (c) c.value = 'Semua';
    let d = document.getElementById('filter-bulan-jurnal'); if (d) d.value = 'Semua';
    renderJurnalUmum();
}
// ================= LAPORAN ARUS KAS =================
function renderArusKas() {
    let table = document.getElementById('ak-op-masuk');
    if (!table) return;
    let unitFilter = document.getElementById('filter-unit-aruskas')?.value || 'Semua';
    let dataJurnal = (currentUser && currentUser.role !== 'Super Admin') ? riwayatJurnal.filter(i => i.unitUsaha === currentUser.unit) : riwayatJurnal;
    if (unitFilter !== 'Semua') dataJurnal = dataJurnal.filter(i => cocokFilterUnit(i, unitFilter));
    let masukOp = 0, keluarOp = 0;
    dataJurnal.forEach(i => {
        if (i.namaKategori === 'Pendapatan Operasional' || i.namaKategori === 'Pendapatan Non-Operasional' || i.namaKategori === 'Hutang Usaha' || i.namaKategori === 'Pelunasan Piutang Usaha') masukOp += i.nominal;
        else if (i.namaKategori === 'Beban Operasional' || i.namaKategori === 'Beban Non-Operasional' || i.namaKategori === 'Piutang Usaha' || i.namaKategori === 'Pelunasan Hutang Usaha') keluarOp += i.nominal;
    });
    let bersihOp = masukOp - keluarOp;
    let dataAset = (currentUser && currentUser.role !== 'Super Admin') ? asetTetapData.filter(a => a.unit === currentUser.unit) : asetTetapData;
    if (unitFilter === FILTER_UMUM) dataAset = dataAset.filter(a => !a.unit || a.unit === UNIT_UMUM);
    else if (unitFilter !== 'Semua') dataAset = dataAset.filter(a => a.unit === unitFilter);
    let investasi = dataAset.reduce((a, b) => a + (b.harga || 0), 0);
    let tahunIni = new Date().getFullYear();
    // PERBAIKAN: Penyertaan Modal Desa hanya ditampilkan pada arus kas konsolidasi / Bendahara Umum, tidak dibebankan ke satu unit usaha.
    let pendanaan = (adalahBendaharaUmum() && (unitFilter === 'Semua' || unitFilter === FILTER_UMUM)) ? (historiModalData || []).filter(m => parseInt(m.tahun) === tahunIni).reduce((a, b) => a + (b.nominal || 0), 0) : 0;
    let padesKeluar = dataJurnal.filter(i => i.namaKategori === KATEGORI_PADES).reduce((a, b) => a + (b.nominal || 0), 0);
    let kenaikanBersih = bersihOp - investasi + pendanaan - padesKeluar;
    let saldoAwal = (dataJurnal.filter(i => i.namaKategori === 'Kas Tahun Sebelumnya').reduce((a, b) => a + b.nominal, 0));
    let saldoAkhir = saldoAwal + kenaikanBersih;
    let set = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    set('ak-op-masuk', "Rp " + formatRupiah(masukOp));
    set('ak-op-keluar', "(Rp " + formatRupiah(keluarOp) + ")");
    set('ak-op-bersih', (bersihOp < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(bersihOp)));
    set('ak-investasi', "(Rp " + formatRupiah(investasi) + ")");
    set('ak-pendanaan', "Rp " + formatRupiah(pendanaan));
    set('ak-pades', "(Rp " + formatRupiah(padesKeluar) + ")");
    set('ak-kenaikan-bersih', (kenaikanBersih < 0 ? "-Rp " : "Rp ") + formatRupiah(Math.abs(kenaikanBersih)));
    set('ak-saldo-awal', "Rp " + formatRupiah(saldoAwal));
    set('ak-saldo-akhir', "Rp " + formatRupiah(saldoAkhir));
}
// ================= CATATAN ATAS LAPORAN KEUANGAN (CaLK) =================
function renderCalkRingkasan() {
    let box = document.getElementById('calk-ringkasan-otomatis');
    if (!box) return;
    let hasil = hitungNilaiLaporanUntukNeraca();
    let jumlahUnit = unitUsahaData.length;
    let jumlahTransaksi = riwayatJurnal.length;
    let jumlahAset = asetTetapData.length;
    box.innerHTML = `
        <div class="d-flex justify-content-between border-bottom py-1"><span>Jumlah Unit Usaha Aktif</span><strong>${jumlahUnit} unit</strong></div>
        <div class="d-flex justify-content-between border-bottom py-1"><span>Jumlah Transaksi Tercatat</span><strong>${jumlahTransaksi} transaksi</strong></div>
        <div class="d-flex justify-content-between border-bottom py-1"><span>Jumlah Aset Tetap Terdaftar</span><strong>${jumlahAset} unit</strong></div>
        <div class="d-flex justify-content-between border-bottom py-1"><span>Total Pendapatan Berjalan</span><strong>Rp ${formatRupiah(hasil.tPendapatan)}</strong></div>
        <div class="d-flex justify-content-between border-bottom py-1"><span>Total Beban Berjalan</span><strong>Rp ${formatRupiah(hasil.tBebanAkrual)}</strong></div>
        <div class="d-flex justify-content-between py-1"><span>Laba Bersih Berjalan</span><strong class="text-teal">Rp ${formatRupiah(hasil.laba)}</strong></div>
    `;
}
function simpanCalk() {
    let area = document.getElementById('calk-textarea');
    if (!area) return;
    db.collection("settings").doc("calk").set({ isi: area.value }).then(() => {
        area.dataset.dirty = "";
        catatLog('Catatan Laporan', 'Memperbarui Catatan Atas Laporan Keuangan (CaLK).');
        Toast.fire({ icon: 'success', title: 'Catatan berhasil disimpan!' });
    });
}
// ================= ANALISIS RASIO FINANSIAL =================
function renderRasioFinansial() {
    let elMargin = document.getElementById('rasio-margin');
    if (!elMargin) return;
    let hasil = hitungNilaiLaporanUntukNeraca();
    let marginLaba = hasil.tPendapatan > 0 ? (hasil.laba / hasil.tPendapatan) * 100 : 0;
    let efisiensiBeban = hasil.tPendapatan > 0 ? (hasil.tBebanAkrual / hasil.tPendapatan) * 100 : 0;
    let rataBebanBulanan = (hasil.tBopKas + hasil.tBnon) / (new Date().getMonth() + 1 || 1);
    let rasioKas = rataBebanBulanan > 0 ? (hasil.kasBank / rataBebanBulanan) : 0;
    let kontribusiAset = hasil.totalAset > 0 ? (hasil.nilaiSisaAsetTotal / hasil.totalAset) * 100 : 0;
    let set = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    set('rasio-margin', marginLaba.toFixed(1) + '%');
    set('rasio-efisiensi', efisiensiBeban.toFixed(1) + '%');
    set('rasio-kas', rasioKas.toFixed(1) + 'x');
    set('rasio-pertumbuhan-aset', kontribusiAset.toFixed(1) + '%');
    let kesimpulan = document.getElementById('rasio-kesimpulan');
    if (kesimpulan) {
        let teks;
        if (hasil.tPendapatan === 0) teks = 'Belum ada data pendapatan yang cukup untuk menghitung kesimpulan rasio.';
        else if (marginLaba >= 20) teks = `Kinerja keuangan BUMDes tergolong <strong>sehat</strong> dengan margin laba bersih sebesar ${marginLaba.toFixed(1)}%.`;
        else if (marginLaba >= 0) teks = `Kinerja keuangan BUMDes <strong>cukup stabil</strong>, namun margin laba bersih (${marginLaba.toFixed(1)}%) masih dapat ditingkatkan melalui efisiensi beban operasional.`;
        else teks = `<strong>Perhatian:</strong> BUMDes mengalami kerugian pada periode berjalan. Disarankan meninjau kembali struktur beban dan strategi unit usaha.`;
        kesimpulan.innerHTML = `<i class="fas fa-circle-info me-2 text-info"></i>${teks}`;
    }
}
// ================= LOG AKTIVITAS =================
function renderLogAktivitas() {
    let tbody = document.getElementById('tabel-log-aktivitas');
    if (!tbody) return;
    if (!logAktivitasData || logAktivitasData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="4" class="text-center text-muted py-4">Belum ada aktivitas tercatat.</td></tr>`;
        return;
    }
    tbody.innerHTML = logAktivitasData.map(log => `
        <tr>
            <td><small>${escapeHtml(log.waktu || '-')}</small></td>
            <td class="fw-bold">${escapeHtml(log.user || '-')}</td>
            <td><span class="badge bg-secondary bg-opacity-75">${escapeHtml(log.kategori || '-')}</span></td>
            <td class="small">${escapeHtml(log.detail || '-')}</td>
        </tr>
    `).join('');
}
// ================= TUTUP BUKU TAHUNAN =================
function renderHistoriTutupBuku() {
    let elTahun = document.getElementById('tutup-tahun-berjalan');
    if (elTahun) elTahun.innerText = new Date().getFullYear();
    let hasil = hitungNilaiLaporanUntukNeraca();
    let set = (id, val) => { let el = document.getElementById(id); if (el) el.innerText = val; };
    set('tutup-total-pendapatan', "Rp " + formatRupiah(hasil.tPendapatan));
    set('tutup-total-beban', "Rp " + formatRupiah(hasil.tBebanAkrual));
    set('tutup-saldo-akhir', "Rp " + formatRupiah(hasil.kasBank));
    let tbody = document.getElementById('tabel-histori-tutup-buku');
    if (!tbody) return;
    if (!historiTutupBukuData || historiTutupBukuData.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-center text-muted py-4">Belum ada riwayat tutup buku.</td></tr>`;
        return;
    }
    tbody.innerHTML = historiTutupBukuData.map(h => `
        <tr>
            <td class="fw-bold">${h.tahun}</td>
            <td class="text-end text-success">Rp ${formatRupiah(h.totalPendapatan || 0)}</td>
            <td class="text-end text-danger">Rp ${formatRupiah(h.totalBeban || 0)}</td>
            <td class="text-end fw-bold text-teal">Rp ${formatRupiah(h.saldoDibawa || 0)}</td>
            <td><small>${escapeHtml(h.waktuProses || '-')}</small></td>
        </tr>
    `).join('');
}
// ================= PROFIL BUMDES & STRUKTUR ORGANISASI =================
function isiFormProfilDariState() {
    let map = { 'pf-nama': 'nama', 'pf-sk': 'sk', 'pf-jabatan-awal': 'jabatanAwal', 'pf-jabatan-akhir': 'jabatanAkhir', 'pf-penasihat': 'penasihat', 'pf-pengawas': 'pengawas', 'pf-direktur': 'direktur', 'pf-sekretaris': 'sekretaris', 'pf-bendahara': 'bendahara', 'pf-kontak-wa': 'kontakWA', 'pf-kode-akses': 'kodeAkses', 'pf-kepala-desa': 'kepalaDesa', 'pf-ketua-bpd': 'ketuaBPD' };
    Object.keys(map).forEach(id => { let el = document.getElementById(id); if (el && document.activeElement !== el) el.value = profilBUMDes[map[id]] || ''; });
}
// Mengambil inisial (1-2 huruf) dari sebuah nama, untuk ditampilkan pada avatar bagan struktur
function getInisialNama(nama) {
    let bersih = (nama || '').trim();
    if (!bersih) return '?';
    let bagian = bersih.split(/\s+/).filter(Boolean);
    let inisial = bagian.slice(0, 2).map(k => k.charAt(0)).join('');
    return escapeHtml(inisial.toUpperCase() || '?');
}
// Membuat markup satu kartu/kotak pada bagan struktur kepengurusan.
// opts.tambahan = true akan menampilkan tombol Edit & Hapus (khusus anggota tambahan, bukan struktur inti).
function buatNodeOrgChart(nama, jabatan, opts) {
    opts = opts || {};
    let gaya = opts.gayaNode || '';
    let gayaAvatar = opts.gayaAvatar || '';
    let gayaTeks = opts.gayaTeks || '';
    let aksi = '';
    if (opts.tambahan) {
        aksi = `<div class="org-actions no-print">
                    <button type="button" title="Edit Anggota" onclick="bukaModalEditAnggota(${opts.index})"><i class="fas fa-pen text-primary"></i></button>
                    <button type="button" title="Hapus Anggota" onclick="hapusAnggotaPengurus(${opts.index})"><i class="fas fa-xmark text-danger"></i></button>
                </div>`;
    }
    return `<div class="org-node${opts.tambahan ? ' org-node-tambahan' : ''}" style="${gaya}">
                ${aksi}
                <div class="org-avatar" style="${gayaAvatar}">${getInisialNama(nama)}</div>
                <div class="org-name" style="${gayaTeks}">${escapeHtml(nama || '-')}</div>
                <div class="org-title">${escapeHtml(jabatan)}</div>
            </div>`;
}
function renderOrgChart() {
    let container = document.getElementById('org-chart-container');
    if (!container) return;
    let anggotaLain = Array.isArray(profilBUMDes.anggotaLain) ? profilBUMDes.anggotaLain : [];
    let liAnggotaLain = anggotaLain.map((a, idx) => `<li>${buatNodeOrgChart(a.nama, a.jabatan, { tambahan: true, index: idx })}</li>`).join('');
    container.innerHTML = `
        <ul>
            <li>
                ${buatNodeOrgChart(profilBUMDes.penasihat, 'Penasihat', {
                    gayaNode: 'background: linear-gradient(135deg, var(--accent-teal), var(--accent-teal-hover)); color:#fff;',
                    gayaAvatar: 'background: rgba(255,255,255,.25); color:#fff;',
                    gayaTeks: 'color:#fff;'
                })}
                <ul>
                    <li>${buatNodeOrgChart(profilBUMDes.pengawas, 'Pengawas')}</li>
                    <li>
                        ${buatNodeOrgChart(profilBUMDes.direktur, 'Direktur', {
                            gayaNode: 'background: var(--primary-dark); color:#fff;',
                            gayaAvatar: 'background: var(--accent-gold); color:#fff;',
                            gayaTeks: 'color:#fff;'
                        })}
                        <ul>
                            <li>${buatNodeOrgChart(profilBUMDes.sekretaris, 'Sekretaris')}</li>
                            <li>${buatNodeOrgChart(profilBUMDes.bendahara, 'Bendahara')}</li>
                            ${liAnggotaLain}
                        </ul>
                    </li>
                </ul>
            </li>
        </ul>
    `;
}
// ================= MANAJEMEN ANGGOTA PENGURUS TAMBAHAN (BAGAN STRUKTUR) =================
function bukaModalTambahAnggota() {
    document.getElementById('judul-modal-anggota').innerText = 'Tambah Anggota Pengurus';
    document.getElementById('anggota-index').value = '';
    document.getElementById('anggota-nama').value = '';
    document.getElementById('anggota-jabatan').value = '';
    new bootstrap.Modal(document.getElementById('modalAnggotaPengurus')).show();
}
function bukaModalEditAnggota(index) {
    let anggotaLain = Array.isArray(profilBUMDes.anggotaLain) ? profilBUMDes.anggotaLain : [];
    let data = anggotaLain[index];
    if (!data) return;
    document.getElementById('judul-modal-anggota').innerText = 'Edit Anggota Pengurus';
    document.getElementById('anggota-index').value = index;
    document.getElementById('anggota-nama').value = data.nama || '';
    document.getElementById('anggota-jabatan').value = data.jabatan || '';
    new bootstrap.Modal(document.getElementById('modalAnggotaPengurus')).show();
}
async function simpanAnggotaPengurus(event) {
    event.preventDefault();
    let indexRaw = document.getElementById('anggota-index').value;
    let nama = document.getElementById('anggota-nama').value.trim();
    let jabatan = document.getElementById('anggota-jabatan').value.trim();
    if (!nama || !jabatan) return;
    let anggotaLain = Array.isArray(profilBUMDes.anggotaLain) ? [...profilBUMDes.anggotaLain] : [];
    if (indexRaw === '') {
        anggotaLain.push({ nama, jabatan });
    } else {
        let idx = parseInt(indexRaw, 10);
        anggotaLain[idx] = { nama, jabatan };
    }
    profilBUMDes.anggotaLain = anggotaLain; // update tampilan secara instan (optimistic UI)
    renderOrgChart();
    let modalEl = document.getElementById('modalAnggotaPengurus');
    let modalInstance = bootstrap.Modal.getInstance(modalEl); if (modalInstance) modalInstance.hide();
    await db.collection("settings").doc("profil").set({ anggotaLain: anggotaLain }, { merge: true });
    catatLog('Profil BUMDes', `Menyimpan data anggota pengurus tambahan: ${nama} (${jabatan}).`);
    Toast.fire({ icon: 'success', title: 'Anggota pengurus berhasil disimpan!' });
}
async function hapusAnggotaPengurus(index) {
    let anggotaLain = Array.isArray(profilBUMDes.anggotaLain) ? profilBUMDes.anggotaLain : [];
    let data = anggotaLain[index];
    if (!data) return;
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Hapus Anggota?', text: `Hapus "${data.nama}" (${data.jabatan}) dari bagan struktur kepengurusan?`,
        showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    let anggotaBaru = anggotaLain.filter((_, i) => i !== index);
    profilBUMDes.anggotaLain = anggotaBaru;
    renderOrgChart();
    await db.collection("settings").doc("profil").set({ anggotaLain: anggotaBaru }, { merge: true });
    catatLog('Profil BUMDes', `Menghapus anggota pengurus tambahan: ${data.nama}.`);
    Toast.fire({ icon: 'success', title: 'Anggota pengurus dihapus.' });
}
async function simpanProfilBUMDes(event) {
    event.preventDefault();
    let dataBaru = {
        nama: document.getElementById('pf-nama').value.trim(),
        sk: document.getElementById('pf-sk').value.trim(),
        jabatanAwal: document.getElementById('pf-jabatan-awal').value.trim(),
        jabatanAkhir: document.getElementById('pf-jabatan-akhir').value.trim(),
        penasihat: document.getElementById('pf-penasihat').value.trim(),
        pengawas: document.getElementById('pf-pengawas').value.trim(),
        direktur: document.getElementById('pf-direktur').value.trim(),
        sekretaris: document.getElementById('pf-sekretaris').value.trim(),
        bendahara: document.getElementById('pf-bendahara').value.trim(),
        kontakWA: document.getElementById('pf-kontak-wa').value.trim(),
        kodeAkses: document.getElementById('pf-kode-akses').value.trim() || '1234',
        // PENAMBAHAN: pejabat Lembar Pengesahan LPJ
        kepalaDesa: document.getElementById('pf-kepala-desa')?.value.trim() || '',
        ketuaBPD: document.getElementById('pf-ketua-bpd')?.value.trim() || ''
    };
    await db.collection("settings").doc("profil").set(dataBaru, { merge: true });
    catatLog('Profil BUMDes', 'Memperbarui data profil & struktur kepengurusan BUMDes.');
    Toast.fire({ icon: 'success', title: 'Profil berhasil diperbarui!' });
}
// ================= DOKUMEN LEGAL BUMDES (AD / ART / SK / PERDES / NPWP / LAINNYA) =================
// Ikon & warna badge per kategori dokumen, dipakai saat merender daftar arsip berkas.
const KATEGORI_DOKUMEN_INFO = {
    'AD':      { warna: '#0d9488', label: 'Anggaran Dasar' },
    'ART':     { warna: '#0f766e', label: 'Anggaran Rumah Tangga' },
    'SK':      { warna: '#d97706', label: 'Surat Keputusan' },
    'Perdes':  { warna: '#7c3aed', label: 'Peraturan Desa' },
    'NPWP':    { warna: '#2563eb', label: 'NPWP / Legalitas' },
    'Lainnya': { warna: '#64748b', label: 'Dokumen Lainnya' }
};
function ikonTipeFile(namaFile) {
    let ext = (namaFile || '').split('.').pop().toLowerCase();
    if (ext === 'pdf') return 'fa-file-pdf';
    if (['doc', 'docx'].includes(ext)) return 'fa-file-word';
    if (['jpg', 'jpeg', 'png'].includes(ext)) return 'fa-file-image';
    return 'fa-file-lines';
}
function formatUkuranFile(bytes) {
    if (!bytes) return '-';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}
async function uploadDokumenBUMDes(event) {
    event.preventDefault();
    let kategori = document.getElementById('dok-kategori').value;
    let judul = document.getElementById('dok-judul').value.trim();
    let fileInput = document.getElementById('dok-file');
    let file = fileInput.files[0];
    if (!file) { Swal.fire({ icon: 'warning', title: 'Pilih Berkas', text: 'Silakan pilih file yang akan diunggah.' }); return; }
    if (file.size > 5 * 1024 * 1024) { Swal.fire({ icon: 'error', title: 'Ukuran Terlalu Besar', text: 'Ukuran berkas maksimal 5MB.' }); return; }
    let tombolSubmit = document.getElementById('btn-upload-dokumen');
    let teksAsli = tombolSubmit.innerHTML;
    tombolSubmit.disabled = true;
    tombolSubmit.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Mengunggah...';
    try {
        let namaAman = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        let storagePath = `dokumen-legal/${Date.now()}_${namaAman}`;
        let ref = storageBumdes.ref().child(storagePath);
        await ref.put(file);
        let url = await ref.getDownloadURL();
        await db.collection("dokumenLegal").add({
            kategori: kategori,
            judul: judul || file.name,
            namaFile: file.name,
            ukuran: file.size,
            url: url,
            storagePath: storagePath,
            uploadedBy: currentUser ? currentUser.name : '-',
            waktu: new Date().toLocaleString('id-ID'),
            waktuUnix: Date.now()
        });
        catatLog('Dokumen Legal', `Mengunggah berkas "${judul || file.name}" (${kategori}).`);
        Toast.fire({ icon: 'success', title: 'Berkas berhasil diunggah!' });
        event.target.reset();
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Mengunggah', text: err.message });
    } finally {
        tombolSubmit.disabled = false;
        tombolSubmit.innerHTML = teksAsli;
    }
}
function renderDokumenLegal() {
    let container = document.getElementById('container-dokumen-legal');
    if (!container) return;
    let filterKategori = document.getElementById('filter-kategori-dokumen');
    let kategoriTerpilih = filterKategori ? filterKategori.value : 'Semua';
    let dataTampil = kategoriTerpilih === 'Semua' ? dokumenLegalData : dokumenLegalData.filter(d => d.kategori === kategoriTerpilih);
    let isAdmin = currentUser && currentUser.role === 'Super Admin';
    if (dataTampil.length === 0) {
        container.innerHTML = `<div class="col-12 text-center text-muted py-5"><i class="fas fa-folder-open fa-2x mb-2 d-block"></i>Belum ada berkas yang diunggah${kategoriTerpilih !== 'Semua' ? ' pada kategori ini' : ''}.</div>`;
        return;
    }
    container.innerHTML = dataTampil.map(d => {
        let info = KATEGORI_DOKUMEN_INFO[d.kategori] || KATEGORI_DOKUMEN_INFO['Lainnya'];
        let tombolHapus = isAdmin ? `<button type="button" class="btn btn-sm btn-outline-danger" title="Hapus" onclick="hapusDokumenLegal('${d.docId}')"><i class="fas fa-trash"></i></button>` : '';
        return `
            <div class="col-12 col-md-6">
                <div class="dokumen-card h-100">
                    <div class="dokumen-icon" style="background:${info.warna};"><i class="fas ${ikonTipeFile(d.namaFile)}"></i></div>
                    <div class="flex-grow-1" style="min-width:0;">
                        <span class="dokumen-badge-kategori text-white mb-1 d-inline-block" style="background:${info.warna};">${escapeHtml(info.label)}</span>
                        <div class="fw-bold text-dark text-truncate" title="${escapeHtml(d.judul)}">${escapeHtml(d.judul)}</div>
                        <small class="text-muted d-block text-truncate">${escapeHtml(d.namaFile)} &bull; ${formatUkuranFile(d.ukuran)}</small>
                        <small class="text-muted d-block" style="font-size:0.68rem;">Diunggah: ${escapeHtml(d.waktu || '-')}</small>
                    </div>
                    <div class="d-flex flex-column gap-1 no-print">
                        <a href="${d.url}" target="_blank" rel="noopener" class="btn btn-sm btn-success" title="Unduh / Lihat Berkas"><i class="fas fa-download"></i></a>
                        ${tombolHapus}
                    </div>
                </div>
            </div>`;
    }).join('');
}
// ================= BACKUP & RESTORE (EXCEL / XLSX) =================
function backupDatabaseExcel() {
    try {
        let wb = XLSX.utils.book_new();
        let sheetJurnal = riwayatJurnal.map(j => ({
            tanggal: j.tanggal || '', unitUsaha: j.unitUsaha || '', keterangan: j.keterangan || '',
            namaKategori: j.namaKategori || '', nominal: j.nominal || 0,
            dicatatOleh: pencatatTransaksi(j), komponenPades: j.komponenPades || '', pihak: j.pihak || '', noBukti: j.noBukti || '', catatan: j.catatan || ''
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetJurnal), "Jurnal Umum");
        let sheetUnit = unitUsahaData.map(u => ({
            nama: u.nama || '', pengelola: u.pengelola || '', jabatan: u.jabatan || 'Pengelola Unit', icon: u.icon || 'fa-store'
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetUnit), "Unit Usaha");
        let sheetAset = asetTetapData.map(a => ({
            nama: a.nama || '', jumlah: a.jumlah || 1, unit: a.unit || '', tahun: a.tahun || '', harga: a.harga || 0,
            masaManfaat: a.masaManfaat || 0, susutPerTahun: a.susutPerTahun || 0
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetAset), "Aset Tetap");
        let sheetModal = historiModalData.map(m => ({
            tahun: m.tahun || '', sumber: m.sumber || '', keterangan: m.keterangan || '', nominal: m.nominal || 0
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetModal), "Modal Desa");
        let sheetProfil = [{
            nama: profilBUMDes.nama || '', sk: profilBUMDes.sk || '',
            jabatanAwal: profilBUMDes.jabatanAwal || '', jabatanAkhir: profilBUMDes.jabatanAkhir || '',
            penasihat: profilBUMDes.penasihat || '', pengawas: profilBUMDes.pengawas || '',
            direktur: profilBUMDes.direktur || '', sekretaris: profilBUMDes.sekretaris || '',
            bendahara: profilBUMDes.bendahara || '', kontakWA: profilBUMDes.kontakWA || '',
            alamat: profilBUMDes.alamat || '', kodeAkses: profilBUMDes.kodeAkses || ''
        }];
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetProfil), "Profil BUMDes");
        let tglFile = new Date().toISOString().slice(0, 10);
        let namaFile = `Backup_SIAK_BUMDes_${(profilBUMDes.nama || 'Data').replace(/[^a-zA-Z0-9]/g, '_')}_${tglFile}.xlsx`;
        XLSX.writeFile(wb, namaFile);
        catatLog('Backup Database', `Mengunduh backup seluruh data BUMDes (${namaFile}).`);
        Toast.fire({ icon: 'success', title: 'Backup berhasil diunduh!' });
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Membuat Backup', text: err.message });
    }
}
// ================= RESTORE DATABASE (EXCEL / XLSX) =================
async function restoreDatabaseExcel() {
    let inputFile = document.getElementById('input-file-restore');
    let file = inputFile && inputFile.files && inputFile.files[0];
    if (!file) {
        Swal.fire({ icon: 'warning', title: 'Belum Ada File', text: 'Silakan pilih file backup Excel (.xlsx) terlebih dahulu.' });
        return;
    }
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Pulihkan Data dari Backup?',
        text: 'Seluruh data pada file akan ditambahkan ke database cloud. Pastikan file backup ini valid dan berasal dari SIAK BUMDes.',
        showCancelButton: true, confirmButtonText: 'Ya, Pulihkan', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    Swal.fire({ title: 'Memulihkan Data...', text: 'Mohon tunggu, sedang memproses file backup...', allowOutsideClick: false, didOpen: () => { Swal.showLoading(); } });
    try {
        let data = await file.arrayBuffer();
        let workbook = XLSX.read(data, { type: 'array' });
        let totalDipulihkan = 0;
        if (workbook.SheetNames.includes('Jurnal Umum')) {
            let rows = XLSX.utils.sheet_to_json(workbook.Sheets['Jurnal Umum']);
            for (let r of rows) {
                if (!r.tanggal || !r.namaKategori) continue;
                let dataPulih = {
                    tanggal: String(r.tanggal), unitUsaha: r.unitUsaha || 'Semua',
                    keterangan: r.keterangan || '-', namaKategori: r.namaKategori,
                    nominal: parseFloat(r.nominal) || 0
                };
                // PERBAIKAN: kolom tambahan (pencatat, komponen PADes, pihak, no. bukti, catatan) ikut dipulihkan bila ada pada backup
                ['dicatatOleh', 'komponenPades', 'pihak', 'noBukti', 'catatan'].forEach(k => { if (r[k] !== undefined && String(r[k]).trim() !== '') dataPulih[k] = String(r[k]); });
                await db.collection("jurnal").add(dataPulih);
                totalDipulihkan++;
            }
        }
        if (workbook.SheetNames.includes('Unit Usaha')) {
            let rows = XLSX.utils.sheet_to_json(workbook.Sheets['Unit Usaha']);
            for (let r of rows) {
                if (!r.nama) continue;
                await db.collection("units").add({
                    nama: r.nama, pengelola: r.pengelola || '-',
                    jabatan: r.jabatan || 'Pengelola Unit', icon: r.icon || 'fa-store'
                });
                totalDipulihkan++;
            }
        }
        if (workbook.SheetNames.includes('Aset Tetap')) {
            let rows = XLSX.utils.sheet_to_json(workbook.Sheets['Aset Tetap']);
            for (let r of rows) {
                if (!r.nama) continue;
                await db.collection("asets").add({
                    nama: r.nama, unit: r.unit || 'Semua', tahun: r.tahun || '',
                    harga: parseFloat(r.harga) || 0, masaManfaat: parseFloat(r.masaManfaat) || 0,
                    susutPerTahun: parseFloat(r.susutPerTahun) || 0, jumlah: parseInt(r.jumlah) || 1
                });
                totalDipulihkan++;
            }
        }
        if (workbook.SheetNames.includes('Modal Desa')) {
            let rows = XLSX.utils.sheet_to_json(workbook.Sheets['Modal Desa']);
            for (let r of rows) {
                if (!r.tahun) continue;
                await db.collection("modals").add({
                    tahun: r.tahun, sumber: r.sumber || 'Pemerintah Desa',
                    keterangan: r.keterangan || '-', nominal: parseFloat(r.nominal) || 0
                });
                totalDipulihkan++;
            }
        }
        if (workbook.SheetNames.includes('Profil BUMDes')) {
            let rows = XLSX.utils.sheet_to_json(workbook.Sheets['Profil BUMDes']);
            if (rows.length > 0) {
                let p = rows[0];
                let dataProfil = {};
                ['nama','sk','jabatanAwal','jabatanAkhir','penasihat','pengawas','direktur','sekretaris','bendahara','kontakWA','alamat','kodeAkses'].forEach(k => {
                    if (p[k] !== undefined && p[k] !== '') dataProfil[k] = String(p[k]);
                });
                if (Object.keys(dataProfil).length > 0) {
                    await db.collection("settings").doc("profil").set(dataProfil, { merge: true });
                }
            }
        }
        catatLog('Restore Database', `Memulihkan ${totalDipulihkan} data dari file backup Excel (${file.name}).`);
        Swal.fire({ icon: 'success', title: 'Restore Berhasil!', text: `${totalDipulihkan} data berhasil dipulihkan ke database.` });
        inputFile.value = '';
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Memulihkan Data', text: err.message });
    }
}
// =========================================================================
// 9. VERSI 2 - PERBAIKAN & FITUR BARU
//    (Ringkasan Laporan per Unit + PADes, Kuitansi, LPJ Lengkap, Arsip Laporan)
// =========================================================================
const NAMA_BULAN_PANJANG = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
let tahunAplikasiDimuat = new Date().getFullYear();
let arsipData = [];              // daftar arsip laporan keuangan (koleksi "arsipLaporan")
let arsipCacheJurnal = {};       // cache jurnal arsip per tahun
let arsipListenerSiap = false;
let jurnalLaluSiap = false;
let arsipOtomatisJalan = false;
let logoPdfCache = null;         // { data: dataURL, rasio: lebar/tinggi } untuk kop surat PDF

function fmtAngka(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-' : '') + formatRupiah(Math.abs(n)); }
function fmtRp(n) { n = Math.round(Number(n) || 0); return (n < 0 ? '-Rp ' : 'Rp ') + formatRupiah(Math.abs(n)); }
function namaUnitTampil(u) { return (!u || u === 'Semua') ? 'Umum / Bendahara Umum (Bukan Unit Usaha)' : u; }
function ambilNamaDesa() { let m = (profilBUMDes.alamat || '').match(/Desa\s+([A-Za-z]+)/i); return m ? m[1] : 'Desa'; }
function tanggalPanjang(d) {
    try {
        let tgl = (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) ? new Date(d + 'T00:00:00') : new Date(d);
        return tgl.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return '-'; }
}
function terbilang(angka) {
    angka = Math.floor(Math.abs(Number(angka) || 0));
    const s = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    function t(n) {
        if (n < 12) return s[n];
        if (n < 20) return t(n - 10) + ' belas';
        if (n < 100) return t(Math.floor(n / 10)) + ' puluh' + (n % 10 ? ' ' + t(n % 10) : '');
        if (n < 200) return 'seratus' + (n - 100 ? ' ' + t(n - 100) : '');
        if (n < 1000) return t(Math.floor(n / 100)) + ' ratus' + (n % 100 ? ' ' + t(n % 100) : '');
        if (n < 2000) return 'seribu' + (n - 1000 ? ' ' + t(n - 1000) : '');
        if (n < 1e6) return t(Math.floor(n / 1000)) + ' ribu' + (n % 1000 ? ' ' + t(n % 1000) : '');
        if (n < 1e9) return t(Math.floor(n / 1e6)) + ' juta' + (n % 1e6 ? ' ' + t(n % 1e6) : '');
        if (n < 1e12) return t(Math.floor(n / 1e9)) + ' miliar' + (n % 1e9 ? ' ' + t(n % 1e9) : '');
        return t(Math.floor(n / 1e12)) + ' triliun' + (n % 1e12 ? ' ' + t(n % 1e12) : '');
    }
    if (angka === 0) return 'Nol rupiah';
    let r = t(angka) + ' rupiah';
    return r.charAt(0).toUpperCase() + r.slice(1);
}

// -------------------------------------------------------------------------
// MESIN HITUNG: laporan keuangan lengkap per unit usaha + pembagian PADes.
// Rumus dibuat identik dengan hitungLabaRugi() / hitungNilaiLaporanUntukNeraca() agar angkanya selalu sama.
// opsi.batasTahun : hanya aset/modal sampai tahun tsb yang dihitung (dipakai untuk arsip tahun lampau).
// -------------------------------------------------------------------------
function hitungKeuanganLengkap(dataJurnal, asetList, modalList, tahunRef, opsi) {
    opsi = opsi || {};
    let batas = opsi.batasTahun || null;
    let padesList = Array.isArray(opsi.padesList) ? opsi.padesList : padesConfigList;
    let bucket = {}, urutan = [];
    let ambil = (nama) => {
        let k = nama || 'Semua';
        if (!bucket[k]) {
            bucket[k] = { unit: k, pop: 0, pnon: 0, bop: 0, bnon: 0, piutangTambah: 0, piutangLunas: 0, hutangTambah: 0, hutangLunas: 0, kasLalu: 0, susut: 0, pembelianAset: 0, nilaiSisa: 0, padesReal: 0, buMasuk: 0, buKeluar: 0, buJumlah: 0, unMasuk: 0, unKeluar: 0, unJumlah: 0 };
            urutan.push(k);
        }
        return bucket[k];
    };
    (opsi.unitList || []).forEach(ambil);
    (dataJurnal || []).forEach(i => {
        let b = ambil(i.unitUsaha); let n = Number(i.nominal) || 0;
        switch (i.namaKategori) {
            case 'Pendapatan Operasional': b.pop += n; break;
            case 'Pendapatan Non-Operasional': b.pnon += n; break;
            case 'Beban Operasional': b.bop += n; break;
            case 'Beban Non-Operasional': b.bnon += n; break;
            case 'Piutang Usaha': b.piutangTambah += n; break;
            case 'Pelunasan Piutang Usaha': b.piutangLunas += n; break;
            case 'Hutang Usaha': b.hutangTambah += n; break;
            case 'Pelunasan Hutang Usaha': b.hutangLunas += n; break;
            case 'Kas Tahun Sebelumnya': b.kasLalu += n; break;
            case 'Pembagian Laba PADes': b.padesReal += n; break;
        }
        // PENAMBAHAN: rekap berdasarkan pencatat (Unit Usaha / Bendahara Umum) per unit
        let masukI = getAkunInfo(i.namaKategori).arus === 'Pemasukan';
        if (adalahCatatanBU(i)) { b.buJumlah++; if (masukI) b.buMasuk += n; else b.buKeluar += n; }
        else { b.unJumlah++; if (masukI) b.unMasuk += n; else b.unKeluar += n; }
    });
    (asetList || []).forEach(a => {
        if (batas && parseInt(a.tahun) > batas) return;
        let b = ambil(a.unit);
        let harga = Number(a.harga) || 0;
        let masa = a.masaManfaat || 4;
        let susut = a.susutPerTahun || Math.round(harga / masa);
        let usia = Math.max(0, tahunRef - a.tahun);
        b.susut += susut; b.pembelianAset += harga;
        b.nilaiSisa += Math.max(0, harga - Math.min(harga, usia * susut));
    });
    let modalTahun = 0, modalKum = 0;
    (modalList || []).forEach(m => {
        let t = parseInt(m.tahun); let n = Number(m.nominal) || 0;
        if (batas && t > batas) return;
        modalKum += n; if (t === tahunRef) modalTahun += n;
    });
    let hitungBaris = (b) => {
        let pendapatan = b.pop + b.pnon;
        let bebanOp = b.bop + b.susut;
        let bebanTotal = bebanOp + b.bnon;
        let piutang = b.piutangTambah - b.piutangLunas;
        let hutang = b.hutangTambah - b.hutangLunas;
        let kas = (b.pop + b.pnon + hutang + b.kasLalu) - (b.bop + b.bnon + piutang + b.pembelianAset + b.padesReal);
        return {
            unit: b.unit, pendapatanOp: b.pop, pendapatanNon: b.pnon, totalPendapatan: pendapatan,
            bebanOp: bebanOp, bebanNon: b.bnon, totalBeban: bebanTotal, penyusutan: b.susut,
            laba: pendapatan - bebanTotal, piutang: piutang, hutang: hutang, kasLalu: b.kasLalu, kas: kas,
            pembelianAset: b.pembelianAset, nilaiSisa: b.nilaiSisa, padesReal: b.padesReal,
            akMasuk: b.pop + b.pnon + b.hutangTambah + b.piutangLunas,
            akKeluar: b.bop + b.bnon + b.piutangTambah + b.hutangLunas,
            buMasuk: b.buMasuk, buKeluar: b.buKeluar, buJumlah: b.buJumlah, unMasuk: b.unMasuk, unKeluar: b.unKeluar, unJumlah: b.unJumlah
        };
    };
    let baris = urutan.map(k => hitungBaris(bucket[k]));
    let K = { pendapatanOp: 0, pendapatanNon: 0, totalPendapatan: 0, bebanOp: 0, bebanNon: 0, totalBeban: 0, penyusutan: 0, laba: 0, piutang: 0, hutang: 0, kasLalu: 0, kasUnit: 0, pembelianAset: 0, nilaiSisa: 0, akMasuk: 0, akKeluar: 0, padesReal: 0 };
    baris.forEach(r => {
        K.pendapatanOp += r.pendapatanOp; K.pendapatanNon += r.pendapatanNon; K.totalPendapatan += r.totalPendapatan;
        K.bebanOp += r.bebanOp; K.bebanNon += r.bebanNon; K.totalBeban += r.totalBeban; K.penyusutan += r.penyusutan;
        K.laba += r.laba; K.piutang += r.piutang; K.hutang += r.hutang; K.kasLalu += r.kasLalu; K.kasUnit += r.kas;
        K.pembelianAset += r.pembelianAset; K.nilaiSisa += r.nilaiSisa; K.akMasuk += r.akMasuk; K.akKeluar += r.akKeluar; K.padesReal += r.padesReal;
    });
    K.modalTahun = modalTahun; K.modalKumulatif = modalKum;
    K.kasBank = K.kasUnit + modalTahun;
    K.totalAset = K.kasBank + K.piutang + K.nilaiSisa;
    K.totalPasiva = K.hutang + modalKum + K.kasLalu + K.laba - K.padesReal;
    let bersihOp = K.akMasuk - K.akKeluar;
    let kenaikan = bersihOp - K.pembelianAset + modalTahun - K.padesReal;
    K.ak = { masuk: K.akMasuk, keluar: K.akKeluar, bersih: bersihOp, investasi: K.pembelianAset, pendanaan: modalTahun, padesReal: K.padesReal, kenaikan: kenaikan, saldoAwal: K.kasLalu, saldoAkhir: K.kasLalu + kenaikan };
    let hitungPades = (basis) => padesList.map(p => ({ ket: p.ket, persen: Number(p.persen) || 0, nilai: Math.round(Math.max(0, basis) * (Number(p.persen) || 0) / 100) }));
    baris.forEach(r => { r.pades = hitungPades(r.laba); });
    return {
        tahun: tahunRef, konsol: K, perUnit: baris, pades: hitungPades(K.laba), padesBase: Math.max(0, K.laba),
        padesConfig: padesList.map(p => ({ ket: p.ket, persen: Number(p.persen) || 0 }))
    };
}

// Perubahan Ekuitas untuk tahun tertentu (rumus sama dengan renderPerubahanEkuitas)
function hitungEkuitasTahun(tahun, labaTahun, padesTahun) {
    let modalSebelum = 0, modalTahun = 0, labaDitahan = 0;
    (historiModalData || []).forEach(m => {
        let t = parseInt(m.tahun);
        if (t < tahun) modalSebelum += (m.nominal || 0); else if (t === tahun) modalTahun += (m.nominal || 0);
    });
    (historiTutupBukuData || []).forEach(h => { if (parseInt(h.tahun) < tahun) labaDitahan += ((h.totalPendapatan || 0) - (h.totalBeban || 0) - (h.totalPades || 0)); });
    let awal = modalSebelum + labaDitahan;
    return { awal: awal, modalSebelum: modalSebelum, labaDitahan: labaDitahan, modalTahun: modalTahun, laba: labaTahun, pades: Number(padesTahun) || 0, akhir: awal + modalTahun + labaTahun - (Number(padesTahun) || 0) };
}

// -------------------------------------------------------------------------
// PENYUSUN SEKSI LAPORAN (dipakai bersama oleh layar, PDF, dan Excel)
// seksi = { judul, head:[[...]], body:[[...]], tebal:[idx], kategori:[idx], kananCols:[idx], catatan }
// -------------------------------------------------------------------------
function bangunSeksiRingkasan(h) {
    let K = h.konsol, rows = h.perUnit || [];
    let seksi = [];
    let body = rows.map(r => [namaUnitTampil(r.unit), fmtAngka(r.pendapatanOp), fmtAngka(r.pendapatanNon), fmtAngka(r.totalPendapatan), fmtAngka(r.bebanOp), fmtAngka(r.bebanNon), fmtAngka(r.totalBeban), fmtAngka(r.laba), fmtAngka(r.piutang), fmtAngka(r.hutang), fmtAngka(r.kas)]);
    if (K.modalTahun) body.push(['Penyertaan Modal Desa (tidak terikat unit)', '-', '-', '-', '-', '-', '-', '-', '-', '-', fmtAngka(K.modalTahun)]);
    body.push(['TOTAL KONSOLIDASI', fmtAngka(K.pendapatanOp), fmtAngka(K.pendapatanNon), fmtAngka(K.totalPendapatan), fmtAngka(K.bebanOp), fmtAngka(K.bebanNon), fmtAngka(K.totalBeban), fmtAngka(K.laba), fmtAngka(K.piutang), fmtAngka(K.hutang), fmtAngka(K.kasBank)]);
    seksi.push({
        id: 'unit', judul: 'Ringkasan Laporan Keuangan per Unit Usaha (Rp)',
        head: [['Unit Usaha', 'Pendapatan Operasional', 'Pendapatan Non-Op.', 'Total Pendapatan', 'Beban Operasional & Penyusutan', 'Beban Non-Op.', 'Total Beban', 'Laba (Rugi) Bersih', 'Piutang Usaha', 'Hutang Usaha', 'Kas & Bank']],
        body: body, tebal: [body.length - 1], kananCols: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
        catatan: 'Beban Operasional sudah termasuk penyusutan aset tetap unit. Kas & Bank per unit = saldo awal + penerimaan - pengeluaran - pembelian aset unit; Penyertaan Modal Desa dicatat pada total konsolidasi.'
    });
    // PENAMBAHAN: rincian transaksi per pencatat (hanya bila ada transaksi yang dicatat Bendahara Umum)
    if (rows.some(r => (r.buJumlah || 0) > 0)) {
        let tot = { uj: 0, um: 0, uk: 0, bj: 0, bm: 0, bk: 0 };
        let b2 = rows.map(r => { tot.uj += r.unJumlah || 0; tot.um += r.unMasuk || 0; tot.uk += r.unKeluar || 0; tot.bj += r.buJumlah || 0; tot.bm += r.buMasuk || 0; tot.bk += r.buKeluar || 0; return [namaUnitTampil(r.unit), String(r.unJumlah || 0), fmtAngka(r.unMasuk), fmtAngka(r.unKeluar), String(r.buJumlah || 0), fmtAngka(r.buMasuk), fmtAngka(r.buKeluar)]; });
        b2.push(['TOTAL', String(tot.uj), fmtAngka(tot.um), fmtAngka(tot.uk), String(tot.bj), fmtAngka(tot.bm), fmtAngka(tot.bk)]);
        seksi.push({ id: 'bu-unit', judul: 'Rincian Transaksi per Pencatat: Unit Usaha vs Bendahara Umum (Rp)', head: [['Unit Usaha', 'Jml Transaksi Dicatat Unit', 'Kas Masuk Dicatat Unit', 'Kas Keluar Dicatat Unit', 'Jml Transaksi Dicatat Bendahara Umum', 'Kas Masuk Dicatat Bendahara Umum', 'Kas Keluar Dicatat Bendahara Umum']], body: b2, tebal: [b2.length - 1], kananCols: [1, 2, 3, 4, 5, 6], catatan: 'Transaksi yang dicatat Bendahara Umum dapat dialokasikan ke unit usaha tertentu (otomatis masuk laporan unit tersebut) atau bersifat umum (baris Umum / Bendahara Umum).' });
    }
    return seksi;
}

// Pembagian laba konsolidasi (simulasi PADes): HANYA dipakai pada LPJ bagian C, tidak lagi pada Ringkasan per Unit.
function bangunSeksiPadesKonsol(h) {
    let pc = h.padesConfig || [];
    let real = (h.konsol && h.konsol.padesReal) || 0;
    return {
        id: 'pades-konsol', judul: 'Pembagian Laba Bersih Konsolidasi (Simulasi PADes)',
        head: [['Komponen Pembagian', 'Persentase', 'Nilai (Rp)']],
        body: (h.pades || []).map(p => [p.ket, p.persen + '%', fmtAngka(p.nilai)]).concat([['TOTAL DIBAGIKAN', (pc.reduce((a, p) => a + p.persen, 0)) + '%', fmtAngka((h.pades || []).reduce((a, p) => a + p.nilai, 0))]]),
        tebal: [(h.pades || []).length], kananCols: [1, 2],
        catatan: 'Dasar pembagian: Laba Bersih Konsolidasi sebesar ' + fmtRp(h.padesBase) + ' (hanya laba positif yang dibagikan), sesuai persentase pada menu Modal Desa & PADes.' + (real > 0 ? ' Realisasi pembagian laba yang telah dicatat Bendahara Umum pada transaksi: ' + fmtRp(real) + '.' : '')
    };
}

function bangunSeksiLaporan(h, lalu) {
    let K = h.konsol, tahun = h.tahun;
    let adaLalu = !!lalu;
    let f = (v) => (v === undefined || v === null) ? '-' : fmtAngka(v);
    let seksi = [];
    let lr = [
        ['1. PENDAPATAN', '', ''],
        ['Pendapatan Operasional', f(K.pendapatanOp), adaLalu ? f(lalu.pendapatanOp) : ''],
        ['Pendapatan Non-Operasional', f(K.pendapatanNon), adaLalu ? f(lalu.pendapatanNon) : ''],
        ['TOTAL PENDAPATAN', f(K.totalPendapatan), adaLalu ? f(lalu.totalPendapatan) : ''],
        ['2. BEBAN', '', ''],
        ['Beban Operasional & Penyusutan', '(' + fmtAngka(K.bebanOp) + ')', adaLalu ? '(' + fmtAngka(lalu.bebanOp) + ')' : ''],
        ['Beban Non-Operasional', '(' + fmtAngka(K.bebanNon) + ')', adaLalu ? '(' + fmtAngka(lalu.bebanNon) + ')' : ''],
        ['TOTAL BEBAN', '(' + fmtAngka(K.totalBeban) + ')', adaLalu ? '(' + fmtAngka(lalu.totalBeban) + ')' : ''],
        ['LABA (RUGI) BERSIH', f(K.laba), adaLalu ? f(lalu.laba) : '']
    ];
    let headLR = adaLalu ? [['Uraian', 'Tahun ' + tahun, 'Tahun ' + (tahun - 1)]] : [['Uraian', 'Tahun ' + tahun]];
    if (!adaLalu) lr = lr.map(r => [r[0], r[1]]);
    seksi.push({ id: 'labarugi', judul: 'Laporan Laba Rugi', head: headLR, body: lr, kategori: [0, 4], tebal: [3, 7, 8], kananCols: adaLalu ? [1, 2] : [1] });
    seksi.push({
        id: 'neraca', judul: 'Neraca Posisi Keuangan',
        head: [['ASET', 'Nominal (Rp)', 'KEWAJIBAN & EKUITAS', 'Nominal (Rp)']],
        body: [
            ['Kas & Bank', fmtAngka(K.kasBank), 'Hutang Usaha', fmtAngka(K.hutang)],
            ['Piutang Usaha', fmtAngka(K.piutang), 'Modal Disetor', fmtAngka(K.modalKumulatif)],
            ['Peralatan & Inventaris (Nilai Sisa)', fmtAngka(K.nilaiSisa), 'Saldo Awal / Laba Ditahan', fmtAngka(K.kasLalu)],
            ['', '', 'Laba (Rugi) Berjalan', fmtAngka(K.laba)],
            ['', '', '(-) Pembagian Laba kepada Desa (PADes)', '(' + fmtAngka(K.padesReal || 0) + ')'],
            ['TOTAL ASET', fmtAngka(K.totalAset), 'TOTAL PASIVA', fmtAngka(K.totalPasiva)]
        ],
        tebal: [5], kananCols: [1, 3]
    });
    let A = K.ak;
    seksi.push({
        id: 'aruskas', judul: 'Laporan Arus Kas (Metode Langsung)', head: [['Uraian', 'Nominal (Rp)']],
        body: [
            ['A. ARUS KAS DARI AKTIVITAS OPERASIONAL', ''],
            ['Penerimaan Kas dari Pendapatan Usaha', fmtAngka(A.masuk)],
            ['Pembayaran Kas untuk Beban Operasional', '(' + fmtAngka(A.keluar) + ')'],
            ['Arus Kas Bersih dari Aktivitas Operasional', fmtAngka(A.bersih)],
            ['B. ARUS KAS DARI AKTIVITAS INVESTASI', ''],
            ['Pembelian Aset Tetap / Inventaris', '(' + fmtAngka(A.investasi) + ')'],
            ['C. ARUS KAS DARI AKTIVITAS PENDANAAN', ''],
            ['Penyertaan Modal Desa & Pendanaan Lain', fmtAngka(A.pendanaan)],
            ['Pembagian Laba kepada Desa (PADes)', '(' + fmtAngka(A.padesReal || 0) + ')'],
            ['Kenaikan (Penurunan) Kas Bersih (A+B+C)', fmtAngka(A.kenaikan)],
            ['Saldo Kas Awal Periode', fmtAngka(A.saldoAwal)],
            ['SALDO KAS AKHIR PERIODE', fmtAngka(A.saldoAkhir)]
        ],
        kategori: [0, 4, 6], tebal: [3, 9, 11], kananCols: [1]
    });
    return seksi;
}

function bangunSeksiEkuitas(e, tahun) {
    return {
        id: 'ekuitas', judul: 'Laporan Perubahan Ekuitas', head: [['Uraian', 'Nominal (Rp)']],
        body: [
            ['Ekuitas Awal per 1 Januari ' + tahun, fmtAngka(e.awal)],
            ['   Modal Disetor s.d. Akhir Tahun Lalu', fmtAngka(e.modalSebelum)],
            ['   Laba Ditahan Akumulasi Tahun Lalu (Riwayat Tutup Buku)', fmtAngka(e.labaDitahan)],
            ['(+) Penyertaan Modal Desa Tahun Ini', fmtAngka(e.modalTahun)],
            ['(+/-) Laba (Rugi) Bersih Tahun Berjalan ' + tahun, fmtAngka(e.laba)],
            ['(-) Pembagian Laba kepada Desa (PADes) Tahun ' + tahun, '(' + fmtAngka(e.pades || 0) + ')'],
            ['EKUITAS AKHIR PERIODE (' + tahun + ')', fmtAngka(e.akhir)]
        ],
        tebal: [0, 6], kananCols: [1]
    };
}

function seksiKeHtml(s) {
    let thead = (s.head || []).map(r => '<tr>' + r.map(c => `<th class="text-center">${escapeHtml(String(c))}</th>`).join('') + '</tr>').join('');
    let tbody = (s.body || []).map((r, i) => {
        let kelas = (s.tebal && s.tebal.includes(i)) ? 'fw-bold baris-total' : ((s.kategori && s.kategori.includes(i)) ? 'baris-kategori' : '');
        return `<tr class="${kelas}">` + r.map((c, ci) => `<td class="${(s.kananCols && s.kananCols.includes(ci)) ? 'text-end' : ''}">${escapeHtml(String(c))}</td>`).join('') + '</tr>';
    }).join('');
    let cat = s.catatan ? `<div class="small text-muted fst-italic mt-2"><i class="fas fa-circle-info me-1"></i>${escapeHtml(s.catatan)}</div>` : '';
    return `<div class="card-report p-4 mb-4"><h6 class="fw-extrabold text-dark border-bottom pb-3 mb-3">${escapeHtml(s.judul)}</h6><div class="table-responsive"><table class="table table-bordered table-laporan align-middle"><thead>${thead}</thead><tbody>${tbody}</tbody></table></div>${cat}</div>`;
}

// -------------------------------------------------------------------------
// MENU "RINGKASAN LAPORAN KEUANGAN PER UNIT" (layar)
// -------------------------------------------------------------------------
function hitungRingkasanLive() {
    return hitungKeuanganLengkap(riwayatJurnal, asetTetapData, historiModalData, new Date().getFullYear(), { unitList: unitUsahaData.map(u => u.nama) });
}
function renderRingkasanLaporan() {
    let kontainer = document.getElementById('konten-ringkasan-laporan');
    if (!kontainer) return;
    if (!currentUser || currentUser.role !== 'Super Admin') return;
    let h = hitungRingkasanLive(), K = h.konsol;
    let elTahun = document.getElementById('ringkasan-laporan-tahun'); if (elTahun) elTahun.innerText = h.tahun;
    let kartu = (label, nilai, warna) => `<div class="col-6 col-xl-3"><div class="card-stat bg-serat-card"><span class="text-muted fw-bold d-block mb-1" style="font-size:0.72rem;">${label}</span><h4 class="fw-extrabold ${warna} m-0">${fmtRp(nilai)}</h4></div></div>`;
    let htmlKartu = `<div class="row g-3 mb-4">${kartu('TOTAL PENDAPATAN', K.totalPendapatan, 'text-success')}${kartu('TOTAL BEBAN', K.totalBeban, 'text-danger')}${kartu('LABA (RUGI) BERSIH', K.laba, K.laba < 0 ? 'text-danger' : 'text-teal')}${kartu('KAS & BANK', K.kasBank, 'text-dark')}</div>`;
    kontainer.innerHTML = htmlKartu + bangunSeksiRingkasan(h).map(seksiKeHtml).join('');
}

// -------------------------------------------------------------------------
// KOP SURAT RESMI UNTUK PDF (logo + nama BUMDes + alamat + garis ganda)
// -------------------------------------------------------------------------
const KOP_TINGGI = 52;
async function siapkanLogoPDF() {
    if (logoPdfCache && logoPdfCache.data) return logoPdfCache;
    try {
        let resp = await fetch('logo.png');
        if (!resp.ok) throw new Error('logo tidak ditemukan');
        let blob = await resp.blob();
        let url = URL.createObjectURL(blob);
        let img = await new Promise((res, rej) => { let i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
        let h = 260, w = Math.round(img.naturalWidth * h / img.naturalHeight);
        let c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        logoPdfCache = { data: c.toDataURL('image/png'), rasio: img.naturalWidth / img.naturalHeight };
        URL.revokeObjectURL(url);
    } catch (e) {
        console.warn('Logo untuk kop PDF gagal dimuat, PDF dicetak tanpa logo:', e.message);
        logoPdfCache = null;
        return { data: null, rasio: 1 };
    }
    return logoPdfCache;
}
function ambilTeksKop() {
    let h5 = document.querySelector('.kop-text-container h5');
    let p = document.querySelector('.kop-text-container p');
    return {
        l1: 'BADAN USAHA MILIK DESA ' + (profilBUMDes.nama || '').toUpperCase(),
        l2: (h5 && h5.textContent.trim()) || (profilBUMDes.alamat || '').toUpperCase(),
        l3: (p && p.textContent.trim()) || ''
    };
}
// LPJ dicetak TANPA kop surat: hanya judul halaman sederhana. Aktif bila doc.__tanpaKop = true (khusus generator LPJ).
const TINGGI_JUDUL_TANPA_KOP = 26;
function tinggiKopAktif(doc) { return (doc && doc.__tanpaKop) ? TINGGI_JUDUL_TANPA_KOP : KOP_TINGGI; }
function tulisJudulHalamanTanpaKop(doc, judulLaporan) {
    let hal = doc.internal.getCurrentPageInfo().pageNumber;
    doc.__kopHal = doc.__kopHal || {};
    if (doc.__kopHal[hal]) return TINGGI_JUDUL_TANPA_KOP;
    doc.__kopHal[hal] = true;
    if (judulLaporan) {
        let L = doc.internal.pageSize.getWidth();
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(15, 23, 42);
        doc.text(doc.splitTextToSize(String(judulLaporan).toUpperCase(), L - 30)[0], L / 2, 17, { align: 'center' });
        doc.setDrawColor(13, 148, 136); doc.setLineWidth(0.5); doc.line(15, 21, L - 15, 21);
    }
    doc.setTextColor(0, 0, 0); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.2);
    return TINGGI_JUDUL_TANPA_KOP;
}
// Menggambar kop surat di halaman aktif (hanya sekali per halaman). Mengembalikan posisi Y awal konten.
function tulisKopSuratPDF(doc, judulLaporan, opsi) {
    opsi = opsi || {};
    if (doc.__tanpaKop) return tulisJudulHalamanTanpaKop(doc, judulLaporan);
    let tinggiKop = (opsi.tanpaJudul || !judulLaporan) ? 38 : KOP_TINGGI;
    let hal = doc.internal.getCurrentPageInfo().pageNumber;
    doc.__kopHal = doc.__kopHal || {};
    if (doc.__kopHal[hal]) return tinggiKop;
    doc.__kopHal[hal] = true;
    let L = doc.internal.pageSize.getWidth();
    let teks = ambilTeksKop();
    let logo = (logoPdfCache && logoPdfCache.data) ? logoPdfCache : null;
    let logoH = 22, logoW = logo ? logoH * logo.rasio : 0;
    if (logo) { try { doc.addImage(logo.data, 'PNG', 12, 8, logoW, logoH, 'logo-bumdes'); } catch (e) { console.warn('addImage gagal:', e.message); logoW = 0; } }
    let kiri = 12 + (logoW ? logoW + 3 : 0), kanan = L - 12;
    let cx = (kiri + kanan) / 2, maxW = kanan - kiri;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13.5);
    doc.text(doc.splitTextToSize(teks.l1, maxW)[0], cx, 14.5, { align: 'center' });
    doc.setFontSize(10.5);
    doc.text(doc.splitTextToSize(teks.l2, maxW)[0], cx, 20.5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text(doc.splitTextToSize(teks.l3, maxW)[0], cx, 26, { align: 'center' });
    doc.setLineWidth(0.9); doc.setDrawColor(15, 23, 42); doc.line(12, 33, L - 12, 33);
    doc.setLineWidth(0.3); doc.line(12, 34.3, L - 12, 34.3);
    if (!opsi.tanpaJudul && judulLaporan) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(12);
        doc.text(doc.splitTextToSize(judulLaporan.toUpperCase(), L - 24)[0], L / 2, 43, { align: 'center' });
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(110, 110, 110);
        doc.text('Dicetak: ' + tanggalPanjang(new Date()), L - 12, 48.5, { align: 'right' });
    }
    doc.setTextColor(0, 0, 0); doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.2);
    return tinggiKop;
}
function tambahNomorHalaman(doc, mulaiDari) {
    let n = doc.internal.getNumberOfPages();
    for (let i = (mulaiDari || 1); i <= n; i++) {
        doc.setPage(i);
        let L = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(120, 120, 120);
        doc.text('BUMDes ' + (profilBUMDes.nama || ''), 12, H - 7);
        doc.text('Halaman ' + i + ' dari ' + n, L - 12, H - 7, { align: 'right' });
    }
    doc.setTextColor(0, 0, 0);
}
// Menggambar satu "seksi" (judul + tabel) ke PDF, otomatis pindah halaman & mengulang kop surat.
function gambarSeksiPDF(doc, y, s, judulKop, opsi) {
    opsi = opsi || {};
    let H = doc.internal.pageSize.getHeight(), L = doc.internal.pageSize.getWidth();
    let margin = opsi.margin || 12;
    if (y > H - 50) { doc.addPage(); y = tulisKopSuratPDF(doc, judulKop); }
    if (s.judul) {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(13, 100, 92);
        doc.text(s.judul, margin, y); doc.setTextColor(0, 0, 0);
        y += 2.5;
    }
    doc.autoTable({
        startY: y, head: s.head, body: s.body, theme: 'grid',
        styles: { fontSize: opsi.fontSize || 8, cellPadding: 2, overflow: 'linebreak', textColor: [30, 30, 30], lineColor: [190, 200, 205], lineWidth: 0.15 },
        headStyles: { fillColor: [13, 148, 136], textColor: 255, fontStyle: 'bold', halign: 'center', valign: 'middle' },
        margin: { top: tinggiKopAktif(doc), left: margin, right: margin, bottom: 16 },
        didParseCell: (d) => {
            if (d.section !== 'body') return;
            if (s.kananCols && s.kananCols.includes(d.column.index)) d.cell.styles.halign = 'right';
            if (s.kategori && s.kategori.includes(d.row.index)) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [241, 245, 249]; }
            if (s.tebal && s.tebal.includes(d.row.index)) { d.cell.styles.fontStyle = 'bold'; d.cell.styles.fillColor = [214, 237, 234]; }
        },
        didDrawPage: () => { tulisKopSuratPDF(doc, judulKop); }
    });
    let yAkhir = doc.lastAutoTable.finalY + 4;
    if (s.catatan) {
        doc.setFont('helvetica', 'italic'); doc.setFontSize(7.5); doc.setTextColor(100, 100, 100);
        let t = doc.splitTextToSize(s.catatan, L - 2 * margin);
        doc.text(t, margin, yAkhir); yAkhir += t.length * 3.4 + 2;
        doc.setTextColor(0, 0, 0);
    }
    return yAkhir + 6;
}

// PDF khusus: Ringkasan Laporan Keuangan per Unit + Pembagian PADes (landscape)
async function cetakRingkasanLaporanPDF() {
    let jsPDFClass = pastikanMesinPdfSiap(); if (!jsPDFClass) return;
    Swal.fire({ title: 'Menyiapkan Berkas PDF...', text: 'Sistem sedang menyusun ringkasan laporan keuangan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        await siapkanLogoPDF();
        let h = hitungRingkasanLive();
        let judul = 'Ringkasan Laporan Keuangan per Unit Usaha Tahun ' + h.tahun;
        let doc = new jsPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        let y = tulisKopSuratPDF(doc, judul);
        bangunSeksiRingkasan(h).forEach(s => { y = gambarSeksiPDF(doc, y, s, judul, { fontSize: 8 }); });
        tambahNomorHalaman(doc);
        Swal.close();
        tampilkanPreviewPDF(doc, 'Ringkasan_Laporan_per_Unit_' + h.tahun + '.pdf', 'Ringkasan per Unit ' + h.tahun);
        catatLog('Cetak Laporan', 'Membuka pratinjau PDF Ringkasan Laporan Keuangan per Unit tahun ' + h.tahun + '.');
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Gagal Membuat Berkas PDF', text: e.message });
    }
}

function ekstrakTabelUntukPDF(container) {
    let hasil = [];
    container.querySelectorAll('table').forEach(table => {
        if (table.closest('.no-print')) return;
        // 1. Header: abaikan kolom bertanda no-print (mis. kolom "Aksi"), hormati colspan
        let skipCols = new Set();
        let head = [];
        let theadRow = table.querySelector('thead tr');
        let jumlahKolom = 0;
        if (theadRow) {
            let idx = 0, barisHead = [];
            Array.from(theadRow.children).forEach(th => {
                let span = th.colSpan || 1;
                if (th.classList.contains('no-print')) { for (let k = 0; k < span; k++) skipCols.add(idx + k); }
                else { barisHead.push(span > 1 ? { content: th.innerText.trim().replace(/\s+/g, ' '), colSpan: span, styles: { halign: 'center' } } : th.innerText.trim().replace(/\s+/g, ' ')); jumlahKolom += span; }
                idx += span;
            });
            head = [barisHead];
        }
        // 2. Isi tabel dengan gaya baris/kolom (tebal, rata kanan, warna kategori)
        let body = [];
        table.querySelectorAll('tbody tr').forEach(tr => {
            if (tr.classList.contains('no-print') || tr.style.display === 'none') return;
            let idx = 0, cells = [];
            let trTebal = tr.classList.contains('fw-bold') || tr.classList.contains('baris-total') || tr.classList.contains('baris-kategori') || tr.classList.contains('bg-light');
            let trFill = tr.classList.contains('baris-total') ? [214, 237, 234] : ((tr.classList.contains('baris-kategori') || tr.classList.contains('table-light')) ? [241, 245, 249] : null);
            Array.from(tr.children).forEach(td => {
                let span = td.colSpan || 1;
                let efektif = span;
                for (let k = 0; k < span; k++) if (skipCols.has(idx + k) || td.classList.contains('no-print')) efektif--;
                if (td.classList.contains('no-print')) efektif = 0;
                if (efektif > 0) {
                    let teks = td.innerText.replace(/\s*\n\s*/g, ' ').trim();
                    let gaya = {};
                    if (td.classList.contains('text-end')) gaya.halign = 'right'; else if (td.classList.contains('text-center')) gaya.halign = 'center';
                    if (trTebal || td.classList.contains('fw-bold')) gaya.fontStyle = 'bold';
                    if (trFill) gaya.fillColor = trFill;
                    let sel = { content: teks, styles: gaya };
                    if (efektif > 1) sel.colSpan = efektif;
                    cells.push(sel);
                }
                idx += span;
            });
            if (cells.some(c => c.content !== '')) body.push(cells);
        });
        if (body.length > 0) {
            if (!jumlahKolom) jumlahKolom = body.reduce((m, r) => Math.max(m, r.reduce((a, c) => a + (c.colSpan || 1), 0)), 0);
            hasil.push({ head, body, kolom: jumlahKolom });
        }
    });
    return hasil;
}
// Mengambil kartu statistik (.card-stat) menjadi tabel Indikator | Nilai, untuk tab yang tidak memiliki tabel (Ringkasan Utama, Rasio)
function ekstrakKartuUntukPDF(container) {
    let baris = [];
    container.querySelectorAll('.card-stat').forEach(c => {
        let label = c.querySelector('span.text-muted, span.fw-bold');
        let nilai = c.querySelector('h4, h5');
        if (!label || !nilai || !nilai.innerText.trim()) return;
        let ket = c.querySelector('small');
        baris.push([label.innerText.trim(), { content: nilai.innerText.trim(), styles: { halign: 'right', fontStyle: 'bold' } }, ket ? ket.innerText.trim() : '']);
    });
    if (baris.length === 0) return null;
    let adaKet = baris.some(b => b[2] !== '');
    return { head: [adaKet ? ['Indikator', 'Nilai', 'Keterangan'] : ['Indikator', 'Nilai']], body: baris.map(b => adaKet ? b : [b[0], b[1]]), kolom: adaKet ? 3 : 2 };
}
async function cetakLaporanAktif() {
    let tabAktif = null;
    document.querySelectorAll('.konten-tab').forEach(tab => { if (tab.style.display !== 'none') tabAktif = tab; });
    if (!tabAktif) { Toast.fire({ icon: 'info', title: 'Tidak ada laporan yang sedang aktif untuk dicetak.' }); return; }
    // Tab LPJ & Ringkasan per Unit memiliki generator PDF khusus.
    if (tabAktif.id === 'tab-lpj') { cetakLPJPDF(); return; }
    if (tabAktif.id === 'tab-ringkasan-laporan') { cetakRingkasanLaporanPDF(); return; }
    if (tabAktif.id === 'tab-bendahara-umum') { cetakLaporanBendaharaUmumPDF(); return; }
    let jsPDFClass = pastikanMesinPdfSiap();
    if (!jsPDFClass) return;
    let judul = (document.getElementById('judul-halaman')?.innerText || 'Laporan').trim();
    let tabelDitemukan = ekstrakTabelUntukPDF(tabAktif);
    if (tabelDitemukan.length === 0 || tabAktif.id === 'tab-ringkasan') {
        let kartu = ekstrakKartuUntukPDF(tabAktif);
        if (kartu) tabelDitemukan.unshift(kartu);
    }
    let teksBebas = [];
    tabAktif.querySelectorAll('textarea').forEach(ta => { if (ta.value && ta.value.trim()) teksBebas.push(ta.value.trim()); });
    tabAktif.querySelectorAll('.alert-light').forEach(al => { let t = al.innerText.trim(); if (t) teksBebas.push(t); });
    if (tabelDitemukan.length === 0 && teksBebas.length === 0) {
        Swal.fire({ icon: 'info', title: 'Belum Ada Data', text: `Laporan "${judul}" belum memiliki data untuk dicetak.` });
        return;
    }
    Swal.fire({ title: 'Menyiapkan Berkas PDF...', text: 'Sistem sedang menyusun berkas PDF, mohon tunggu...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        await siapkanLogoPDF();
        let butuhLandscape = tabelDitemukan.some(t => (t.kolom || 0) > 5);
        let doc = new jsPDFClass({ orientation: butuhLandscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
        let y = tulisKopSuratPDF(doc, judul);
        tabelDitemukan.forEach(t => {
            if (y > doc.internal.pageSize.getHeight() - 50) { doc.addPage(); y = tulisKopSuratPDF(doc, judul); }
            doc.autoTable({
                startY: y,
                head: t.head.length ? t.head : undefined,
                body: t.body,
                theme: 'grid',
                styles: { fontSize: 8.5, cellPadding: 2.2, overflow: 'linebreak', textColor: [30, 30, 30], lineColor: [190, 200, 205], lineWidth: 0.15 },
                headStyles: { fillColor: [13, 148, 136], textColor: 255, fontStyle: 'bold', halign: 'center' },
                // Margin atas = tinggi kop surat, sehingga tabel yang berlanjut ke halaman baru tidak tertimpa kop.
                margin: { top: KOP_TINGGI, left: 12, right: 12, bottom: 16 },
                didDrawPage: () => { tulisKopSuratPDF(doc, judul); }
            });
            y = doc.lastAutoTable.finalY + 8;
        });
        teksBebas.forEach(txt => {
            let lebar = doc.internal.pageSize.getWidth(), tinggi = doc.internal.pageSize.getHeight();
            doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
            let barisTeks = doc.splitTextToSize(txt, lebar - 24);
            let idx = 0;
            while (idx < barisTeks.length) {
                if (y > tinggi - 22) { doc.addPage(); y = tulisKopSuratPDF(doc, judul); }
                let muat = Math.max(1, Math.floor((tinggi - 22 - y) / 4.5));
                let potong = barisTeks.slice(idx, idx + muat);
                doc.text(potong, 12, y);
                y += potong.length * 4.5; idx += potong.length;
            }
            y += 6;
        });
        tambahNomorHalaman(doc);
        let namaFile = `${judul.replace(/[^a-zA-Z0-9]+/g, '-')}-${new Date().toISOString().slice(0, 10)}.pdf`;
        Swal.close();
        tampilkanPreviewPDF(doc, namaFile, judul);
        catatLog('Cetak Laporan', `Membuka pratinjau PDF untuk laporan: ${judul}.`);
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Gagal Membuat Berkas PDF', text: e.message });
    }
}

// =========================================================================
// GENERATOR LPJ LENGKAP: sampul, kata pengantar, DAFTAR ISI, profil, ringkasan laporan keuangan per unit,
// pembagian PADes, laba rugi (+pembanding), neraca, perubahan ekuitas, arus kas, aset, CaLK, pengawasan,
// penutup & lembar pengesahan. Sumber data: tahun berjalan ATAU salah satu arsip tahun lampau.
// =========================================================================
const TEKS_CALK_DEFAULT = 'Laporan keuangan BUMDes ini disusun berdasarkan basis kas (cash basis) dan mencerminkan seluruh transaksi yang tercatat pada sistem SIAK BUMDes selama periode berjalan. Penyusutan aset tetap dihitung dengan metode garis lurus sesuai masa manfaat masing-masing aset. Tidak terdapat kejadian material setelah tanggal laporan yang perlu diungkapkan.';

async function kumpulkanDataLPJ(sumber) {
    let tahunIni = new Date().getFullYear();
    let calk = (document.getElementById('calk-textarea')?.value || '').trim() || TEKS_CALK_DEFAULT;
    let d;
    if (!sumber || sumber === 'live') {
        let h = hitungRingkasanLive();
        let lalu = null;
        if ((riwayatJurnalTahunLalu || []).length > 0) {
            let r = hitungRingkasanPeriodeLain(riwayatJurnalTahunLalu, tahunIni - 1);
            lalu = { pendapatanOp: r.tPop, pendapatanNon: r.tPnon, totalPendapatan: r.tPendapatan, bebanOp: r.tBopAkrual, bebanNon: r.tBnon, totalBeban: r.tBebanAkrual, laba: r.laba };
        }
        d = {
            tahun: tahunIni, h: h, lalu: lalu, asetList: asetTetapData, profil: profilBUMDes,
            units: unitUsahaData.map(u => ({ nama: u.nama, pengelola: u.pengelola, jabatan: u.jabatan })),
            ekuitas: hitungEkuitasTahun(tahunIni, h.konsol.laba, h.konsol.padesReal), calk: calk
        };
    } else {
        let tahun = parseInt(sumber);
        let snap = arsipData.find(a => parseInt(a.tahun) === tahun);
        if (!snap) throw new Error('Arsip tahun ' + tahun + ' tidak ditemukan.');
        let sebelumnya = arsipData.find(a => parseInt(a.tahun) === tahun - 1);
        d = {
            tahun: tahun, h: snap, lalu: sebelumnya ? sebelumnya.konsol : null, asetList: snap.aset || [], profil: Object.assign({}, profilBUMDes, snap.profil || {}),
            units: snap.units || (snap.perUnit || []).map(r => ({ nama: r.unit, pengelola: '-', jabatan: '-' })),
            ekuitas: snap.ekuitas || hitungEkuitasTahun(tahun, snap.konsol.laba, snap.konsol.padesReal), calk: calk
        };
    }
    d.pengawasan = (pengawasanData || []).filter(p => (p.tanggal || '').slice(0, 4) === String(d.tahun)).slice().sort((a, b) => (a.tanggal || '').localeCompare(b.tanggal || ''));
    return d;
}

function bangunDokumenLPJ(doc, d) {
    doc.__tanpaKop = true; // LPJ tidak memakai kop surat
    let L = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    let pf = d.profil || {}, tahun = d.tahun;
    let namaB = (pf.nama || '-').toUpperCase();
    let teksKop = ambilTeksKop();
    let toc = [];
    let judulKop = 'Laporan Pertanggungjawaban ' + tahun;
    let hal = () => doc.internal.getNumberOfPages();
    let halamanBaru = (judulToc, judulHalaman, tanpaToc) => {
        doc.addPage();
        if (!tanpaToc) toc.push({ judul: judulToc, hal: hal() });
        return tulisKopSuratPDF(doc, judulHalaman || judulToc);
    };
    // ---------- 1. SAMPUL ----------
    doc.setLineWidth(1); doc.setDrawColor(15, 23, 42); doc.rect(10, 10, L - 20, H - 20);
    doc.setLineWidth(0.3); doc.rect(12.5, 12.5, L - 25, H - 25);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(16);
    doc.text('LAPORAN PERTANGGUNGJAWABAN (LPJ)', L / 2, 38, { align: 'center' });
    doc.setFontSize(12); doc.text('PENGELOLAAN KEUANGAN BUMDES', L / 2, 46, { align: 'center' });
    if (logoPdfCache && logoPdfCache.data) {
        let lh = 78, lw = lh * logoPdfCache.rasio;
        try { doc.addImage(logoPdfCache.data, 'PNG', (L - lw) / 2, 62, lw, lh, 'logo-bumdes'); } catch (e) { console.warn(e.message); }
    }
    doc.setFontSize(13); doc.text('BADAN USAHA MILIK DESA', L / 2, 160, { align: 'center' });
    doc.setFontSize(21); doc.text(doc.splitTextToSize(namaB, L - 40), L / 2, 171, { align: 'center' });
    doc.setFontSize(14); doc.text('TAHUN BUKU ' + tahun, L / 2, 185, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5);
    doc.text(doc.splitTextToSize(teksKop.l2, L - 50), L / 2, 238, { align: 'center' });
    doc.text(doc.splitTextToSize(teksKop.l3, L - 50), L / 2, 245, { align: 'center' });
    doc.setLineWidth(0.2); doc.setDrawColor(0, 0, 0);
    // ---------- 2. KATA PENGANTAR ----------
    let y = halamanBaru('Kata Pengantar', 'Kata Pengantar');
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5);
    let paragraf = [
        'Puji syukur kami panjatkan ke hadirat Tuhan Yang Maha Esa atas terselenggaranya seluruh kegiatan usaha BUMDes ' + (pf.nama || '-') + ' selama tahun buku ' + tahun + '. Laporan Pertanggungjawaban (LPJ) ini disusun sebagai wujud transparansi dan akuntabilitas pengelolaan keuangan kepada Pemerintah Desa, Badan Permusyawaratan Desa, dan seluruh masyarakat.',
        'LPJ ini memuat profil kepengurusan dan unit usaha, ringkasan laporan keuangan masing-masing unit usaha, pembagian laba bersih konsolidasi (simulasi PADes), laporan laba rugi, neraca, laporan perubahan ekuitas, laporan arus kas, daftar inventaris dan aset tetap, catatan atas laporan keuangan, serta catatan hasil pengawasan.',
        'Kami menyadari bahwa laporan ini masih memiliki kekurangan. Oleh karena itu kritik dan saran yang membangun sangat kami harapkan demi peningkatan kualitas pengelolaan BUMDes pada periode-periode berikutnya. Semoga laporan ini bermanfaat bagi seluruh pemangku kepentingan.'
    ];
    paragraf.forEach(p => {
        let baris = doc.splitTextToSize(p, L - 30);
        doc.text(baris, 15, y); y += baris.length * 5.2 + 5;
    });
    y += 6;
    doc.text(ambilNamaDesa() + ', ' + tanggalPanjang(new Date()), L - 15, y, { align: 'right' }); y += 6;
    doc.text('Direktur BUMDes ' + (pf.nama || ''), L - 15, y, { align: 'right' }); y += 26;
    doc.setFont('helvetica', 'bold'); doc.text(pf.direktur || '-', L - 15, y, { align: 'right' });
    // ---------- 3. DAFTAR ISI (diisi setelah seluruh halaman selesai) ----------
    halamanBaru('Daftar Isi', 'Daftar Isi');
    let halDaftarIsi = hal();
    // ---------- A. PROFIL ----------
    y = halamanBaru('A. Profil Kepengurusan dan Unit Usaha', 'Profil Kepengurusan dan Unit Usaha');
    let anggotaLain = Array.isArray(pf.anggotaLain) ? pf.anggotaLain : [];
    doc.autoTable({
        startY: y, theme: 'grid', styles: { fontSize: 9.5, cellPadding: 2.5 }, margin: { top: tinggiKopAktif(doc), left: 15, right: 15, bottom: 16 },
        body: [['Nama BUMDes', 'BUMDES ' + (pf.nama || '-')], ['Dasar Hukum', pf.sk || '-'], ['Masa Bakti Pengurus', (pf.jabatanAwal || '-') + ' s.d. ' + (pf.jabatanAkhir || '-')], ['Alamat', pf.alamat || '-']],
        columnStyles: { 0: { fontStyle: 'bold', cellWidth: 48, fillColor: [241, 245, 249] } },
        didDrawPage: () => { tulisKopSuratPDF(doc, 'Profil Kepengurusan dan Unit Usaha'); }
    });
    y = doc.lastAutoTable.finalY + 8;
    y = gambarSeksiPDF(doc, y, {
        judul: 'Susunan Kepengurusan', head: [['Jabatan', 'Nama']],
        body: [['Penasihat', pf.penasihat || '-'], ['Pengawas', pf.pengawas || '-'], ['Direktur', pf.direktur || '-'], ['Sekretaris', pf.sekretaris || '-'], ['Bendahara', pf.bendahara || '-']].concat(anggotaLain.map(a => [a.jabatan || '-', a.nama || '-']))
    }, 'Profil Kepengurusan dan Unit Usaha', { margin: 15, fontSize: 9.5 });
    gambarSeksiPDF(doc, y, {
        judul: 'Unit Usaha BUMDes', head: [['No', 'Unit Usaha', 'Pengelola', 'Jabatan']],
        body: (d.units || []).length ? d.units.map((u, i) => [String(i + 1), u.nama || '-', u.pengelola || '-', u.jabatan || '-']) : [['-', 'Belum ada unit usaha tercatat', '-', '-']]
    }, 'Profil Kepengurusan dan Unit Usaha', { margin: 15, fontSize: 9.5 });
    // ---------- B. RINGKASAN PER UNIT ----------
    let h = d.h, K = h.konsol;
    judulKop = 'Ringkasan Laporan Keuangan per Unit Usaha';
    y = halamanBaru('B. Ringkasan Laporan Keuangan per Unit Usaha', judulKop);
    let rows = h.perUnit || [];
    let bodyRekap = rows.map(r => [namaUnitTampil(r.unit), fmtAngka(r.totalPendapatan), fmtAngka(r.totalBeban), fmtAngka(r.laba), fmtAngka(r.piutang), fmtAngka(r.hutang), fmtAngka(r.kas)]);
    if (K.modalTahun) bodyRekap.push(['Penyertaan Modal Desa (tidak terikat unit)', '-', '-', '-', '-', '-', fmtAngka(K.modalTahun)]);
    bodyRekap.push(['TOTAL KONSOLIDASI', fmtAngka(K.totalPendapatan), fmtAngka(K.totalBeban), fmtAngka(K.laba), fmtAngka(K.piutang), fmtAngka(K.hutang), fmtAngka(K.kasBank)]);
    y = gambarSeksiPDF(doc, y, {
        judul: 'Rekapitulasi Seluruh Unit Usaha (Rp)', head: [['Unit Usaha', 'Total Pendapatan', 'Total Beban', 'Laba (Rugi) Bersih', 'Piutang', 'Hutang', 'Kas & Bank']],
        body: bodyRekap, tebal: [bodyRekap.length - 1], kananCols: [1, 2, 3, 4, 5, 6],
        catatan: 'Total beban sudah termasuk penyusutan aset tetap. Rincian lengkap masing-masing unit usaha disajikan pada halaman berikut.'
    }, judulKop, { margin: 15, fontSize: 8 });
    // Rincian masing-masing unit (laporan singkat unit tersebut)
    rows.forEach(r => {
        let bodyU = [
            ['Pendapatan Operasional', fmtAngka(r.pendapatanOp)], ['Pendapatan Non-Operasional', fmtAngka(r.pendapatanNon)], ['TOTAL PENDAPATAN', fmtAngka(r.totalPendapatan)],
            ['Beban Operasional & Penyusutan', '(' + fmtAngka(r.bebanOp) + ')'], ['Beban Non-Operasional', '(' + fmtAngka(r.bebanNon) + ')'], ['TOTAL BEBAN', '(' + fmtAngka(r.totalBeban) + ')'],
            ['LABA (RUGI) BERSIH', fmtAngka(r.laba)], ['Piutang Usaha', fmtAngka(r.piutang)], ['Hutang Usaha', fmtAngka(r.hutang)], ['Kas & Bank', fmtAngka(r.kas)]
        ];
        let perkiraanTinggi = (bodyU.length + 2) * 7.5 + 12;
        if (y + perkiraanTinggi > H - 20) { doc.addPage(); y = tulisKopSuratPDF(doc, judulKop); }
        y = gambarSeksiPDF(doc, y, { judul: 'Unit Usaha: ' + namaUnitTampil(r.unit), head: [['Uraian', 'Nominal (Rp)']], body: bodyU, tebal: [2, 5, 6], kananCols: [1] }, judulKop, { margin: 15, fontSize: 8.5 });
    });
    // ---------- C. PADes ----------
    judulKop = 'Pembagian Laba (Simulasi PADes)';
    y = halamanBaru('C. Pembagian Laba Bersih (Simulasi PADes)', judulKop);
    gambarSeksiPDF(doc, y, bangunSeksiPadesKonsol(h), judulKop, { margin: 15, fontSize: 9 });
    // ---------- D. LABA RUGI, E. NERACA ----------
    let secLap = bangunSeksiLaporan(h, d.lalu);
    judulKop = 'Laporan Laba Rugi';
    y = halamanBaru('D. Laporan Laba Rugi', judulKop);
    gambarSeksiPDF(doc, y, Object.assign({}, secLap[0], { judul: '' }), judulKop, { margin: 15, fontSize: 9.5 });
    judulKop = 'Neraca Posisi Keuangan';
    y = halamanBaru('E. Neraca Posisi Keuangan', judulKop);
    gambarSeksiPDF(doc, y, Object.assign({}, secLap[1], { judul: '' }), judulKop, { margin: 15, fontSize: 9 });
    // ---------- F. PERUBAHAN EKUITAS ----------
    judulKop = 'Laporan Perubahan Ekuitas';
    y = halamanBaru('F. Laporan Perubahan Ekuitas', judulKop);
    gambarSeksiPDF(doc, y, Object.assign({}, bangunSeksiEkuitas(d.ekuitas, tahun), { judul: '' }), judulKop, { margin: 15, fontSize: 9.5 });
    // ---------- G. ARUS KAS ----------
    judulKop = 'Laporan Arus Kas';
    y = halamanBaru('G. Laporan Arus Kas', judulKop);
    gambarSeksiPDF(doc, y, Object.assign({}, secLap[2], { judul: '' }), judulKop, { margin: 15, fontSize: 9.5 });
    // ---------- H. ASET ----------
    judulKop = 'Daftar Inventaris dan Aset Tetap';
    y = halamanBaru('H. Daftar Inventaris dan Aset Tetap', judulKop);
    let barisAset = (d.asetList || []).map(a => {
        let masa = a.masaManfaat || 4, susut = a.susutPerTahun || Math.round((a.harga || 0) / masa);
        let usia = Math.max(0, tahun - a.tahun);
        let sisa = Math.max(0, (a.harga || 0) - Math.min(a.harga || 0, usia * susut));
        return [a.nama || '-', String(a.jumlah || 1), a.unit || '-', String(a.tahun || '-'), fmtAngka(a.harga || 0), fmtAngka(susut), fmtAngka(sisa)];
    });
    let totHarga = (d.asetList || []).reduce((s, a) => s + (a.harga || 0), 0);
    if (barisAset.length) barisAset.push(['TOTAL', '', '', '', fmtAngka(totHarga), '', fmtAngka(K.nilaiSisa)]);
    gambarSeksiPDF(doc, y, {
        judul: '', head: [['Nama Aset', 'Jml', 'Unit', 'Tahun', 'Harga Beli', 'Susut/Tahun', 'Nilai Sisa']],
        body: barisAset.length ? barisAset : [['Tidak ada data aset tetap tercatat.', '', '', '', '', '', '']],
        tebal: barisAset.length ? [barisAset.length - 1] : [], kananCols: [4, 5, 6]
    }, judulKop, { margin: 15, fontSize: 8.5 });
    // ---------- I. CaLK ----------
    judulKop = 'Catatan atas Laporan Keuangan';
    y = halamanBaru('I. Catatan atas Laporan Keuangan (CaLK)', judulKop);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
    let barisCalk = doc.splitTextToSize(d.calk, L - 30), i0 = 0;
    while (i0 < barisCalk.length) {
        let muat = Math.max(1, Math.floor((H - 22 - y) / 5));
        let potong = barisCalk.slice(i0, i0 + muat);
        doc.text(potong, 15, y); y += potong.length * 5; i0 += potong.length;
        if (i0 < barisCalk.length) { doc.addPage(); y = tulisKopSuratPDF(doc, judulKop); doc.setFont('helvetica', 'normal'); doc.setFontSize(10); }
    }
    // ---------- J. PENGAWASAN ----------
    judulKop = 'Catatan Hasil Pengawasan';
    y = halamanBaru('J. Catatan Hasil Pengawasan Badan Pengawas', judulKop);
    gambarSeksiPDF(doc, y, {
        judul: '', head: [['Tanggal', 'Catatan / Temuan', 'Rekomendasi']],
        body: d.pengawasan.length ? d.pengawasan.map(p => [formatTanggalIndo(p.tanggal), p.catatan || '-', p.rekomendasi || '-']) : [['-', 'Tidak ada catatan pengawasan pada tahun ' + tahun + '.', '-']]
    }, judulKop, { margin: 15, fontSize: 9 });
    // ---------- K. PENUTUP & PENGESAHAN ----------
    judulKop = 'Penutup dan Lembar Pengesahan';
    y = halamanBaru('K. Penutup dan Lembar Pengesahan', judulKop);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5);
    let penutup = doc.splitTextToSize('Demikian Laporan Pertanggungjawaban ini kami susun dengan sebenar-benarnya sebagai bentuk transparansi dan akuntabilitas pengelolaan BUMDes kepada seluruh pemangku kepentingan.', L - 30);
    doc.text(penutup, 15, y); y += penutup.length * 5.2 + 8;
    doc.text(ambilNamaDesa() + ', ' + tanggalPanjang(new Date()), L - 15, y, { align: 'right' }); y += 12;
    let kolomTtd = (label, nama, x, yy) => {
        doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
        doc.text(label, x, yy, { align: 'center' });
        doc.line(x - 27, yy + 26, x + 27, yy + 26);
        doc.setFont('helvetica', 'bold');
        doc.text(doc.splitTextToSize(nama || '-', 54), x, yy + 31, { align: 'center' });
    };
    let cx = [L * 0.18, L * 0.5, L * 0.82];
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Disusun oleh Pengurus BUMDes:', 15, y); y += 8;
    kolomTtd('Direktur BUMDes', pf.direktur, cx[0], y); kolomTtd('Sekretaris', pf.sekretaris, cx[1], y); kolomTtd('Bendahara', pf.bendahara, cx[2], y);
    y += 52;
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('Mengetahui dan Mengesahkan:', 15, y); y += 8;
    kolomTtd('Kepala Desa', pf.kepalaDesa, cx[0], y); kolomTtd('Ketua BPD', pf.ketuaBPD, cx[1], y); kolomTtd('Ketua Pengawas', pf.pengawas, cx[2], y);
    // ---------- ISI DAFTAR ISI (kembali ke halaman daftar isi) ----------
    doc.setPage(halDaftarIsi);
    let yt = tinggiKopAktif(doc) + 6;
    doc.setFontSize(10.5);
    toc.forEach(t => {
        doc.setFont('helvetica', t.judul.match(/^[A-K]\./) ? 'normal' : 'bold');
        let kiri = 18, kananX = L - 18;
        let teksJudul = t.judul, nomor = String(t.hal);
        doc.text(teksJudul, kiri, yt);
        let lebarJudul = doc.getTextWidth(teksJudul), lebarNomor = doc.getTextWidth(nomor), lebarTitik = doc.getTextWidth('.');
        let jumlahTitik = Math.max(0, Math.floor((kananX - kiri - lebarJudul - lebarNomor - 4) / lebarTitik));
        doc.text('.'.repeat(jumlahTitik), kiri + lebarJudul + 2, yt);
        doc.text(nomor, kananX, yt, { align: 'right' });
        yt += 8.5;
    });
    tambahNomorHalaman(doc, 2);
    return doc;
}

async function cetakLPJPDF() {
    let jsPDFClass = pastikanMesinPdfSiap();
    if (!jsPDFClass) return;
    let sumber = document.getElementById('lpj-sumber-data')?.value || 'live';
    // Pratinjau LPJ di layar (hanya relevan untuk data tahun berjalan)
    if (sumber === 'live') { try { siapkanKontenLPJ(); } catch (e) { console.warn('Pratinjau LPJ:', e.message); } }
    Swal.fire({ title: 'Menyusun LPJ...', text: 'Sistem sedang menyusun dokumen PDF lengkap, mohon tunggu...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        await siapkanLogoPDF();
        let d = await kumpulkanDataLPJ(sumber);
        let doc = new jsPDFClass({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        bangunDokumenLPJ(doc, d);
        let namaFile = `LPJ_BUMDes_${(d.profil.nama || 'BUMDes').replace(/\s+/g, '_')}_${d.tahun}.pdf`;
        Swal.close();
        tampilkanPreviewPDF(doc, namaFile, `LPJ ${d.tahun}`);
        catatLog('Cetak LPJ', `Membuka pratinjau PDF Laporan Pertanggungjawaban tahun ${d.tahun}.`);
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Gagal Membuat PDF', text: e.message });
    }
}

// =========================================================================
// KUITANSI DIGITAL PER TRANSAKSI (Jurnal Umum) - lengkap dengan kop resmi BUMDes
// =========================================================================
async function cetakKuitansi(docId) {
    let item = riwayatJurnal.find(j => j.docId === docId);
    if (!item) { Swal.fire({ icon: 'error', title: 'Data Tidak Ditemukan', text: 'Transaksi mungkin sudah dihapus atau berubah. Silakan muat ulang.' }); return; }
    let jsPDFClass = pastikanMesinPdfSiap(); if (!jsPDFClass) return;
    let akun = getAkunInfo(item.namaKategori);
    let masuk = akun.arus === 'Pemasukan';
    let tanya = await Swal.fire({
        icon: 'question', title: 'Cetak Kuitansi',
        html: `<div class="small text-muted mb-2">${escapeHtml(item.keterangan || '-')} &bull; Rp ${formatRupiah(item.nominal || 0)}</div>`,
        input: 'text', inputLabel: masuk ? 'Diterima dari (nama penyetor / pembayar)' : 'Dibayarkan kepada (nama penerima)',
        inputPlaceholder: 'Boleh dikosongkan, nanti ditulis tangan', inputValue: item.pihak || '',
        showCancelButton: true, confirmButtonText: 'Buat Kuitansi', cancelButtonText: 'Batal', confirmButtonColor: '#0d9488'
    });
    if (!tanya.isConfirmed) return;
    let pihak = (tanya.value || '').trim();
    try {
        await siapkanLogoPDF();
        let doc = new jsPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a5' });
        let L = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
        doc.setLineWidth(0.6); doc.rect(6, 6, L - 12, H - 12); doc.setLineWidth(0.2);
        let y = tulisKopSuratPDF(doc, null, { tanpaJudul: true });
        let d = new Date(item.tanggal + 'T00:00:00');
        let noKw = 'KW/' + d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + String(item.docId).slice(0, 5).toUpperCase();
        doc.setFont('helvetica', 'bold'); doc.setFontSize(15);
        doc.text(masuk ? 'KUITANSI' : 'BUKTI PENGELUARAN KAS', L / 2, y + 7, { align: 'center' });
        let lebarJudul = doc.getTextWidth(masuk ? 'KUITANSI' : 'BUKTI PENGELUARAN KAS');
        doc.setLineWidth(0.4); doc.line(L / 2 - lebarJudul / 2, y + 8.6, L / 2 + lebarJudul / 2, y + 8.6); doc.setLineWidth(0.2);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
        doc.text('No. ' + noKw, L / 2, y + 13.5, { align: 'center' });
        let yy = y + 22, xl = 14, xk = 56, xv = 60, lebarIsi = L - xv - 14;
        let baris = (label, isi, tebal, miring) => {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
            doc.text(label, xl, yy); doc.text(':', xk, yy);
            doc.setFont('helvetica', tebal ? 'bold' : (miring ? 'italic' : 'normal'));
            let teks = doc.splitTextToSize(isi, lebarIsi);
            doc.text(teks, xv, yy);
            yy += Math.max(1, teks.length) * 5 + 3.5;
        };
        baris(masuk ? 'Telah terima dari' : 'Dibayarkan kepada', pihak || '..........................................................................', true);
        baris('Uang sejumlah', terbilang(item.nominal || 0), false, true);
        baris('Untuk pembayaran', (item.keterangan || '-') + (item.noBukti ? ' (No. Bukti: ' + item.noBukti + ')' : ''), false);
        baris('Unit Usaha', namaUnitTampil(item.unitUsaha) + (adalahCatatanBU(item) ? ' - dicatat Bendahara Umum' : ''), false);
        baris('Akun / Kategori', akun.no + ' - ' + akun.nama, false);
        // Kotak nominal
        let yBox = Math.max(yy + 2, H - 40);
        doc.setFillColor(238, 246, 245); doc.setDrawColor(13, 148, 136); doc.setLineWidth(0.5);
        doc.roundedRect(14, yBox, 66, 13, 1.5, 1.5, 'FD');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.setTextColor(15, 23, 42);
        doc.text('Rp ' + formatRupiah(item.nominal || 0) + ',-', 47, yBox + 8.8, { align: 'center' });
        doc.setDrawColor(0, 0, 0); doc.setLineWidth(0.2); doc.setTextColor(0, 0, 0);
        // Tanda tangan
        let xTtd = [L - 118, L - 72, L - 26];
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
        doc.text(ambilNamaDesa() + ', ' + tanggalPanjang(item.tanggal), L - 14, yBox - 6, { align: 'right' });
        let ttd = (label, nama, x) => {
            doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
            doc.text(label, x, yBox - 0.5, { align: 'center' });
            doc.setFont('helvetica', 'bold');
            doc.text(doc.splitTextToSize(nama || '(................................)', 40), x, yBox + 22, { align: 'center' });
            doc.line(x - 18, yBox + 18.5, x + 18, yBox + 18.5);
        };
        ttd(masuk ? 'Penyetor' : 'Penerima', pihak || '', xTtd[0]);
        ttd('Bendahara', profilBUMDes.bendahara || '', xTtd[1]);
        ttd('Direktur', profilBUMDes.direktur || '', xTtd[2]);
        doc.setFont('helvetica', 'italic'); doc.setFontSize(6.5); doc.setTextColor(120, 120, 120);
        doc.text('Kuitansi digital dicetak melalui SIAK BUMDes pada ' + tanggalPanjang(new Date()) + '.', L / 2, H - 8.5, { align: 'center' });
        doc.setTextColor(0, 0, 0);
        catatLog('Cetak Kuitansi', `Membuat kuitansi ${noKw} untuk transaksi '${item.keterangan}' Rp ${formatRupiah(item.nominal || 0)}.`);
        tampilkanPreviewPDF(doc, 'Kuitansi_' + noKw.replace(/\//g, '-') + '.pdf', 'Kuitansi ' + noKw);
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Gagal Membuat Kuitansi', text: e.message });
    }
}

// =========================================================================
// ARSIP LAPORAN KEUANGAN (backup otomatis saat pergantian tahun, dapat dilihat & diunduh)
// =========================================================================
function susunSnapshotTahun(tahun, dataJurnal, jenis) {
    let tahunIni = new Date().getFullYear();
    let batas = tahun < tahunIni ? tahun : null;
    let h = hitungKeuanganLengkap(dataJurnal, asetTetapData, historiModalData, tahun, { batasTahun: batas, unitList: unitUsahaData.map(u => u.nama), padesList: padesConfigList });
    let asetSub = asetTetapData.filter(a => !(batas && parseInt(a.tahun) > batas)).map(a => ({ nama: a.nama || '', jumlah: a.jumlah || 1, unit: a.unit || '', tahun: a.tahun || '', harga: a.harga || 0, masaManfaat: a.masaManfaat || 4, susutPerTahun: a.susutPerTahun || 0 }));
    let modalSub = historiModalData.filter(m => !(batas && parseInt(m.tahun) > batas)).map(m => ({ tahun: m.tahun || '', sumber: m.sumber || '', keterangan: m.keterangan || '', nominal: m.nominal || 0 }));
    let pf = profilBUMDes;
    let snap = {
        tahun: tahun, jenis: jenis, dibuatPada: new Date().toISOString(), dibuatPadaLabel: new Date().toLocaleString('id-ID'),
        dibuatOleh: currentUser ? currentUser.name : 'Sistem', namaBumdes: pf.nama || '', jumlahTransaksi: dataJurnal.length,
        konsol: h.konsol, perUnit: h.perUnit, pades: h.pades, padesBase: h.padesBase, padesConfig: h.padesConfig,
        ekuitas: hitungEkuitasTahun(tahun, h.konsol.laba, h.konsol.padesReal), aset: asetSub, modal: modalSub,
        units: unitUsahaData.map(u => ({ nama: u.nama || '', pengelola: u.pengelola || '', jabatan: u.jabatan || '' })),
        profil: {
            nama: pf.nama || '', alamat: pf.alamat || '', sk: pf.sk || '', jabatanAwal: pf.jabatanAwal || '', jabatanAkhir: pf.jabatanAkhir || '',
            penasihat: pf.penasihat || '', pengawas: pf.pengawas || '', direktur: pf.direktur || '', sekretaris: pf.sekretaris || '', bendahara: pf.bendahara || '',
            kepalaDesa: pf.kepalaDesa || '', ketuaBPD: pf.ketuaBPD || '', anggotaLain: Array.isArray(pf.anggotaLain) ? pf.anggotaLain : []
        }
    };
    return JSON.parse(JSON.stringify(snap)); // buang nilai undefined agar aman disimpan ke Firestore
}

async function buatArsipTahun(tahun, jenis, opsi) {
    opsi = opsi || {};
    let tahunIni = new Date().getFullYear();
    let dataJurnal = opsi.dataJurnal || (tahun === tahunIni ? riwayatJurnal : riwayatJurnalTahunLalu.filter(j => (j.tanggal || '').slice(0, 4) === String(tahun)));
    let snap = susunSnapshotTahun(tahun, dataJurnal, jenis);
    let jurnalRingkas = dataJurnal.map(j => ({ t: j.tanggal || '', u: j.unitUsaha || '', k: j.keterangan || '', c: j.namaKategori || '', n: Number(j.nominal) || 0, o: pencatatTransaksi(j), p: j.pihak || '' }))
        .sort((a, b) => a.t.localeCompare(b.t));
    let refDoc = db.collection('arsipLaporan').doc(String(tahun));
    // 1) jurnal disimpan per bagian (maks. 400 baris per dokumen agar aman dari batas ukuran dokumen Firestore)
    let lama = await refDoc.collection('jurnal').get();
    let batch = db.batch();
    lama.forEach(d => batch.delete(d.ref));
    let ukuranBagian = 400, jumlahBagian = 0;
    for (let i = 0; i < jurnalRingkas.length; i += ukuranBagian) {
        batch.set(refDoc.collection('jurnal').doc('p' + String(jumlahBagian).padStart(3, '0')), { urut: jumlahBagian, data: jurnalRingkas.slice(i, i + ukuranBagian) });
        jumlahBagian++;
    }
    await batch.commit();
    // 2) dokumen utama ditulis TERAKHIR: keberadaannya menandakan arsip sudah lengkap
    snap.jumlahBagianJurnal = jumlahBagian;
    await refDoc.set(snap);
    delete arsipCacheJurnal[tahun];
    catatLog('Arsip Laporan', `Arsip laporan keuangan tahun ${tahun} dibuat (${jenis}), ${dataJurnal.length} transaksi.`);
    return snap;
}

// Backup otomatis saat pergantian tahun: dijalankan satu kali per sesi oleh Super Admin.
async function jalankanArsipOtomatis() {
    if (arsipOtomatisJalan) return;
    if (!currentUser || currentUser.role !== 'Super Admin') return;
    if (!arsipListenerSiap || !jurnalLaluSiap) return;
    arsipOtomatisJalan = true;
    let tahunIni = new Date().getFullYear(), tahunLalu = tahunIni - 1;
    try {
        let dibuat = [];
        if (!arsipData.some(a => parseInt(a.tahun) === tahunLalu) && riwayatJurnalTahunLalu.length > 0) {
            await buatArsipTahun(tahunLalu, 'otomatis', { dataJurnal: riwayatJurnalTahunLalu });
            dibuat.push(tahunLalu);
        }
        // Pemeriksaan tahun-tahun lebih lama (jika aplikasi lama tidak dibuka): sekali per tahun kalender per perangkat.
        let kunci = 'siak_arsip_cek_' + tahunIni;
        if (!localStorage.getItem(kunci)) {
            for (let y = tahunLalu - 1; y >= tahunLalu - 5; y--) {
                if (arsipData.some(a => parseInt(a.tahun) === y)) continue;
                let snapY = await db.collection('jurnal').where('tanggal', '>=', `${y}-01-01`).where('tanggal', '<=', `${y}-12-31`).get();
                if (!snapY.empty) {
                    let arr = []; snapY.forEach(d => arr.push({ docId: d.id, ...d.data() }));
                    await buatArsipTahun(y, 'otomatis', { dataJurnal: arr });
                    dibuat.push(y);
                }
            }
            localStorage.setItem(kunci, '1');
        }
        if (dibuat.length) Toast.fire({ icon: 'success', title: 'Backup otomatis: arsip laporan tahun ' + dibuat.join(', ') + ' berhasil dibuat.' });
    } catch (e) {
        console.warn('Arsip otomatis gagal:', e.message);
    }
}

async function arsipSekarang() {
    let tahunIni = new Date().getFullYear();
    let ada = arsipData.find(a => parseInt(a.tahun) === tahunIni);
    let teks = ada && ada.jenis === 'tutup-buku' ? `Arsip tahun ${tahunIni} berasal dari Tutup Buku. Menimpanya dengan snapshot manual akan mengganti data arsip tersebut.` : `Snapshot laporan keuangan tahun ${tahunIni} (kondisi saat ini) akan disimpan ke arsip.${ada ? ' Arsip sebelumnya untuk tahun ini akan ditimpa.' : ''}`;
    let k = await Swal.fire({ icon: 'question', title: 'Buat Arsip Tahun Berjalan?', text: teks, showCancelButton: true, confirmButtonText: 'Ya, Arsipkan', cancelButtonText: 'Batal', confirmButtonColor: '#0d9488' });
    if (!k.isConfirmed) return;
    Swal.fire({ title: 'Menyimpan Arsip...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try { await buatArsipTahun(tahunIni, 'manual'); Swal.close(); Toast.fire({ icon: 'success', title: 'Arsip tahun ' + tahunIni + ' tersimpan.' }); }
    catch (e) { Swal.fire({ icon: 'error', title: 'Gagal Membuat Arsip', text: e.message }); }
}

function labelJenisArsip(j) {
    if (j === 'tutup-buku') return '<span class="badge bg-danger">Tutup Buku</span>';
    if (j === 'otomatis') return '<span class="badge bg-success">Otomatis (Ganti Tahun)</span>';
    return '<span class="badge bg-secondary">Manual</span>';
}
function renderArsipLaporan() {
    let tbody = document.getElementById('tabel-arsip-laporan');
    let sel = document.getElementById('lpj-sumber-data');
    if (sel) {
        let nilai = sel.value || 'live';
        let html = `<option value="live">Tahun Berjalan (${new Date().getFullYear()}) - data terkini</option>`;
        arsipData.forEach(a => { html += `<option value="${a.tahun}">Arsip Tahun ${a.tahun}</option>`; });
        sel.innerHTML = html;
        sel.value = Array.from(sel.options).some(o => o.value === nilai) ? nilai : 'live';
    }
    if (!tbody) return;
    if (!arsipData.length) { tbody.innerHTML = `<tr><td colspan="9" class="text-center text-muted py-4">Belum ada arsip. Arsip dibuat otomatis saat pergantian tahun, saat Tutup Buku, atau manual lewat tombol di atas.</td></tr>`; return; }
    tbody.innerHTML = arsipData.map(a => {
        let K = a.konsol || {};
        return `<tr>
            <td class="fw-bold">${escapeHtml(String(a.tahun))}</td>
            <td>${labelJenisArsip(a.jenis)}</td>
            <td><small>${escapeHtml(a.dibuatPadaLabel || '-')}<br><span class="text-muted">oleh ${escapeHtml(a.dibuatOleh || '-')}</span></small></td>
            <td class="text-end text-success">Rp ${formatRupiah(K.totalPendapatan || 0)}</td>
            <td class="text-end text-danger">Rp ${formatRupiah(K.totalBeban || 0)}</td>
            <td class="text-end fw-bold ${(K.laba || 0) < 0 ? 'text-danger' : 'text-teal'}">${fmtRp(K.laba || 0)}</td>
            <td class="text-end fw-bold">${fmtRp(K.kasBank || 0)}</td>
            <td class="text-center">${a.jumlahTransaksi || 0}</td>
            <td class="text-center no-print" style="white-space:nowrap;">
                <button class="btn btn-sm btn-outline-primary p-1 px-2" onclick="lihatArsip(${a.tahun})" title="Lihat Arsip"><i class="fas fa-eye"></i></button>
                <button class="btn btn-sm btn-outline-danger p-1 px-2" onclick="unduhArsipPDF(${a.tahun})" title="Unduh PDF Laporan"><i class="fas fa-file-pdf"></i></button>
                <button class="btn btn-sm btn-outline-success p-1 px-2" onclick="unduhArsipExcel(${a.tahun})" title="Unduh Excel"><i class="fas fa-file-excel"></i></button>
                <button class="btn btn-sm btn-outline-dark p-1 px-2" onclick="cetakLPJArsip(${a.tahun})" title="Cetak LPJ Tahun Ini"><i class="fas fa-file-contract"></i></button>
            </td></tr>`;
    }).join('');
}

async function muatJurnalArsip(tahun) {
    if (arsipCacheJurnal[tahun]) return arsipCacheJurnal[tahun];
    let snap = await db.collection('arsipLaporan').doc(String(tahun)).collection('jurnal').orderBy('urut').get();
    let arr = [];
    snap.forEach(d => { (d.data().data || []).forEach(x => arr.push(x)); });
    arsipCacheJurnal[tahun] = arr;
    return arr;
}
function seksiJurnalArsip(jurnal) {
    let totD = 0, totK = 0;
    let body = jurnal.map(j => {
        let akun = getAkunInfo(j.c); let masuk = akun.arus === 'Pemasukan';
        if (masuk) totD += j.n; else totK += j.n;
        return [formatTanggalIndo(j.t), namaUnitTampil(j.u), j.o || ((!j.u || j.u === 'Semua') ? PENCATAT_BU : PENCATAT_UNIT), j.k + (j.p ? ' (' + (masuk ? 'dari ' : 'kepada ') + j.p + ')' : ''), akun.no + ' ' + akun.nama, masuk ? fmtAngka(j.n) : '-', masuk ? '-' : fmtAngka(j.n)];
    });
    body.push(['TOTAL', '', '', '', '', fmtAngka(totD), fmtAngka(totK)]);
    return { id: 'jurnal', judul: 'Jurnal Umum Tahun Arsip (' + jurnal.length + ' transaksi)', head: [['Tanggal', 'Unit Usaha', 'Dicatat Oleh', 'Keterangan', 'Akun', 'Debit (Pemasukan)', 'Kredit (Pengeluaran)']], body: body, tebal: [body.length - 1], kananCols: [5, 6] };
}
function bagianArsipLengkap(a) {
    let lalu = arsipData.find(x => parseInt(x.tahun) === parseInt(a.tahun) - 1);
    let sLap = bangunSeksiLaporan(a, lalu ? lalu.konsol : null);
    return bangunSeksiRingkasan(a).concat([sLap[0], sLap[1], bangunSeksiEkuitas(a.ekuitas || hitungEkuitasTahun(a.tahun, a.konsol.laba, a.konsol.padesReal), a.tahun), sLap[2]]);
}

async function lihatArsip(tahun) {
    let a = arsipData.find(x => parseInt(x.tahun) === parseInt(tahun));
    if (!a) return;
    Swal.fire({ title: 'Memuat Arsip...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        let jurnal = await muatJurnalArsip(tahun);
        Swal.close();
        let sek = bagianArsipLengkap(a).concat([seksiJurnalArsip(jurnal)]);
        document.getElementById('judul-lihat-arsip').innerHTML = `<i class="fas fa-box-archive me-1"></i> Arsip Laporan Keuangan Tahun ${escapeHtml(String(a.tahun))}`;
        document.getElementById('isi-lihat-arsip').innerHTML = `<div class="alert alert-light border small"><strong>Jenis:</strong> ${labelJenisArsip(a.jenis)} &bull; <strong>Dibuat:</strong> ${escapeHtml(a.dibuatPadaLabel || '-')} oleh ${escapeHtml(a.dibuatOleh || '-')} &bull; <strong>Transaksi:</strong> ${a.jumlahTransaksi || 0}</div>` + sek.map(seksiKeHtml).join('');
        document.getElementById('btn-arsip-pdf').onclick = () => unduhArsipPDF(tahun);
        document.getElementById('btn-arsip-excel').onclick = () => unduhArsipExcel(tahun);
        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalLihatArsip')).show();
    } catch (e) { Swal.fire({ icon: 'error', title: 'Gagal Memuat Arsip', text: e.message }); }
}

async function unduhArsipPDF(tahun) {
    let a = arsipData.find(x => parseInt(x.tahun) === parseInt(tahun)); if (!a) return;
    let jsPDFClass = pastikanMesinPdfSiap(); if (!jsPDFClass) return;
    Swal.fire({ title: 'Menyusun PDF Arsip...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        await siapkanLogoPDF();
        let jurnal = await muatJurnalArsip(tahun);
        let judul = 'Arsip Laporan Keuangan Tahun ' + a.tahun;
        let doc = new jsPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        let y = tulisKopSuratPDF(doc, judul);
        bagianArsipLengkap(a).concat([seksiJurnalArsip(jurnal)]).forEach(s => { y = gambarSeksiPDF(doc, y, s, judul, { fontSize: 8 }); });
        tambahNomorHalaman(doc);
        Swal.close();
        tampilkanPreviewPDF(doc, 'Arsip_Laporan_Keuangan_' + a.tahun + '.pdf', 'Arsip ' + a.tahun);
        catatLog('Arsip Laporan', 'Membuka PDF arsip laporan keuangan tahun ' + a.tahun + '.');
    } catch (e) { Swal.fire({ icon: 'error', title: 'Gagal Membuat PDF Arsip', text: e.message }); }
}

async function unduhArsipExcel(tahun) {
    let a = arsipData.find(x => parseInt(x.tahun) === parseInt(tahun)); if (!a) return;
    Swal.fire({ title: 'Menyusun Excel Arsip...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        let jurnal = await muatJurnalArsip(tahun);
        let wb = XLSX.utils.book_new();
        let namaSheet = { unit: 'Ringkasan per Unit', 'pades-konsol': 'PADes Konsolidasi', 'pades-unit': 'PADes per Unit', 'bu-unit': 'Transaksi per Pencatat', labarugi: 'Laba Rugi', neraca: 'Neraca', ekuitas: 'Perubahan Ekuitas', aruskas: 'Arus Kas' };
        bagianArsipLengkap(a).forEach(s => {
            let aoa = [[s.judul], []].concat(s.head).concat(s.body);
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), (namaSheet[s.id] || s.id).slice(0, 31));
        });
        // Sheet "Jurnal Umum" memakai kolom yang sama dengan Backup Database agar kompatibel
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(jurnal.map(j => ({ tanggal: j.t, unitUsaha: j.u, keterangan: j.k, namaKategori: j.c, nominal: j.n, dicatatOleh: j.o || ((!j.u || j.u === 'Semua') ? PENCATAT_BU : PENCATAT_UNIT), pihak: j.p || '' }))), 'Jurnal Umum');
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet((a.aset || []).map(x => ({ nama: x.nama, jumlah: x.jumlah, unit: x.unit, tahun: x.tahun, harga: x.harga, masaManfaat: x.masaManfaat, susutPerTahun: x.susutPerTahun }))), 'Aset Tetap');
        XLSX.writeFile(wb, 'Arsip_Laporan_Keuangan_' + a.tahun + '.xlsx');
        Swal.close();
        catatLog('Arsip Laporan', 'Mengunduh Excel arsip laporan keuangan tahun ' + a.tahun + '.');
        Toast.fire({ icon: 'success', title: 'Excel arsip berhasil diunduh!' });
    } catch (e) { Swal.fire({ icon: 'error', title: 'Gagal Membuat Excel Arsip', text: e.message }); }
}

function cetakLPJArsip(tahun) {
    let sel = document.getElementById('lpj-sumber-data');
    if (sel) sel.value = String(tahun);
    cetakLPJPDF();
}

function injectModalsTambahan() {
    if (document.getElementById('modalLihatArsip')) return;
    document.body.insertAdjacentHTML('beforeend', `
        <div class="modal fade" id="modalLihatArsip" tabindex="-1"><div class="modal-dialog modal-dialog-centered modal-xl modal-dialog-scrollable"><div class="modal-content border-0 shadow-lg rounded-4">
            <div class="modal-header border-bottom"><h6 class="modal-title fw-bold" id="judul-lihat-arsip">Arsip Laporan Keuangan</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
            <div class="modal-body bg-light" id="isi-lihat-arsip"></div>
            <div class="modal-footer border-top"><button type="button" class="btn btn-outline-secondary fw-bold" data-bs-dismiss="modal">Tutup</button>
                <button type="button" class="btn btn-outline-danger fw-bold" id="btn-arsip-pdf"><i class="fas fa-file-pdf me-1"></i> PDF</button>
                <button type="button" class="btn btn-outline-success fw-bold" id="btn-arsip-excel"><i class="fas fa-file-excel me-1"></i> Excel</button></div>
        </div></div></div>`);
}

// =========================================================================
// ISI TAMBAHAN PRATINJAU LPJ DI LAYAR (Daftar Isi, Ringkasan per Unit, PADes, Ekuitas, CaLK, Pengawasan)
// =========================================================================
function isiPreviewLPJTambahan() {
    let set = (id, html) => { let el = document.getElementById(id); if (el) el.innerHTML = html; };
    let h = hitungRingkasanLive(), K = h.konsol, tahun = h.tahun;
    set('lpj-daftar-isi', ['Kata Pengantar', 'Daftar Isi', 'A. Profil Kepengurusan dan Unit Usaha', 'B. Ringkasan Laporan Keuangan per Unit Usaha', 'C. Pembagian Laba Bersih (Simulasi PADes)', 'D. Laporan Laba Rugi', 'E. Neraca Posisi Keuangan', 'F. Laporan Perubahan Ekuitas', 'G. Laporan Arus Kas', 'H. Daftar Inventaris dan Aset Tetap', 'I. Catatan atas Laporan Keuangan (CaLK)', 'J. Catatan Hasil Pengawasan', 'K. Penutup dan Lembar Pengesahan'].map(t => `<li>${escapeHtml(t)}</li>`).join(''));
    let tabel = (head, body) => '<tr>' + head.map(x => `<th>${escapeHtml(x)}</th>`).join('') + '</tr>' + body.map(r => '<tr>' + r.map((c, i) => `<td${i > 0 ? ' class="text-end"' : ''}>${escapeHtml(String(c))}</td>`).join('') + '</tr>').join('');
    let rows = h.perUnit;
    set('lpj-tabel-ringkasan-unit', tabel(['Unit Usaha', 'Pendapatan', 'Beban', 'Laba (Rugi)', 'Piutang', 'Hutang', 'Kas & Bank'],
        rows.map(r => [namaUnitTampil(r.unit), fmtAngka(r.totalPendapatan), fmtAngka(r.totalBeban), fmtAngka(r.laba), fmtAngka(r.piutang), fmtAngka(r.hutang), fmtAngka(r.kas)])
            .concat([['TOTAL KONSOLIDASI', fmtAngka(K.totalPendapatan), fmtAngka(K.totalBeban), fmtAngka(K.laba), fmtAngka(K.piutang), fmtAngka(K.hutang), fmtAngka(K.kasBank)]])));
    set('lpj-tabel-pades', tabel(['Komponen Pembagian', 'Persentase', 'Nilai (Rp)'], h.pades.map(p => [p.ket, p.persen + '%', fmtAngka(p.nilai)])));
    let e = hitungEkuitasTahun(tahun, K.laba, K.padesReal);
    set('lpj-tabel-ekuitas', bangunSeksiEkuitas(e, tahun).body.map(r => `<tr><td>${escapeHtml(r[0])}</td><td class="text-end">${escapeHtml(r[1])}</td></tr>`).join(''));
    let calk = (document.getElementById('calk-textarea')?.value || '').trim() || TEKS_CALK_DEFAULT;
    set('lpj-calk', escapeHtml(calk));
    let peng = (pengawasanData || []).filter(p => (p.tanggal || '').slice(0, 4) === String(tahun));
    set('lpj-tabel-pengawasan', '<tr><th>Tanggal</th><th>Catatan</th><th>Rekomendasi</th></tr>' + (peng.length ? peng.map(p => `<tr><td>${escapeHtml(formatTanggalIndo(p.tanggal))}</td><td>${escapeHtml(p.catatan || '-')}</td><td>${escapeHtml(p.rekomendasi || '-')}</td></tr>`).join('') : '<tr><td colspan="3" class="text-center">Tidak ada catatan pengawasan.</td></tr>'));
}

// =========================================================================
// TUTUP BUKU TAHUNAN (diperbaiki: tidak bisa ganda, otomatis mengarsipkan laporan tahun tersebut)
// =========================================================================
async function prosesTutupBukuTahunan() {
    let hasil = hitungNilaiLaporanUntukNeraca();
    let tahunBerjalan = new Date().getFullYear();
    if ((historiTutupBukuData || []).some(h => parseInt(h.tahun) === tahunBerjalan)) {
        Swal.fire({ icon: 'info', title: 'Sudah Ditutup', text: `Buku tahun ${tahunBerjalan} sudah pernah ditutup. Penutupan ganda akan menggandakan saldo awal tahun berikutnya, sehingga tidak diizinkan.` });
        return;
    }
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: `Tutup Buku Tahun ${tahunBerjalan}?`,
        html: `Saldo kas akhir sebesar <strong>Rp ${formatRupiah(hasil.kasBank)}</strong> akan dibawa sebagai Saldo Awal tahun ${tahunBerjalan + 1}, dan seluruh laporan tahun ${tahunBerjalan} akan diarsipkan otomatis. Proses ini tidak dapat dibatalkan.`,
        showCancelButton: true, confirmButtonText: 'Ya, Tutup Buku', confirmButtonColor: '#ef4444', cancelButtonText: 'Batal'
    });
    if (!konfirmasi.isConfirmed) return;
    Swal.fire({ title: 'Memproses Tutup Buku...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        // Arsipkan lebih dulu agar laporan tahun ini aman tersimpan
        await buatArsipTahun(tahunBerjalan, 'tutup-buku');
        let waktuProses = new Date().toLocaleString('id-ID');
        await db.collection("tutupbuku").add({
            tahun: tahunBerjalan, totalPendapatan: hasil.tPendapatan, totalBeban: hasil.tBebanAkrual, totalPades: hasil.tPades || 0,
            saldoDibawa: hasil.kasBank, waktuProses
        });
        await db.collection("jurnal").add({
            tanggal: `${tahunBerjalan + 1}-01-01`, unitUsaha: 'Semua', keterangan: `Saldo Awal Bawaan Tutup Buku Tahun ${tahunBerjalan}`,
            namaKategori: 'Kas Tahun Sebelumnya', nominal: Math.max(0, hasil.kasBank), dicatatOleh: PENCATAT_BU
        });
        catatLog('Tutup Buku Tahunan', `Tutup buku tahun ${tahunBerjalan} dengan saldo dibawa Rp ${formatRupiah(hasil.kasBank)}.`);
        Swal.close();
        Toast.fire({ icon: 'success', title: 'Tutup buku berhasil & laporan tahun ' + tahunBerjalan + ' diarsipkan!' });
    } catch (e) {
        Swal.fire({ icon: 'error', title: 'Gagal Tutup Buku', text: e.message });
    }
}

// =========================================================================
// PERBAIKAN LAIN-LAIN
// =========================================================================
// 1) Ekspor CSV Jurnal: versi lama memakai data-URI sehingga isi terpotong bila ada karakter "#" dan
//    tanda kutip/koma di keterangan merusak kolom. Sekarang memakai Blob + kutipan CSV yang benar + BOM (Excel).
function eksporJurnalKeCSV() {
    let data = ambilDataJurnalTerfilter();
    if (data.length === 0) { Toast.fire({ icon: 'warning', title: 'Tidak ada data untuk diekspor.' }); return; }
    let q = (v) => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
    let header = ['Tanggal', 'Unit Usaha', 'Dicatat Oleh', 'Keterangan', 'Dibayar Kepada / Diterima Dari', 'No. Bukti', 'No. Akun', 'Nama Akun', 'Debit', 'Kredit'].map(q).join(',');
    let baris = data.map(item => {
        let akun = getAkunInfo(item.namaKategori);
        let debit = akun.arus === 'Pemasukan' ? item.nominal : 0;
        let kredit = akun.arus === 'Pengeluaran' ? item.nominal : 0;
        return [q(formatTanggalIndo(item.tanggal)), q(labelUnitTampil(item.unitUsaha)), q(pencatatTransaksi(item)), q(item.keterangan), q(item.pihak || ''), q(item.noBukti || ''), q(akun.no), q(akun.nama), debit, kredit].join(',');
    });
    let blob = new Blob(['\uFEFF' + [header].concat(baris).join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    let url = URL.createObjectURL(blob);
    let link = document.createElement('a');
    link.href = url; link.download = `Jurnal_Umum_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link); link.click(); document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    catatLog('Ekspor Data', `Mengekspor Jurnal Umum (${data.length} baris) ke CSV.`);
    Toast.fire({ icon: 'success', title: 'File CSV berhasil diunduh!' });
}

// 2) Hapus dokumen legal: versi lama rusak bila judul memuat tanda petik (').
async function hapusDokumenLegal(docId, storagePathLama, judulLama) {
    let d = (dokumenLegalData || []).find(x => x.docId === docId) || {};
    let storagePath = d.storagePath || storagePathLama || '';
    let judul = d.judul || judulLama || 'berkas ini';
    let konfirmasi = await Swal.fire({
        icon: 'warning', title: 'Hapus Berkas?', text: `Berkas "${judul}" akan dihapus permanen dari arsip BUMDes.`,
        showCancelButton: true, confirmButtonText: 'Ya, Hapus', cancelButtonText: 'Batal', confirmButtonColor: '#ef4444'
    });
    if (!konfirmasi.isConfirmed) return;
    try {
        await db.collection("dokumenLegal").doc(docId).delete();
        if (storagePath) { try { await storageBumdes.ref().child(storagePath).delete(); } catch (e) { console.warn('Gagal hapus file di storage:', e.message); } }
        catatLog('Dokumen Legal', `Menghapus berkas "${judul}".`);
        Toast.fire({ icon: 'success', title: 'Berkas berhasil dihapus.' });
    } catch (err) {
        Swal.fire({ icon: 'error', title: 'Gagal Menghapus', text: err.message });
    }
}

// 3) Jaga sesi: bila sesi Firebase berakhir sementara tampilan masih "masuk", kembalikan ke halaman login.
auth.onAuthStateChanged(function (user) {
    if (!user && currentUser) {
        currentUser = null;
        sessionStorage.removeItem('siak_bumdes_session');
        inisialisasiSistemAkses();
    }
});

// 4) Penangkap kesalahan umum (mis. izin Firestore ditolak / koneksi putus) agar pengguna mendapat pesan jelas, bukan gagal diam-diam.
window.addEventListener('unhandledrejection', function (e) {
    let pesan = (e.reason && e.reason.message) ? e.reason.message : String(e.reason || 'Terjadi kesalahan.');
    console.error('Kesalahan tidak tertangani:', e.reason);
    if (/permission|insufficient|network|offline|unavailable/i.test(pesan)) {
        Toast.fire({ icon: 'error', title: 'Aksi gagal: ' + pesan.slice(0, 110) });
    }
});

// 5) Pergantian tahun saat aplikasi sedang terbuka: muat ulang agar data tahun baru & backup otomatis berjalan.
setInterval(function () {
    if (new Date().getFullYear() !== tahunAplikasiDimuat) {
        Swal.fire({ icon: 'info', title: 'Pergantian Tahun', text: 'Tahun telah berganti. Aplikasi dimuat ulang untuk membuka buku tahun baru dan mengarsipkan laporan tahun lalu.', timer: 3500, showConfirmButton: false, allowOutsideClick: false }).then(() => location.reload());
    }
}, 5 * 60 * 1000);

// 6) Tombol Enter pada kolom PIN Akses
document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'input-pin-akses') { e.preventDefault(); verifikasiPinAkses(); }
});

// =========================================================================
// 10. MENU BENDAHARA UMUM (BUKAN UNIT USAHA) + RINCIAN TRANSAKSI PER UNIT USAHA
//     Konsep data: setiap transaksi jurnal punya `unitUsaha` (alokasi unit, atau "Semua" = umum / tanpa unit)
//     dan `dicatatOleh` ("Bendahara Umum" / "Unit Usaha"). Transaksi lama tanpa `dicatatOleh` tetap dikenali:
//     unitUsaha "Semua" => Bendahara Umum, selain itu => Unit Usaha. Semua laporan lama (Laba Rugi, Neraca,
//     Arus Kas, Ringkasan per Unit, LPJ) otomatis ikut membaca alokasi unit ini, jadi tidak ada yang berubah.
// =========================================================================
const PENCATAT_BU = 'Bendahara Umum';
const PENCATAT_UNIT = 'Unit Usaha';
const UNIT_UMUM = 'Semua';
const FILTER_UMUM = '__UMUM__';
let filterRincianUnit = { unit: '', pencatat: 'Semua' };

function pencatatTransaksi(i) {
    if (i && i.dicatatOleh) return i.dicatatOleh;
    return (i && (!i.unitUsaha || i.unitUsaha === UNIT_UMUM)) ? PENCATAT_BU : PENCATAT_UNIT;
}
function adalahCatatanBU(i) { return pencatatTransaksi(i) === PENCATAT_BU; }
// Pencocokan filter unit: 'Semua' = tanpa filter, FILTER_UMUM = hanya transaksi umum (tanpa unit), selain itu = nama unit
function cocokFilterUnit(i, f) {
    if (!f || f === 'Semua') return true;
    if (f === FILTER_UMUM) return !i.unitUsaha || i.unitUsaha === UNIT_UMUM;
    return i.unitUsaha === f;
}
function labelUnitTampil(u) { return (!u || u === UNIT_UMUM) ? 'Umum (Bendahara Umum)' : u; }
function badgeUnitHtml(u) {
    return (!u || u === UNIT_UMUM)
        ? '<span class="badge bg-warning text-dark"><i class="fas fa-landmark me-1"></i>Umum (Bendahara Umum)</span>'
        : `<span class="badge bg-secondary">${escapeHtml(u)}</span>`;
}
function badgePencatatHtml(i) {
    return adalahCatatanBU(i)
        ? '<span class="badge bg-warning text-dark"><i class="fas fa-landmark me-1"></i>Bendahara Umum</span>'
        : '<span class="badge bg-info text-dark"><i class="fas fa-store me-1"></i>Unit Usaha</span>';
}
// Akun unit hanya boleh mengubah/menghapus transaksi yang ia catat sendiri; catatan Bendahara Umum hanya oleh Bendahara Umum.
function bolehUbahTransaksi(i) { return adalahBendaharaUmum() || !adalahCatatanBU(i); }
function rekapArusTransaksi(list) {
    let masuk = 0, keluar = 0;
    (list || []).forEach(i => { let n = Number(i.nominal) || 0; if (getAkunInfo(i.namaKategori).arus === 'Pemasukan') masuk += n; else keluar += n; });
    return { masuk: masuk, keluar: keluar, selisih: masuk - keluar, jumlah: (list || []).length };
}
function urutkanTanggalTurun(a, b) { return String(b.tanggal || '').localeCompare(String(a.tanggal || '')) || String(b.docId || '').localeCompare(String(a.docId || '')); }

// ---------------------------------------------------------------------
// FORM INPUT TRANSAKSI BENDAHARA UMUM
// ---------------------------------------------------------------------
function isiOpsiUnitBU() {
    let opsiUnit = unitUsahaData.map(u => `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`).join('');
    let sel = document.getElementById('bu-unit');
    if (sel && !sel.disabled) {
        let lama = sel.value || UNIT_UMUM;
        sel.innerHTML = `<option value="${UNIT_UMUM}">Umum - tidak dialokasikan ke unit usaha</option>` + opsiUnit;
        sel.value = Array.from(sel.options).some(o => o.value === lama) ? lama : UNIT_UMUM;
    }
    let f = document.getElementById('bu-filter-unit');
    if (f) {
        let lama = f.value || 'Semua';
        f.innerHTML = `<option value="Semua">-- Semua Alokasi --</option><option value="${FILTER_UMUM}">Umum (tanpa unit)</option>` + opsiUnit;
        f.value = Array.from(f.options).some(o => o.value === lama) ? lama : 'Semua';
    }
}
function sesuaikanFormBU() {
    let kat = document.getElementById('bu-kategori'); if (!kat) return;
    let unitSel = document.getElementById('bu-unit');
    let info = document.getElementById('bu-info-kategori');
    let cont = document.getElementById('bu-container-keterangan');
    let manual = document.getElementById('bu-keterangan-manual');
    let nama = kategoriValueToNamaKategori(kat.value);
    let masuk = getAkunInfo(nama).arus === 'Pemasukan';
    let labelPihak = document.getElementById('bu-label-pihak');
    if (labelPihak) labelPihak.innerText = masuk ? 'Diterima dari (opsional)' : 'Dibayarkan kepada (opsional)';
    if (kat.value === 'nilai-pades') {
        if (unitSel) { unitSel.innerHTML = `<option value="${UNIT_UMUM}">Umum - Bendahara Umum (bukan unit usaha)</option>`; unitSel.value = UNIT_UMUM; unitSel.disabled = true; }
        let opsi = padesConfigList.map(p => `<option value="${escapeHtml('Pembagian Laba PADes - ' + p.ket + ' (' + (Number(p.persen) || 0) + '%)')}" data-komponen="${escapeHtml(p.ket)}">${escapeHtml(p.ket)} (${Number(p.persen) || 0}%)</option>`).join('');
        cont.innerHTML = `<select class="form-select" id="bu-keterangan" onchange="isiNominalDariSimulasiPadesBU()" required>${opsi}<option value="Lainnya" data-komponen="">Lainnya (ketik keterangan manual)</option></select>`;
        if (manual) { manual.style.display = 'none'; manual.removeAttribute('required'); manual.value = ''; }
        if (info) { info.className = 'alert alert-info small border-0'; info.innerHTML = '<i class="fas fa-circle-info me-1"></i> Pembagian laba dicatat oleh <strong>Bendahara Umum</strong> (bukan unit usaha). Transaksi ini <strong>mengurangi kas dan ekuitas</strong>, bukan beban usaha. Nominal terisi otomatis dari sisa simulasi PADes dan boleh diubah.'; }
        isiNominalDariSimulasiPadesBU();
    } else {
        if (unitSel && unitSel.disabled) { unitSel.disabled = false; isiOpsiUnitBU(); }
        if (cont.querySelector('select')) {
            cont.innerHTML = `<input type="text" class="form-control" id="bu-keterangan" placeholder="Contoh: Pembelian ATK untuk unit usaha" autocomplete="off" required>`;
        }
        if (manual) { manual.style.display = 'none'; manual.removeAttribute('required'); manual.value = ''; }
        if (info) {
            info.className = 'alert alert-light border small';
            info.innerHTML = `<i class="fas ${masuk ? 'fa-arrow-down text-success' : 'fa-arrow-up text-danger'} me-1"></i> Transaksi ini tercatat sebagai <strong>${masuk ? 'KAS MASUK (Debit)' : 'KAS KELUAR (Kredit)'}</strong> oleh Bendahara Umum. Pilih <strong>unit usaha</strong> jika dana ini untuk/milik unit tertentu agar tampil pada rincian unit tersebut, atau biarkan <strong>Umum</strong>.`;
        }
    }
}
function isiNominalDariSimulasiPadesBU() {
    let sel = document.getElementById('bu-keterangan');
    let manual = document.getElementById('bu-keterangan-manual');
    let nom = document.getElementById('bu-nominal');
    if (!sel || sel.tagName !== 'SELECT') return;
    let lainnya = sel.value === 'Lainnya';
    if (manual) {
        manual.style.display = lainnya ? '' : 'none';
        if (lainnya) manual.setAttribute('required', 'required'); else { manual.removeAttribute('required'); manual.value = ''; }
    }
    let ket = sel.selectedOptions[0] ? sel.selectedOptions[0].dataset.komponen : '';
    let p = padesConfigList.find(x => x.ket === ket);
    if (!p || !nom) return;
    let sisa = Math.max(0, hitungNilaiSimulasiKomponen(p) - (hitungRealisasiPades().perKomponen[p.ket] || 0));
    nom.value = sisa > 0 ? formatRupiah(sisa) : '';
}
async function simpanTransaksiBU(event) {
    event.preventDefault();
    if (!adalahBendaharaUmum()) { Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Menu ini hanya dapat digunakan oleh Bendahara Umum BUMDes.' }); return; }
    let g = (id) => document.getElementById(id);
    let tanggal = g('bu-tanggal').value;
    let kategori = g('bu-kategori').value;
    let unitUsaha = g('bu-unit').value || UNIT_UMUM;
    let selKet = g('bu-keterangan');
    let adaPilihan = selKet.tagName === 'SELECT';
    let keterangan = ((adaPilihan && selKet.value === 'Lainnya') ? g('bu-keterangan-manual').value : selKet.value).trim();
    let nominal = ambilAngka(g('bu-nominal').value);
    let pihak = g('bu-pihak').value.trim(), noBukti = g('bu-nobukti').value.trim(), catatan = g('bu-catatan').value.trim();
    let komponenPades = '';
    if (kategori === 'nilai-pades') {
        unitUsaha = UNIT_UMUM;
        komponenPades = (adaPilihan && selKet.selectedOptions[0] && selKet.selectedOptions[0].dataset.komponen) || '';
    }
    if (!tanggal) { Toast.fire({ icon: 'warning', title: 'Tanggal transaksi wajib diisi.' }); return; }
    if (!keterangan) { Toast.fire({ icon: 'warning', title: 'Keterangan transaksi wajib diisi.' }); return; }
    if (!(nominal > 0)) { Toast.fire({ icon: 'warning', title: 'Nominal harus lebih dari 0.' }); return; }
    if (unitUsaha !== UNIT_UMUM && !unitUsahaData.some(u => u.nama === unitUsaha)) { Toast.fire({ icon: 'warning', title: 'Unit usaha tujuan tidak ditemukan.' }); return; }
    if (tanggal.slice(0, 4) !== String(new Date().getFullYear())) {
        let lanjut = await Swal.fire({ icon: 'warning', title: 'Tanggal di Luar Tahun Berjalan', text: 'Transaksi bertanggal tahun ' + tanggal.slice(0, 4) + ' tidak akan tampil pada Jurnal Umum tahun ini (hanya tersimpan di database). Lanjutkan?', showCancelButton: true, confirmButtonText: 'Ya, Simpan', cancelButtonText: 'Batal' });
        if (!lanjut.isConfirmed) return;
    }
    let namaKategori = kategoriValueToNamaKategori(kategori);
    let data = { tanggal: tanggal, unitUsaha: unitUsaha, keterangan: keterangan, namaKategori: namaKategori, nominal: nominal, dicatatOleh: PENCATAT_BU, waktuInput: Date.now(), diinputOleh: currentUser ? currentUser.name : 'Bendahara Umum' };
    if (namaKategori === KATEGORI_PADES) data.komponenPades = komponenPades;
    if (pihak) data.pihak = pihak;
    if (noBukti) data.noBukti = noBukti;
    if (catatan) data.catatan = catatan;
    try { await db.collection("jurnal").add(data); }
    catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Menyimpan Transaksi', text: err.message }); return; }
    catatLog('Transaksi Bendahara Umum', `Bendahara Umum mencatat '${keterangan}' (${namaKategori}) Rp ${formatRupiah(nominal)} untuk ${labelUnitTampil(unitUsaha)}.`);
    g('form-bu').reset();
    g('bu-tanggal').value = new Date().toISOString().slice(0, 10);
    sesuaikanFormBU(); isiOpsiUnitBU();
    Toast.fire({ icon: 'success', title: 'Transaksi Bendahara Umum berhasil disimpan!' });
}

// ---------------------------------------------------------------------
// TAMPILAN MENU BENDAHARA UMUM
// ---------------------------------------------------------------------
function ambilDataBUTerfilter() {
    let fUnit = document.getElementById('bu-filter-unit')?.value || 'Semua';
    let fBulan = document.getElementById('bu-filter-bulan')?.value || 'Semua';
    let fArus = document.getElementById('bu-filter-arus')?.value || 'Semua';
    let data = (riwayatJurnal || []).filter(adalahCatatanBU).filter(i => cocokFilterUnit(i, fUnit));
    if (fBulan !== 'Semua') data = data.filter(i => (i.tanggal || '').slice(0, 7) === fBulan);
    if (fArus === 'Pendapatan') data = data.filter(i => getAkunInfo(i.namaKategori).arus === 'Pemasukan');
    else if (fArus === 'Pengeluaran') data = data.filter(i => getAkunInfo(i.namaKategori).arus === 'Pengeluaran');
    return data.sort(urutkanTanggalTurun);
}
function susunRekapBUPerUnit() {
    let semua = (riwayatJurnal || []).filter(adalahCatatanBU);
    let baris = [{ nama: UNIT_UMUM, list: semua.filter(i => !i.unitUsaha || i.unitUsaha === UNIT_UMUM) }];
    unitUsahaData.forEach(u => baris.push({ nama: u.nama, list: semua.filter(i => i.unitUsaha === u.nama) }));
    // unit yang sudah dihapus tetapi masih punya transaksi
    let dikenal = new Set(baris.map(b => b.nama));
    let sisa = {}; semua.forEach(i => { if (!dikenal.has(i.unitUsaha)) { (sisa[i.unitUsaha] = sisa[i.unitUsaha] || []).push(i); } });
    Object.keys(sisa).forEach(k => baris.push({ nama: k, list: sisa[k] }));
    return baris.map(b => Object.assign({ nama: b.nama }, rekapArusTransaksi(b.list)));
}
function renderBendaharaUmum() {
    let tab = document.getElementById('tab-bendahara-umum');
    if (!tab || !adalahBendaharaUmum()) return;
    isiOpsiUnitBU();
    let semua = (riwayatJurnal || []).filter(adalahCatatanBU);
    // Opsi bulan
    let selBulan = document.getElementById('bu-filter-bulan');
    if (selBulan) {
        let lama = selBulan.value || 'Semua';
        let set = new Set(); semua.forEach(i => { if (i.tanggal) set.add(i.tanggal.slice(0, 7)); });
        let html = '<option value="Semua">-- Semua Bulan --</option>';
        Array.from(set).sort().reverse().forEach(k => { let [t, b] = k.split('-'); html += `<option value="${k}">${NAMA_BULAN_PANJANG[parseInt(b, 10) - 1]} ${t}</option>`; });
        selBulan.innerHTML = html; selBulan.value = (set.has(lama) || lama === 'Semua') ? lama : 'Semua';
    }
    // Kartu ringkasan (seluruh transaksi Bendahara Umum tahun berjalan)
    let tot = rekapArusTransaksi(semua);
    let alokUnit = rekapArusTransaksi(semua.filter(i => i.unitUsaha && i.unitUsaha !== UNIT_UMUM));
    let kartu = (label, isi, warna, ket) => `<div class="col-6 col-xl-3"><div class="card-stat bg-serat-card"><span class="text-muted fw-bold d-block mb-1" style="font-size:0.72rem;">${label}</span><h5 class="fw-extrabold ${warna} m-0">${isi}</h5>${ket ? `<small class="text-muted" style="font-size:0.68rem;">${ket}</small>` : ''}</div></div>`;
    let elKartu = document.getElementById('bu-kartu-ringkas');
    if (elKartu) elKartu.innerHTML =
        kartu('TOTAL KAS MASUK (DEBIT)', fmtRp(tot.masuk), 'text-success', 'Dicatat Bendahara Umum') +
        kartu('TOTAL KAS KELUAR (KREDIT)', fmtRp(tot.keluar), 'text-danger', 'Dicatat Bendahara Umum') +
        kartu('SELISIH KAS BENDAHARA UMUM', fmtRp(tot.selisih), tot.selisih < 0 ? 'text-danger' : 'text-teal', tot.jumlah + ' transaksi tahun ' + new Date().getFullYear()) +
        kartu('DIALOKASIKAN KE UNIT USAHA', fmtRp(alokUnit.masuk + alokUnit.keluar), 'text-dark', alokUnit.jumlah + ' transaksi (sisanya bersifat umum)');
    // Rekap per unit
    let rekap = susunRekapBUPerUnit();
    let tbRekap = document.getElementById('bu-rekap-unit');
    if (tbRekap) {
        let html = rekap.map(r => `<tr><td>${badgeUnitHtml(r.nama)}</td><td class="text-center">${r.jumlah}</td><td class="text-end text-success fw-bold">${r.masuk ? fmtRp(r.masuk) : '-'}</td><td class="text-end text-danger fw-bold">${r.keluar ? fmtRp(r.keluar) : '-'}</td></tr>`).join('');
        html += `<tr class="fw-bold baris-total"><td>TOTAL</td><td class="text-center">${tot.jumlah}</td><td class="text-end text-success">${fmtRp(tot.masuk)}</td><td class="text-end text-danger">${fmtRp(tot.keluar)}</td></tr>`;
        tbRekap.innerHTML = html;
    }
    // Tabel transaksi
    let data = ambilDataBUTerfilter();
    let tb = document.getElementById('bu-tabel-transaksi');
    if (tb) {
        if (data.length === 0) {
            tb.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">Belum ada transaksi Bendahara Umum pada filter ini.</td></tr>';
        } else {
            tb.innerHTML = data.map(i => {
                let akun = getAkunInfo(i.namaKategori), masuk = akun.arus === 'Pemasukan', n = Number(i.nominal) || 0;
                let detail = '';
                if (i.pihak) detail += `<div class="small text-muted">${masuk ? 'Diterima dari' : 'Dibayarkan kepada'}: <strong>${escapeHtml(i.pihak)}</strong></div>`;
                if (i.noBukti) detail += `<div class="small text-muted">No. Bukti: ${escapeHtml(i.noBukti)}</div>`;
                if (i.catatan) detail += `<div class="small text-muted fst-italic">${escapeHtml(i.catatan)}</div>`;
                return `<tr>
                    <td>${escapeHtml(formatTanggalIndo(i.tanggal))}</td>
                    <td>${badgeUnitHtml(i.unitUsaha)}</td>
                    <td><div class="fw-bold text-dark">${escapeHtml(i.keterangan || '-')}</div>${detail}</td>
                    <td><small class="text-muted fw-bold">${akun.no}</small><br><small class="text-muted">${escapeHtml(akun.nama)}</small></td>
                    <td class="text-end fw-bold text-success">${masuk ? fmtRp(n) : '-'}</td>
                    <td class="text-end fw-bold text-danger">${masuk ? '-' : fmtRp(n)}</td>
                    <td class="text-center no-print" style="white-space:nowrap;">
                        <button class="btn btn-sm btn-outline-success p-1 px-2 me-1" onclick="cetakKuitansi('${i.docId}')" title="Cetak Kuitansi"><i class="fas fa-receipt"></i></button>
                        <button class="btn btn-sm btn-outline-primary p-1 px-2 me-1" onclick="bukaEditBU('${i.docId}')" title="Edit"><i class="fas fa-edit"></i></button>
                        <button class="btn btn-sm btn-outline-danger p-1 px-2" onclick="hapusJurnal('${i.docId}')" title="Hapus"><i class="fas fa-trash"></i></button>
                    </td></tr>`;
            }).join('');
            let t = rekapArusTransaksi(data);
            tb.innerHTML += `<tr class="fw-bold baris-total"><td colspan="4" class="text-end">TOTAL (${t.jumlah} transaksi)</td><td class="text-end text-success">${fmtRp(t.masuk)}</td><td class="text-end text-danger">${fmtRp(t.keluar)}</td><td class="no-print"></td></tr>`;
        }
    }
}
function resetFilterBU() {
    ['bu-filter-unit', 'bu-filter-bulan', 'bu-filter-arus'].forEach(id => { let el = document.getElementById(id); if (el) el.value = 'Semua'; });
    renderBendaharaUmum();
}

// ---------------------------------------------------------------------
// EDIT TRANSAKSI BENDAHARA UMUM (modal khusus, memuat seluruh kolom)
// ---------------------------------------------------------------------
function injectModalsBendaharaUmum() {
    let opsiKategori = (document.getElementById('bu-kategori') || { innerHTML: '' }).innerHTML;
    const html = `
        <div class="modal fade" id="modalEditBU" tabindex="-1"><div class="modal-dialog modal-dialog-centered"><div class="modal-content border-0 shadow-lg rounded-4">
            <div class="modal-header border-bottom"><h6 class="modal-title fw-bold"><i class="fas fa-landmark me-1 text-warning"></i> Edit Transaksi Bendahara Umum</h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
            <div class="modal-body"><form onsubmit="simpanEditBU(event)">
                <input type="hidden" id="bu-edit-docid" value="">
                <div class="mb-3"><label class="form-label small fw-bold">Tanggal Transaksi</label><input type="date" class="form-control" id="bu-edit-tanggal" required></div>
                <div class="mb-3"><label class="form-label small fw-bold">Kategori Akun Transaksi</label><select class="form-select" id="bu-edit-kategori" required onchange="aturUnitEditBU()">${opsiKategori}</select></div>
                <div class="mb-3"><label class="form-label small fw-bold">Dialokasikan ke Unit Usaha</label><select class="form-select" id="bu-edit-unit" required></select></div>
                <div class="mb-3"><label class="form-label small fw-bold">Keterangan Transaksi</label><input type="text" class="form-control" id="bu-edit-keterangan" required></div>
                <div class="mb-3"><label class="form-label small fw-bold">Nominal (Rp)</label><input type="text" class="form-control input-rupiah" id="bu-edit-nominal" required></div>
                <div class="mb-3"><label class="form-label small fw-bold">Dibayarkan kepada / Diterima dari</label><input type="text" class="form-control" id="bu-edit-pihak"></div>
                <div class="mb-3"><label class="form-label small fw-bold">No. Bukti / Nota</label><input type="text" class="form-control" id="bu-edit-nobukti"></div>
                <div class="mb-3"><label class="form-label small fw-bold">Catatan Tambahan</label><input type="text" class="form-control" id="bu-edit-catatan"></div>
                <button type="submit" class="btn text-white w-100 fw-bold py-2 shadow-sm" style="background: var(--accent-teal);"><i class="fas fa-save me-1"></i> Simpan Perubahan</button>
            </form></div></div></div></div>
        <div class="modal fade" id="modalRincianUnit" tabindex="-1"><div class="modal-dialog modal-dialog-centered modal-xl modal-dialog-scrollable"><div class="modal-content border-0 shadow-lg rounded-4">
            <div class="modal-header border-bottom"><h6 class="modal-title fw-bold" id="rincian-unit-judul"></h6><button type="button" class="btn-close" data-bs-dismiss="modal"></button></div>
            <div class="modal-body">
                <div class="row g-2 mb-3" id="rincian-unit-kartu"></div>
                <div class="btn-group btn-group-sm mb-3" role="group" id="rincian-unit-filter">
                    <button type="button" class="btn btn-outline-primary active" data-pencatat="Semua" onclick="setFilterRincianUnit('Semua')">Semua Transaksi</button>
                    <button type="button" class="btn btn-outline-primary" data-pencatat="${PENCATAT_UNIT}" onclick="setFilterRincianUnit('${PENCATAT_UNIT}')"><i class="fas fa-store me-1"></i>Dicatat Unit</button>
                    <button type="button" class="btn btn-outline-primary" data-pencatat="${PENCATAT_BU}" onclick="setFilterRincianUnit('${PENCATAT_BU}')"><i class="fas fa-landmark me-1"></i>Dicatat Bendahara Umum</button>
                </div>
                <div class="table-responsive"><table class="table table-bordered table-laporan align-middle">
                    <thead><tr><th>Tanggal</th><th>Dicatat Oleh</th><th>Keterangan</th><th>Akun</th><th class="text-end">Debit (Masuk)</th><th class="text-end">Kredit (Keluar)</th><th class="text-center no-print">Aksi</th></tr></thead>
                    <tbody id="rincian-unit-tbody"></tbody></table></div>
            </div>
            <div class="modal-footer border-top"><button type="button" class="btn btn-outline-danger btn-sm fw-bold" onclick="cetakRincianUnitPDF()"><i class="fas fa-file-pdf me-1"></i> Unduh PDF</button><button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Tutup</button></div>
        </div></div></div>`;
    document.body.insertAdjacentHTML('beforeend', html);
    document.querySelectorAll('#modalEditBU .input-rupiah').forEach(inp => inp.addEventListener('input', formatInputRupiah));
}
function aturUnitEditBU() {
    let kat = document.getElementById('bu-edit-kategori'), sel = document.getElementById('bu-edit-unit');
    if (!kat || !sel) return;
    if (kat.value === 'nilai-pades') { sel.value = UNIT_UMUM; sel.disabled = true; } else sel.disabled = false;
}
function bukaEditBU(docId) {
    let item = riwayatJurnal.find(i => i.docId === docId);
    if (!item) { Swal.fire({ icon: 'error', title: 'Data Tidak Ditemukan', text: 'Transaksi mungkin sudah dihapus atau berubah. Silakan muat ulang.' }); return; }
    if (!adalahBendaharaUmum()) { Swal.fire({ icon: 'error', title: 'Akses Ditolak', text: 'Hanya Bendahara Umum yang dapat mengubah transaksi ini.' }); return; }
    let g = (id) => document.getElementById(id);
    let opsi = `<option value="${UNIT_UMUM}">Umum - tidak dialokasikan ke unit usaha</option>` + unitUsahaData.map(u => `<option value="${escapeHtml(u.nama)}">${escapeHtml(u.nama)}</option>`).join('');
    if (item.unitUsaha && item.unitUsaha !== UNIT_UMUM && !unitUsahaData.some(u => u.nama === item.unitUsaha)) opsi += `<option value="${escapeHtml(item.unitUsaha)}">${escapeHtml(item.unitUsaha)}</option>`;
    g('bu-edit-unit').innerHTML = opsi;
    g('bu-edit-docid').value = docId;
    g('bu-edit-tanggal').value = item.tanggal || '';
    g('bu-edit-kategori').value = namaKategoriToKategoriValue(item.namaKategori);
    g('bu-edit-unit').value = item.unitUsaha || UNIT_UMUM;
    g('bu-edit-keterangan').value = item.keterangan || '';
    g('bu-edit-nominal').value = formatRupiah(item.nominal || 0);
    g('bu-edit-pihak').value = item.pihak || '';
    g('bu-edit-nobukti').value = item.noBukti || '';
    g('bu-edit-catatan').value = item.catatan || '';
    aturUnitEditBU();
    new bootstrap.Modal(g('modalEditBU')).show();
}
async function simpanEditBU(event) {
    event.preventDefault();
    if (!adalahBendaharaUmum()) return;
    let g = (id) => document.getElementById(id);
    let docId = g('bu-edit-docid').value;
    let item = riwayatJurnal.find(i => i.docId === docId);
    if (!docId || !item) { Toast.fire({ icon: 'error', title: 'ID transaksi tidak valid.' }); return; }
    let kategori = g('bu-edit-kategori').value;
    let unitUsaha = g('bu-edit-unit').value || UNIT_UMUM;
    if (kategori === 'nilai-pades') unitUsaha = UNIT_UMUM;
    let tanggal = g('bu-edit-tanggal').value, keterangan = g('bu-edit-keterangan').value.trim(), nominal = ambilAngka(g('bu-edit-nominal').value);
    if (!tanggal || !keterangan || !(nominal > 0)) { Toast.fire({ icon: 'warning', title: 'Lengkapi semua data dengan benar (nominal harus lebih dari 0).' }); return; }
    let namaKategori = kategoriValueToNamaKategori(kategori);
    let FV = firebase.firestore.FieldValue;
    let upd = { tanggal: tanggal, unitUsaha: unitUsaha, keterangan: keterangan, namaKategori: namaKategori, nominal: nominal, dicatatOleh: PENCATAT_BU };
    let opsional = { pihak: g('bu-edit-pihak').value.trim(), noBukti: g('bu-edit-nobukti').value.trim(), catatan: g('bu-edit-catatan').value.trim() };
    Object.keys(opsional).forEach(k => { upd[k] = opsional[k] ? opsional[k] : FV.delete(); });
    if (namaKategori !== KATEGORI_PADES && item.komponenPades !== undefined) upd.komponenPades = FV.delete();
    try {
        await db.collection("jurnal").doc(docId).update(upd);
        catatLog('Edit Transaksi', `Bendahara Umum mengubah transaksi '${keterangan}' menjadi Rp ${formatRupiah(nominal)} (${namaKategori}) untuk ${labelUnitTampil(unitUsaha)}.`);
        bootstrap.Modal.getInstance(g('modalEditBU'))?.hide();
        Toast.fire({ icon: 'success', title: 'Transaksi berhasil diperbarui!' });
    } catch (err) { Swal.fire({ icon: 'error', title: 'Gagal Memperbarui Transaksi', text: err.message }); }
}

// ---------------------------------------------------------------------
// MENU UNIT USAHA YANG LEBIH LENGKAP: ringkasan keuangan + rincian per pencatat pada setiap kartu unit
// ---------------------------------------------------------------------
function renderRincianUnitKartu() {
    if (!adalahBendaharaUmum()) return;
    if (!document.getElementById('container-unit-usaha')) return;
    let h = hitungRingkasanLive();
    unitUsahaData.forEach(u => {
        let el = document.getElementById('unit-rincian-' + u.docId); if (!el) return;
        let r = (h.perUnit || []).find(x => x.unit === u.nama) || { totalPendapatan: 0, totalBeban: 0, laba: 0, kas: 0 };
        let list = riwayatJurnal.filter(i => i.unitUsaha === u.nama);
        let dUnit = rekapArusTransaksi(list.filter(i => !adalahCatatanBU(i)));
        let dBU = rekapArusTransaksi(list.filter(adalahCatatanBU));
        let kotak = (label, nilai, warna) => `<div class="col-6"><div class="p-2 rounded-3 border bg-white text-center"><small class="text-muted d-block" style="font-size:0.64rem;">${label}</small><span class="fw-bold ${warna}" style="font-size:0.8rem;">${fmtRp(nilai)}</span></div></div>`;
        let baris = (ikon, label, d) => `<div class="d-flex justify-content-between align-items-start py-1"><span class="fw-bold"><i class="fas ${ikon} me-1"></i>${label} <span class="text-muted fw-normal">(${d.jumlah})</span></span><span class="text-end"><span class="text-success">+${fmtAngka(d.masuk)}</span> / <span class="text-danger">-${fmtAngka(d.keluar)}</span></span></div>`;
        el.innerHTML = `<div class="row g-2 mb-2">${kotak('PENDAPATAN', r.totalPendapatan, 'text-success')}${kotak('BEBAN', r.totalBeban, 'text-danger')}${kotak('LABA (RUGI)', r.laba, r.laba < 0 ? 'text-danger' : 'text-teal')}${kotak('KAS UNIT', r.kas, 'text-dark')}</div>
            <div class="small border rounded-3 p-2 bg-white" style="font-size:0.72rem;">${baris('fa-store text-info', 'Dicatat Unit', dUnit)}<hr class="my-1">${baris('fa-landmark text-warning', 'Dicatat Bendahara Umum', dBU)}</div>
            <button class="btn btn-sm btn-outline-primary w-100 fw-bold mt-2" onclick="bukaRincianUnit('${u.docId}')"><i class="fas fa-list-ul me-1"></i> Rincian Transaksi Unit</button>`;
    });
    let elUmum = document.getElementById('unit-rincian-umum');
    if (elUmum) {
        let list = riwayatJurnal.filter(i => !i.unitUsaha || i.unitUsaha === UNIT_UMUM);
        let d = rekapArusTransaksi(list);
        elUmum.innerHTML = `<div class="small border rounded-3 p-2 bg-white mb-2" style="font-size:0.74rem;"><div class="d-flex justify-content-between"><span class="fw-bold">Transaksi umum (${d.jumlah})</span><span><span class="text-success">+${fmtAngka(d.masuk)}</span> / <span class="text-danger">-${fmtAngka(d.keluar)}</span></span></div></div>
            <button class="btn btn-sm btn-outline-warning w-100 fw-bold text-dark" onclick="bukaTab('tab-bendahara-umum')"><i class="fas fa-landmark me-1"></i> Buka Menu Bendahara Umum</button>`;
    }
}
function bukaRincianUnit(docId) {
    let u = unitUsahaData.find(x => x.docId === docId); if (!u) return;
    filterRincianUnit = { unit: u.nama, pencatat: 'Semua' };
    renderRincianUnit();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRincianUnit')).show();
}
function setFilterRincianUnit(p) { filterRincianUnit.pencatat = p; renderRincianUnit(); }
function dataRincianUnit() {
    let data = riwayatJurnal.filter(i => i.unitUsaha === filterRincianUnit.unit);
    if (filterRincianUnit.pencatat !== 'Semua') data = data.filter(i => pencatatTransaksi(i) === filterRincianUnit.pencatat);
    return data.sort((a, b) => -urutkanTanggalTurun(a, b));
}
function renderRincianUnit() {
    let judul = document.getElementById('rincian-unit-judul'); if (!judul || !filterRincianUnit.unit) return;
    judul.innerHTML = `<i class="fas fa-store me-1 text-warning"></i> Rincian Transaksi - ${escapeHtml(filterRincianUnit.unit)} (Tahun ${new Date().getFullYear()})`;
    document.querySelectorAll('#rincian-unit-filter button').forEach(b => b.classList.toggle('active', b.dataset.pencatat === filterRincianUnit.pencatat));
    let h = hitungRingkasanLive();
    let r = (h.perUnit || []).find(x => x.unit === filterRincianUnit.unit) || { totalPendapatan: 0, totalBeban: 0, laba: 0, kas: 0 };
    let kotak = (label, nilai, warna) => `<div class="col-6 col-md-3"><div class="p-2 rounded-3 border bg-light text-center"><small class="text-muted d-block" style="font-size:0.68rem;">${label}</small><span class="fw-bold ${warna}">${fmtRp(nilai)}</span></div></div>`;
    document.getElementById('rincian-unit-kartu').innerHTML = kotak('TOTAL PENDAPATAN', r.totalPendapatan, 'text-success') + kotak('TOTAL BEBAN (+ PENYUSUTAN)', r.totalBeban, 'text-danger') + kotak('LABA (RUGI) BERSIH', r.laba, r.laba < 0 ? 'text-danger' : 'text-teal') + kotak('KAS UNIT', r.kas, 'text-dark');
    let data = dataRincianUnit();
    let tb = document.getElementById('rincian-unit-tbody');
    if (data.length === 0) { tb.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">Belum ada transaksi pada filter ini.</td></tr>'; return; }
    tb.innerHTML = data.map(i => {
        let akun = getAkunInfo(i.namaKategori), masuk = akun.arus === 'Pemasukan', n = Number(i.nominal) || 0;
        let detail = i.pihak ? `<div class="small text-muted">${masuk ? 'Dari' : 'Kepada'}: ${escapeHtml(i.pihak)}${i.noBukti ? ' &bull; Bukti: ' + escapeHtml(i.noBukti) : ''}</div>` : (i.noBukti ? `<div class="small text-muted">Bukti: ${escapeHtml(i.noBukti)}</div>` : '');
        return `<tr><td>${escapeHtml(formatTanggalIndo(i.tanggal))}</td><td>${badgePencatatHtml(i)}</td><td><div class="fw-bold text-dark">${escapeHtml(i.keterangan || '-')}</div>${detail}</td><td><small class="text-muted fw-bold">${akun.no}</small> <small class="text-muted">${escapeHtml(akun.nama)}</small></td><td class="text-end fw-bold text-success">${masuk ? fmtRp(n) : '-'}</td><td class="text-end fw-bold text-danger">${masuk ? '-' : fmtRp(n)}</td><td class="text-center no-print"><button class="btn btn-sm btn-outline-success p-1 px-2" onclick="cetakKuitansiDariRincian('${i.docId}')" title="Cetak Kuitansi"><i class="fas fa-receipt"></i></button></td></tr>`;
    }).join('');
    let t = rekapArusTransaksi(data);
    tb.innerHTML += `<tr class="fw-bold baris-total"><td colspan="4" class="text-end">TOTAL (${t.jumlah} transaksi)</td><td class="text-end text-success">${fmtRp(t.masuk)}</td><td class="text-end text-danger">${fmtRp(t.keluar)}</td><td class="no-print"></td></tr>`;
}
function tutupModalRincianUnit() {
    let el = document.getElementById('modalRincianUnit');
    let inst = el && bootstrap.Modal.getInstance(el);
    if (inst) inst.hide();
}
// Modal bertumpuk tidak didukung Bootstrap: tutup dulu modal rincian, baru buka pratinjau/kuitansi.
function cetakKuitansiDariRincian(docId) { tutupModalRincianUnit(); setTimeout(() => cetakKuitansi(docId), 350); }
async function cetakRincianUnitPDF() {
    let jsPDFClass = pastikanMesinPdfSiap(); if (!jsPDFClass) return;
    let data = dataRincianUnit();
    if (data.length === 0) { Toast.fire({ icon: 'info', title: 'Belum ada transaksi untuk dicetak.' }); return; }
    tutupModalRincianUnit();
    try {
        await siapkanLogoPDF();
        let namaUnit = filterRincianUnit.unit, tahun = new Date().getFullYear();
        let ketFilter = filterRincianUnit.pencatat === 'Semua' ? 'Semua Transaksi' : 'Dicatat ' + filterRincianUnit.pencatat;
        let judul = 'Rincian Transaksi ' + namaUnit + ' Tahun ' + tahun;
        let doc = new jsPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        let y = tulisKopSuratPDF(doc, judul);
        let d = rekapArusTransaksi(data);
        let body = data.map(i => {
            let akun = getAkunInfo(i.namaKategori), masuk = akun.arus === 'Pemasukan', n = Number(i.nominal) || 0;
            let ket = (i.keterangan || '-') + (i.pihak ? ' (' + (masuk ? 'dari ' : 'kepada ') + i.pihak + ')' : '') + (i.noBukti ? ' [Bukti: ' + i.noBukti + ']' : '');
            return [formatTanggalIndo(i.tanggal), pencatatTransaksi(i), ket, akun.no + ' ' + akun.nama, masuk ? fmtAngka(n) : '-', masuk ? '-' : fmtAngka(n)];
        });
        body.push(['TOTAL', '', data.length + ' transaksi', '', fmtAngka(d.masuk), fmtAngka(d.keluar)]);
        y = gambarSeksiPDF(doc, y, { judul: 'Unit Usaha: ' + namaUnit + ' | Filter: ' + ketFilter, head: [['Tanggal', 'Dicatat Oleh', 'Keterangan', 'Akun', 'Debit (Masuk)', 'Kredit (Keluar)']], body: body, tebal: [body.length - 1], kananCols: [4, 5] }, judul, { fontSize: 8 });
        tambahNomorHalaman(doc);
        tampilkanPreviewPDF(doc, 'Rincian_Transaksi_' + namaUnit.replace(/[^a-zA-Z0-9]+/g, '_') + '_' + tahun + '.pdf', 'Rincian ' + namaUnit);
        catatLog('Cetak Laporan', `Membuka pratinjau PDF rincian transaksi unit ${namaUnit} (${ketFilter}).`);
    } catch (e) { Swal.fire({ icon: 'error', title: 'Gagal Membuat Berkas PDF', text: e.message }); }
}
async function cetakLaporanBendaharaUmumPDF() {
    let jsPDFClass = pastikanMesinPdfSiap(); if (!jsPDFClass) return;
    let data = ambilDataBUTerfilter().sort((a, b) => -urutkanTanggalTurun(a, b));
    Swal.fire({ title: 'Menyiapkan Berkas PDF...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
    try {
        await siapkanLogoPDF();
        let tahun = new Date().getFullYear();
        let judul = 'Laporan Transaksi Bendahara Umum Tahun ' + tahun;
        let doc = new jsPDFClass({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        let y = tulisKopSuratPDF(doc, judul);
        let rekap = susunRekapBUPerUnit(); let tot = rekapArusTransaksi((riwayatJurnal || []).filter(adalahCatatanBU));
        let bodyRekap = rekap.map(r => [namaUnitTampil(r.nama), String(r.jumlah), fmtAngka(r.masuk), fmtAngka(r.keluar)]);
        bodyRekap.push(['TOTAL', String(tot.jumlah), fmtAngka(tot.masuk), fmtAngka(tot.keluar)]);
        y = gambarSeksiPDF(doc, y, { judul: 'Rekapitulasi Transaksi Bendahara Umum per Alokasi Unit (Rp)', head: [['Alokasi Unit', 'Jumlah Transaksi', 'Kas Masuk (Debit)', 'Kas Keluar (Kredit)']], body: bodyRekap, tebal: [bodyRekap.length - 1], kananCols: [1, 2, 3] }, judul, { fontSize: 8.5 });
        let d = rekapArusTransaksi(data);
        let body = data.map(i => {
            let akun = getAkunInfo(i.namaKategori), masuk = akun.arus === 'Pemasukan', n = Number(i.nominal) || 0;
            let ket = (i.keterangan || '-') + (i.pihak ? ' (' + (masuk ? 'dari ' : 'kepada ') + i.pihak + ')' : '') + (i.noBukti ? ' [Bukti: ' + i.noBukti + ']' : '');
            return [formatTanggalIndo(i.tanggal), labelUnitTampil(i.unitUsaha), ket, akun.no + ' ' + akun.nama, masuk ? fmtAngka(n) : '-', masuk ? '-' : fmtAngka(n)];
        });
        body.push(['TOTAL', '', data.length + ' transaksi', '', fmtAngka(d.masuk), fmtAngka(d.keluar)]);
        gambarSeksiPDF(doc, y, { judul: 'Daftar Transaksi Bendahara Umum (sesuai filter yang aktif)', head: [['Tanggal', 'Alokasi Unit', 'Keterangan', 'Akun', 'Debit (Masuk)', 'Kredit (Keluar)']], body: body, tebal: [body.length - 1], kananCols: [4, 5] }, judul, { fontSize: 8 });
        tambahNomorHalaman(doc);
        Swal.close();
        tampilkanPreviewPDF(doc, 'Laporan_Bendahara_Umum_' + tahun + '.pdf', 'Bendahara Umum ' + tahun);
        catatLog('Cetak Laporan', 'Membuka pratinjau PDF Laporan Transaksi Bendahara Umum tahun ' + tahun + '.');
    } catch (e) { Swal.fire({ icon: 'error', title: 'Gagal Membuat Berkas PDF', text: e.message }); }
}
// Ringkasan per pencatat di atas tabel Jurnal Umum (berlaku untuk admin maupun akun unit)
function renderRingkasPencatatJurnal(data) {
    let el = document.getElementById('jurnal-ringkas-pencatat'); if (!el) return;
    let a = rekapArusTransaksi((data || []).filter(i => !adalahCatatanBU(i)));
    let b = rekapArusTransaksi((data || []).filter(adalahCatatanBU));
    let kotak = (ikon, label, d, kelas) => `<div class="col-12 col-md-6"><div class="border rounded-3 p-2 bg-light small"><span class="fw-bold ${kelas}"><i class="fas ${ikon} me-1"></i>${label}</span> <span class="text-muted">(${d.jumlah} transaksi)</span><div>Masuk <strong class="text-success">${fmtRp(d.masuk)}</strong> &bull; Keluar <strong class="text-danger">${fmtRp(d.keluar)}</strong></div></div></div>`;
    el.innerHTML = kotak('fa-store', 'Dicatat oleh Unit Usaha', a, 'text-info') + kotak('fa-landmark', 'Dicatat oleh Bendahara Umum', b, 'text-warning');
}

// =========================================================================
// 7. INISIALISASI APLIKASI SAAT HALAMAN DIMUAT (PERBAIKAN SESI LOGIN)
// =========================================================================
// PERBAIKAN: fungsi injectModals() (lihat bagian atas file) sebelumnya sudah
// didefinisikan tapi TIDAK PERNAH DIPANGGIL di mana pun, sehingga 6 modal
// (Tambah Unit Usaha, Edit Unit, Tambah Akun Akses Unit, Tambah Aset Tetap,
// Setor Modal Desa, Tambah/Edit Anggota Pengurus) tidak pernah ada di DOM
// dan tombolnya selalu gagal saat diklik. Ini juga membuat listener auto-format
// ribuan pada semua input ".input-rupiah" (termasuk input nominal transaksi
// utama) tidak pernah terpasang. Baris ini mengaktifkannya sejak awal.
injectModals();
injectModalsTambahan();
injectModalsBendaharaUmum();
siapkanLogoPDF();
// PERBAIKAN: Sebelumnya, sesi yang tersimpan di sessionStorage (variabel currentUser)
// tidak pernah diterapkan ke tampilan saat halaman dibuka/di-refresh, sehingga layar
// login selalu tampil ulang meski pengguna sudah pernah berhasil masuk. Baris berikut
// memastikan status login/logout langsung sinkron dengan tampilan sejak awal.
inisialisasiSistemAkses();
