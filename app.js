// =====================================================================
// --- 1. INISIALISASI FIREBASE & MODE OFFLINE ---
// =====================================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getFirestore, enableIndexedDbPersistence, collection, addDoc, getDocs, doc, setDoc, deleteDoc, getDoc as fsGetDoc, updateDoc, query, orderBy, onSnapshot, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, sendPasswordResetEmail, setPersistence, browserLocalPersistence, browserSessionPersistence, GoogleAuthProvider, linkWithPopup, signInWithPopup, EmailAuthProvider, reauthenticateWithCredential, updatePassword } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyBpsQLNhyFL-agq2Iwmw2TU42F51LrvkHI", authDomain: "upzis-lazisnu.firebaseapp.com", projectId: "upzis-lazisnu",
    storageBucket: "upzis-lazisnu.firebasestorage.app", messagingSenderId: "1284852623", appId: "1:1284852623:web:a2b24c2e261273c59099fa"
};
/* KEAMANAN: RBAC di browser hanya tampilan. Pasang Firestore Security Rules ini:
rules_version = '2';
service cloud.firestore { match /databases/{db}/documents {
  function me() { return get(/databases/$(db)/documents/users/$(request.auth.uid)).data; }
  function anggota(r) { return request.auth != null && me().aktif == true && me().ranting.lower() in r; }
  function admin(r) { return anggota(r) && me().role == 'bendahara'; }
  match /users/{uid} { allow read: if request.auth.uid == uid; allow create: if request.auth.uid == uid && !('aktif' in request.resource.data); }
  match /{col}/{id} { allow read: if col != 'users' && anggota(['', 'karangdowo']);
    allow write: if !(col in ['users','logs','ranting']) && admin(['', 'karangdowo']); }
  match /logs/{id} { allow create: if anggota(['', 'karangdowo']); }
  match /ranting/{r}/{col}/{id} { allow read: if anggota([r]); allow write: if col != 'logs' && admin([r]); }
  match /ranting/{r}/logs/{id} { allow create: if anggota([r]); }
}}
Setelah dipasang, isi field aktif:true (boolean) di Console pada dokumen users tiap akun yang sah.
PERINGATAN: teleBotToken tersimpan di settings/profile dan terbaca semua anggota ranting. Pakai bot khusus;
bila bocor, cabut lewat @BotFather. Idealnya pengiriman Telegram dipindah ke Cloud Functions. */
const app = initializeApp(firebaseConfig); const db = getFirestore(app); const auth = getAuth(app);
enableIndexedDbPersistence(db).catch(() => console.log('Cache Aktif'));
window.db = db; window.auth = auth; window.fs = { collection, addDoc, getDocs, doc, setDoc, deleteDoc, getDoc: fsGetDoc, updateDoc, query, orderBy, onSnapshot, writeBatch };
window.authServices = { signInWithEmailAndPassword, signOut, onAuthStateChanged, setPersistence, browserLocalPersistence, browserSessionPersistence, createUserWithEmailAndPassword, sendPasswordResetEmail, GoogleAuthProvider, linkWithPopup, signInWithPopup, EmailAuthProvider, reauthenticateWithCredential, updatePassword };

// =====================================================================
// --- 2. GLOBAL STATE & FITUR DATABASE BARU ---
// =====================================================================
let asalRanting = ""; let currentUserRole = 'bendahara'; let isRegisterMode = false; window.activeKontenText = null;
let transactions = []; let dbMustahik = []; let logsData = []; 
let dbInventaris = []; let dbAgenda = []; let dbTodos = []; let dbDonatur = [];
let currentPage = 1; const itemsPerPage = 15; let totalPages = 1; 
let profileSettings = { lembaga: 'UPZIS', periode: '2024-2029', relawan: ['Ana'], logoBase64: 'icon-192.png', teleBotToken: '', teleChatId: '', anggota: [] };

let idleTime = 0; const resetIdle = () => idleTime = 0;
setInterval(() => { if(window.auth.currentUser && ++idleTime >= 15) { showToast("Sesi habis (Idle).", "error"); window.logout(); } }, 60000);
['mousemove','keydown','touchstart','scroll'].forEach(e => window.addEventListener(e, resetIdle));

let _lastErrLog = { msg: '', t: 0 };
window.addEventListener('error', (e) => { const msg = (e && e.message) || 'Error'; const now = Date.now(); if(_lastErrLog.msg === msg && now - _lastErrLog.t < 60000) return; _lastErrLog = { msg, t: now }; catatLog('SYSTEM_ERROR', msg); });
// Pencatat log aktivitas (dipakai di seluruh aplikasi; gagal tulis tidak pernah mengganggu fungsi utama)
async function catatLog(action, detail) {
    try {
        const u = window.auth && window.auth.currentUser; if(!u) return;
        await window.fs.addDoc(getCol("logs"), { time: new Date().toISOString(), user: (asalRanting || u.email || 'Bendahara'), email: u.email || '', action, detail: String(detail || '') });
    } catch(e) {}
}
window.catatLog = catatLog;
function applyRBAC() { document.querySelectorAll('.admin-only').forEach(el => { el.style.display = (currentUserRole === 'bendahara') ? '' : 'none'; }); }

// =====================================================================
// --- 3. UTILITAS DASAR ---
// =====================================================================
function showToast(msg, type='info') {
    let container = document.getElementById('toast-container');
    if(!container) { container = document.createElement('div'); container.id = 'toast-container'; document.body.appendChild(container); }
    const toast = document.createElement('div'); toast.className = `toast toast-${type}`; toast.innerHTML = `<span>${msg}</span>`;
    container.appendChild(toast); setTimeout(() => toast.remove(), 3500);
}
window.showToast = showToast; // dibutuhkan oleh atribut onclick inline (mis. tombol Salin)
const formatRp = num => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(num);
function formatTanggalIndo(d) { return d ? new Date(d).toLocaleDateString('id-ID', {day:'numeric', month:'long', year:'numeric'}) : '-'; }
function getCol(col) { return (!asalRanting || asalRanting.toLowerCase() === "karangdowo") ? window.fs.collection(window.db, col) : window.fs.collection(window.db, "ranting", asalRanting.toLowerCase(), col); }
function getFirestoreDoc(col, id) { return (!asalRanting || asalRanting.toLowerCase() === "karangdowo") ? window.fs.doc(window.db, col, id) : window.fs.doc(window.db, "ranting", asalRanting.toLowerCase(), col, id); }

// SATU sumber perhitungan kas. 120 = Bank->Tunai, 220 = Tunai->Bank, 101 = Saldo Awal (bukan penerimaan).
function hitungPosisiKas(txList, { dari = '', sampai = '' } = {}) {
    const r = { tunai:0, bank:0, saldo:0, saldoAwal:0, masuk:0, keluar:0, inCode:{}, outCode:{}, tfCode:{} };
    txList.forEach(t => {
        const d = t.date || '', amt = Number(t.amount) || 0, masuk = t.type === 'in';
        if(sampai && d > sampai) return;
        const periode = !dari || d >= dari;
        if(t.code === '120' || t.code === '220') {
            const ke = t.code === '120' ? amt : -amt; r.tunai += ke; r.bank -= ke;
            if(periode) r.tfCode[t.code] = (r.tfCode[t.code]||0) + amt;
            return;
        }
        const n = masuk ? amt : -amt;
        if((t.source||'').includes('Bank')) r.bank += n; else r.tunai += n;
        if(!periode) { r.saldoAwal += n; return; }
        const map = masuk ? r.inCode : r.outCode; map[t.code] = (map[t.code]||0) + amt;
        if(masuk && t.code === '101') r.saldoAwal += amt; else if(masuk) r.masuk += amt; else r.keluar += amt;
    });
    r.saldo = r.tunai + r.bank; return r;
}
const rentangBulan = m => ({ dari: `${m}-01`, sampai: `${m}-31` });
// Nominal format Indonesia. Kosong = 0; minus/format salah = NaN.
function parseRupiahInput(v) {
    const s = String(v ?? '').replace(/rp|\s/gi, ''); if(!s) return 0;
    if(!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(s)) return NaN;
    return Math.round(Number(s.replace(/\./g,'').replace(',','.')));
}
function bolehUbah() { if(currentUserRole === 'bendahara') return true; showToast("Hanya Bendahara yang berwenang.", "error"); return false; }
// Hapus latar putih yang tersambung ke tepi gambar (putih di dalam logo tetap utuh)
function removeWhiteBg(ctx, w, h) {
    const im = ctx.getImageData(0,0,w,h), p = im.data, stack = [];
    for(let x=0;x<w;x++) stack.push(x, (h-1)*w+x);
    for(let y=0;y<h;y++) stack.push(y*w, y*w+w-1);
    while(stack.length) {
        const i = stack.pop(), k = i*4;
        if(!p[k+3] || p[k] < 238 || p[k+1] < 238 || p[k+2] < 238) continue;
        p[k+3] = 0; const x = i % w;
        if(x) stack.push(i-1); if(x < w-1) stack.push(i+1); if(i >= w) stack.push(i-w); if(i < w*(h-1)) stack.push(i+w);
    }
    ctx.putImageData(im,0,0);
}

function getDynamicCategories() {
    let inList = [{code:'101', name:'Saldo Awal Kas'}, {code:'120', name:'Pindah Buku Rekening Bank ke Tunai'}, {code:'220', name:'Pindah Tunai ke Rekening'}];
    (profileSettings.relawan||[]).forEach(r => { if(typeof r === 'string') return; inList.push({code:r.kode, name:`Setoran Bulanan dari Relawan ${r.nama}`}); });
    inList.push({code:'199', name:'Penerimaan / Donasi Lainnya'});
    let outList = [
        {code:'201', name:'Santunan Kematian (Duka)'}, {code:'202', name:'Santunan Kesehatan'}, {code:'203', name:'Santunan Pendidikan'},
        {code:'204', name:'Klaim Operasional Ambulan'}, {code:'205', name:'Akomodasi (Transport)'}, {code:'206', name:'Konsumsi (Rapat)'},
        {code:'207', name:'Setoran ke LAZISNU Cabang'}, {code:'208', name:'Santunan Tanggap Bencana'}, {code:'299', name:'Penyaluran Lainnya'}
    ];
    return { in: inList, out: outList };
}

// FITUR: Kelola Relawan/Kolektor (sebelumnya TIDAK ADA form untuk ini sama sekali, sehingga
// dropdown Akun pada Pemasukan tidak pernah menampilkan nama relawan). Kode akun (111-198)
// diberikan secara PERMANEN saat relawan didaftarkan, agar tidak pernah bergeser/berubah
// walau ada relawan lain yang dihapus di kemudian hari - menjaga konsistensi kode dengan
// transaksi historis yang sudah tercatat.
window.tambahRelawan = async function() {
    if(!bolehUbah()) return;
    const input = document.getElementById('input-relawan-nama'); const nama = input.value.trim();
    if(!nama) return showToast("Nama relawan tidak boleh kosong.", "error");
    if(!profileSettings.relawan) profileSettings.relawan = [];
    const usedCodes = profileSettings.relawan.filter(r => typeof r !== 'string').map(r => parseInt(r.kode));
    let nextCode = 111; while(usedCodes.includes(nextCode) && nextCode <= 198) nextCode++;
    if(nextCode > 198) return showToast("Batas maksimal 88 relawan tercapai.", "error");
    profileSettings.relawan.push({ kode: String(nextCode), nama });
    await window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings);
    input.value = ''; showToast(`Relawan "${nama}" ditambahkan dengan kode akun ${nextCode}.`, "success"); catatLog('RELAWAN_TAMBAH', `${nama} (kode ${nextCode})`);
}
window.hapusRelawan = async function(kode) {
    if(!bolehUbah()) return; if(!confirm("Hapus relawan ini? Data transaksi historisnya tetap tersimpan dengan kode akun ini.")) return;
    const rw = (profileSettings.relawan||[]).find(r => typeof r !== 'string' && r.kode === kode);
    profileSettings.relawan = (profileSettings.relawan||[]).filter(r => typeof r === 'string' || r.kode !== kode);
    await window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings);
    showToast("Relawan dihapus.", "success"); catatLog('RELAWAN_HAPUS', rw ? `${rw.nama} (kode ${rw.kode})` : kode);
}
function renderListRelawan() {
    const c = document.getElementById('list-relawan'); if(!c) return;
    const list = (profileSettings.relawan || []).filter(r => typeof r !== 'string');
    c.innerHTML = list.length ? list.map(r => `<div style="display:flex; justify-content:space-between; align-items:center; background:white; padding:10px 14px; border-radius:8px;"><div><span class="badge" style="background:#f1f5f9; color:var(--nu-green-dark); margin-right:8px;">Kode ${escHtml(r.kode)}</span><strong>${escHtml(r.nama)}</strong></div><button class="btn-action admin-only" onclick="window.hapusRelawan('${escHtml(r.kode)}')"><i class="fa-solid fa-trash" style="color:red;"></i></button></div>`).join('') : '<div style="font-size:12px; color:var(--text-muted);">Belum ada relawan terdaftar.</div>';
    applyRBAC();
}

function compressImageBase64(file, callback, logo) {
    const reader = new FileReader(); reader.onload = (e) => { const img = new Image(); img.onload = () => { const canvas = document.createElement('canvas'); let w = img.width, h = img.height; if (w > 300) { h *= 300 / w; w = 300; } canvas.width = w; canvas.height = h; const ctx = canvas.getContext('2d'); ctx.drawImage(img, 0, 0, w, h); if(logo) removeWhiteBg(ctx, canvas.width, canvas.height); callback(canvas.toDataURL(logo ? 'image/png' : 'image/jpeg', 0.8)); }; img.src = e.target.result; }; reader.readAsDataURL(file);
}

// =====================================================================
// --- 4. LOGIKA TRANSAKSI UTAMA, FILTER, & PAGINASI ---
// =====================================================================
window.ubahHalaman = function(arah) { if (arah === -1 && currentPage > 1) currentPage--; else if (arah === 1 && currentPage < totalPages) currentPage++; refreshUI(); }
async function kirimTelegram(jenis, nominal, desc) {
    if(!profileSettings.teleBotToken || !profileSettings.teleChatId) return;
    const pesan = `*MUTASI UPZIS*\n🔹 Tipe: ${jenis}\n🔹 Nominal: ${formatRp(nominal)}\n🔹 Ket: ${desc}`;
    try { await fetch(`https://api.telegram.org/bot${profileSettings.teleBotToken}/sendMessage?chat_id=${profileSettings.teleChatId}&text=${encodeURIComponent(pesan)}`); } catch(e) {}
}
window.simpanTelegram = function() { if(!bolehUbah()) return; profileSettings.teleBotToken = document.getElementById('tg-token').value; profileSettings.teleChatId = document.getElementById('tg-chatid').value; window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings); showToast("Telegram Disimpan", "success"); catatLog('TELEGRAM_SIMPAN', 'Pengaturan bot Telegram diperbarui.'); }

function refreshUI() {
    applyRBAC(); let globalBalance = 0; const kas = hitungPosisiKas(transactions);
    const tbody = document.getElementById('table-body'); if(tbody) tbody.innerHTML = '';
    const cats = getDynamicCategories(), allCats = [...cats.in, ...cats.out];

    const key = (document.getElementById('search-keyword')?.value||'').toLowerCase();
    const st = document.getElementById('filter-start-date')?.value||'', en = document.getElementById('filter-end-date')?.value||'';
    const ft = document.getElementById('filter-type')?.value||'';
    const minNom = parseFloat(document.getElementById('filter-min')?.value) || 0;
    const maxNom = parseFloat(document.getElementById('filter-max')?.value) || Infinity;

    let sortedTrx = [...transactions].sort((a,b) => new Date(a.date)-new Date(b.date) || a.timestamp-b.timestamp).map(t => {
        const amt = Number(t.amount || 0);
        if(t.type==='in' && t.code!=='120' && t.code!=='220') globalBalance += amt;
        if(t.type==='out' && t.code!=='120' && t.code!=='220') globalBalance -= amt;
        return { ...t, currentBalance: globalBalance };
    }).filter(t => {
        const catName = allCats.find(c => c.code === t.code)?.name.toLowerCase() || '';
        const matchK = (t.desc||'').toLowerCase().includes(key) || catName.includes(key);
        return matchK && (!st || t.date >= st) && (!en || t.date <= en) && (!ft || t.type === ft) && (t.amount >= minNom && t.amount <= maxNom);
    });

    totalPages = Math.ceil(sortedTrx.length / itemsPerPage) || 1;
    if(currentPage > totalPages) currentPage = totalPages;
    const paginated = sortedTrx.slice().reverse().slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage);

    if(tbody) {
        paginated.forEach(t => {
            const catName = allCats.find(c => c.code === t.code)?.name || 'Lainnya';
            let act = `<button class="btn-action" title="Kuitansi" onclick="window.openKuitansi('${t.idFirebase}')"><i class="fa-solid fa-receipt"></i></button>`;
            if(t.proof) act += `<button class="btn-action" title="Lihat Bukti" onclick="window.lihatBukti('${t.idFirebase}')"><i class="fa-solid fa-paperclip" style="color:var(--accent-blue);"></i></button>`;
            if(currentUserRole === 'bendahara') { act += `<button class="btn-action admin-only" title="Edit" onclick="window.editTrx('${t.idFirebase}')"><i class="fa-solid fa-pen" style="color:var(--nu-gold-dark);"></i></button>`; act += `<button class="btn-action admin-only" title="Hapus" onclick="window.hapusTrx('${t.idFirebase}')"><i class="fa-solid fa-trash" style="color:red;"></i></button>`; }
            tbody.insertAdjacentHTML('beforeend', `<tr><td>${formatTanggalIndo(t.date)}</td><td>${escHtml(t.source)}</td><td>[${t.code}] ${catName}<br><small>${escHtml(t.desc)}</small></td><td style="color:green;">${t.type==='in'?formatRp(t.amount):'-'}</td><td style="color:red;">${t.type==='out'?formatRp(t.amount):'-'}</td><td style="font-weight:bold;">${formatRp(t.currentBalance)}</td><td>${act}</td></tr>`);
        });
        document.getElementById('page-indicator').innerText = `Hal ${currentPage} dari ${totalPages}`;
    }
    ['sum-tunai','sum-bank','sum-masuk','sum-keluar'].forEach((id,i) => { if(document.getElementById(id)) document.getElementById(id).innerText = formatRp([kas.tunai,kas.bank,kas.masuk,kas.keluar][i]); });
    renderRincianRelawanDashboard();
    renderMonitorPengeluaran();
    renderRingkasanBulanBB();
}

// FITUR: Pastikan SEMUA relawan terdaftar tampil di Dashboard (termasuk yang belum setor bulan ini / Rp 0)
function renderRincianRelawanDashboard() {
    const c = document.getElementById('dash-rincian-relawan'); if(!c) return;
    const relawanList = (profileSettings.relawan || []).filter(r => typeof r !== 'string');
    if(relawanList.length === 0) { c.innerHTML = '<div style="font-size:12px; color:var(--text-muted); grid-column:1/-1;">Belum ada relawan terdaftar. Tambahkan di menu Pengurus.</div>'; return; }
    const currentM = bulanLokal(0);
    c.innerHTML = relawanList.map(r => {
        const total = transactions.filter(t => t.type === 'in' && t.code === r.kode && (t.date||'').slice(0,7) === currentM).reduce((a,t) => a + Number(t.amount||0), 0);
        return `<div class="mini-relawan-card" style="border:1px solid var(--border-color); border-radius:10px; padding:10px 14px;"><div style="font-size:11px; color:var(--text-muted);">${escHtml(r.nama)}</div><div style="font-weight:800; color:${total>0?'#15803d':'#94a3b8'};">${formatRp(total)}</div></div>`;
    }).join('');
}

// FITUR BARU: Monitor Pengeluaran Bulan Ini (Dashboard) - total, perbandingan bulan lalu, rasio terhadap penerimaan, dan rincian per kode akun
function bulanLokal(offset) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + (offset||0));
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
}
function renderMonitorPengeluaran() {
    const c = document.getElementById('dash-monitor-keluar'); if(!c) return;
    const cur = bulanLokal(0), prev = bulanLokal(-1);
    const lbl = document.getElementById('dash-monitor-bulan'); if(lbl) lbl.innerText = formatBulanIndo(cur);
    const names = {}; const cats = getDynamicCategories(); [...cats.in, ...cats.out].forEach(x => names[x.code] = x.name);
    let outCur = 0, outPrev = 0, inCur = 0, byCode = {}, jumlahTrx = 0;
    transactions.forEach(t => {
        const m = (t.date||'').slice(0,7), amt = Number(t.amount||0);
        if(t.code === '120' || t.code === '220') return;
        if(t.type === 'out') {
            if(m === cur) { outCur += amt; jumlahTrx++; byCode[t.code] = (byCode[t.code]||0) + amt; }
            if(m === prev) outPrev += amt;
        }
        if(t.type === 'in' && m === cur && t.code !== '101') inCur += amt;
    });
    const selisih = outCur - outPrev;
    let banding = 'Belum ada pembanding bulan lalu';
    if(outPrev > 0) { const g = (selisih / outPrev) * 100; banding = `${g>=0?'▲ naik':'▼ turun'} ${Math.abs(g).toFixed(1)}% dari bulan lalu`; }
    else if(outCur > 0) banding = 'Bulan lalu tidak ada pengeluaran';
    const rasio = inCur > 0 ? ((outCur / inCur) * 100).toFixed(1) + '%' : '-';
    const rows = Object.keys(byCode).sort((a,b) => byCode[b]-byCode[a]).map(k => {
        const pct = outCur > 0 ? (byCode[k] / outCur) * 100 : 0;
        return `<div style="margin-bottom:10px;"><div style="display:flex; justify-content:space-between; gap:10px; font-size:12px; margin-bottom:4px;"><span>[${k}] ${names[k]||'Lainnya'}</span><strong>${formatRp(byCode[k])} <span style="color:var(--text-muted); font-weight:600;">(${pct.toFixed(1)}%)</span></strong></div><div style="height:8px; background:var(--border-color); border-radius:6px; overflow:hidden;"><div style="height:100%; width:${pct.toFixed(1)}%; background:#ef4444; border-radius:6px;"></div></div></div>`;
    }).join('');
    const box = (judul, isi, sub, warna) => `<div style="border:1px solid var(--border-color); border-radius:12px; padding:12px 14px;"><div style="font-size:11px; color:var(--text-muted);">${judul}</div><div style="font-weight:800; font-size:18px; color:${warna||'inherit'};">${isi}</div><div style="font-size:11px; color:var(--text-muted); margin-top:2px;">${sub}</div></div>`;
    c.innerHTML = `<div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(190px,1fr)); gap:10px; margin-bottom:16px;">`
        + box('Total Pengeluaran Bulan Ini', formatRp(outCur), `${jumlahTrx} transaksi`, '#b91c1c')
        + box('Pengeluaran Bulan Lalu', formatRp(outPrev), banding)
        + box('Rasio terhadap Penerimaan', rasio, `Penerimaan bulan ini ${formatRp(inCur)}`)
        + `</div>` + (rows || '<div style="font-size:12px; color:var(--text-muted);">Belum ada pengeluaran bulan ini.</div>');
}
// FITUR BARU: Ringkasan saldo bulan sebelumnya & saldo akhir bulan pada menu Buku Besar
function renderRingkasanBulanBB() {
    const c = document.getElementById('bb-ringkasan'); if(!c) return;
    const mFilter = document.getElementById('filter-bulan-bb')?.value || (document.getElementById('filter-start-date')?.value||'').slice(0,7);
    const m = mFilter || bulanLokal(0);
    const r = hitungPosisiKas(transactions, rentangBulan(m));
    const sAwal = r.saldoAwal, tIn = r.masuk, tOut = r.keluar, sT = r.tunai, sB = r.bank;
    const box = (judul, isi, sub, warna) => `<div style="flex:1; min-width:150px; background:white; border:1px solid var(--border-color); border-radius:12px; padding:10px 14px;"><div style="font-size:11px; color:var(--text-muted);">${judul}</div><div style="font-weight:800; font-size:16px; color:${warna||'inherit'};">${isi}</div>${sub?`<div style="font-size:11px; color:var(--text-muted);">${sub}</div>`:''}</div>`;
    c.innerHTML = `<div style="width:100%; font-weight:800; font-size:13px; color:var(--nu-green-dark);"><i class="fa-solid fa-scale-balanced"></i> Ringkasan Saldo Bulan ${formatBulanIndo(m)}</div>`
        + box('Saldo Bulan Sebelumnya', formatRp(sAwal), 'Saldo awal bulan')
        + box('Penerimaan (Debit)', formatRp(tIn), '', '#15803d')
        + box('Penyaluran (Kredit)', formatRp(tOut), '', '#b91c1c')
        + box('Saldo Akhir Bulan', formatRp(sT + sB), `Tunai ${formatRp(sT)} | Bank ${formatRp(sB)}`, '#aa8c2c');
}
// FITUR: Bantuan format titik ribuan untuk input nominal (dipakai di beberapa form: Donatur Tetap, Kalkulator Zakat)
window.formatRupiahInput = function(el) {
    let val = el.value.replace(/[^0-9]/g, '');
    el.value = val ? parseInt(val).toLocaleString('id-ID') : '';
    return val ? parseInt(val) : 0;
}
const amtInput = document.getElementById('t-amount');
if(amtInput) amtInput.addEventListener('input', function() {
    let val = this.value.replace(/[^0-9]/g, ''); this.value = val ? parseInt(val).toLocaleString('id-ID') : '';
    this.style.borderColor = (parseInt(val||0) <= 0) ? 'red' : 'var(--nu-gold)';
});

function resetFormTrx() {
    document.getElementById('form-trx').reset(); amtInput.value=''; document.getElementById('t-edit-id').value='';
    document.getElementById('btn-cancel-edit').classList.add('hidden');
    document.getElementById('btn-submit-trx').innerHTML = '<i class="fa-solid fa-check"></i> Rekam Transaksi';
    window.updateCategories();
}
window.cancelEditTrx = function() { resetFormTrx(); }
window.editTrx = function(id) {
    if(currentUserRole !== 'bendahara') return;
    const t = transactions.find(x => x.idFirebase === id); if(!t) return;
    document.getElementById('t-edit-id').value = id;
    document.getElementById('t-type').value = t.type; window.updateCategories();
    document.getElementById('t-category').value = t.code;
    document.getElementById('t-source').value = t.source;
    document.getElementById('t-date').value = t.date;
    document.getElementById('t-desc').value = t.desc;
    amtInput.value = Number(t.amount).toLocaleString('id-ID');
    document.getElementById('btn-cancel-edit').classList.remove('hidden');
    document.getElementById('btn-submit-trx').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Perubahan';
    window.goToTab('v-dashboard');
    document.getElementById('form-trx').scrollIntoView({behavior:'smooth'});
}
window.lihatBukti = function(id) {
    const t = transactions.find(x => x.idFirebase === id); if(!t || !t.proof) return showToast("Tidak ada bukti/nota.", "error");
    const w = window.open('', '_blank'); if(!w) return showToast("Popup diblokir browser.", "error");
    w.document.write(`<title>Bukti Transaksi</title><body style="margin:0;background:#111;display:flex;align-items:center;justify-content:center;height:100vh;"><img src="${escHtml(t.proof)}" style="max-width:100%;max-height:100%;"></body>`);
}

const formTrx = document.getElementById('form-trx');
if(formTrx) formTrx.addEventListener('submit', async e => {
    e.preventDefault(); if(currentUserRole !== 'bendahara') return;
    const editId = document.getElementById('t-edit-id').value;
    const type=document.getElementById('t-type').value, code=document.getElementById('t-category').value, src=document.getElementById('t-source').value;
    const date=document.getElementById('t-date').value, desc=document.getElementById('t-desc').value, amt=parseRupiahInput(amtInput.value);
    if(!amt || amt <= 0) return showToast("Nominal salah!", "error");
    const proofFile = document.getElementById('t-proof').files[0];
    document.getElementById('btn-submit-trx').disabled = true;

    const persist = async (proofB64) => {
        try {
            const payload = { type, source:src, code, date, amount:amt, desc };
            if(proofB64) payload.proof = proofB64;
            if(editId) {
                await window.fs.updateDoc(getFirestoreDoc("transactions", editId), payload);
                showToast("Perubahan disimpan!", "success"); catatLog('TRANSAKSI_UBAH', `${type==='in'?'Pemasukan':'Pengeluaran'} ${formatRp(amt)} [${code}] ${desc}`);
            } else {
                payload.timestamp = Date.now();
                await window.fs.addDoc(getCol("transactions"), payload);
                showToast("Tersimpan!", "success"); catatLog('TRANSAKSI_TAMBAH', `${type==='in'?'Pemasukan':'Pengeluaran'} ${formatRp(amt)} [${code}] ${desc}`); kirimTelegram(type==='in'?'Masuk':'Keluar', amt, desc);
            }
            resetFormTrx();
        } catch(err) { showToast("Gagal menyimpan", "error"); } finally { document.getElementById('btn-submit-trx').disabled = false; }
    };
    if(proofFile) { compressImageBase64(proofFile, persist); } else { persist(editId ? (transactions.find(x=>x.idFirebase===editId)?.proof || null) : null); }
});
window.hapusTrx = async function(id) { if(!bolehUbah()) return; if(confirm("Hapus?")) { const t = transactions.find(x => x.idFirebase === id); await window.fs.deleteDoc(getFirestoreDoc("transactions", id)); showToast("Dihapus", "success"); if(t) catatLog('TRANSAKSI_HAPUS', `${t.type==='in'?'Pemasukan':'Pengeluaran'} ${formatRp(t.amount)} [${t.code}] ${t.desc||''} (${t.date})`); } }

// =====================================================================
// --- 5. RENDER MENU GRAFIK, LAPORAN & KONTEN AUTO 12-JAM ---
// =====================================================================
function renderCharts() {
    if (typeof Chart === 'undefined') return;
    let md = {}; let tIn = 0, tOut = 0; let cOut = {};
    transactions.forEach(t => {
        if (!t || !t.date) return; const m = t.date.slice(0, 7), amt = Number(t.amount || 0);
        if (!md[m]) md[m] = { in: 0, out: 0 };
        if (t.type === 'in' && t.code !== '101' && t.code !== '120' && t.code !== '220') { md[m].in += amt; tIn += amt; } 
        else if (t.type === 'out' && t.code !== '120' && t.code !== '220') { md[m].out += amt; tOut += amt; cOut[t.code] = (cOut[t.code] || 0) + amt; }
    });
    const sm = Object.keys(md).sort(); const lm = sm.map(m => new Date(m.split('-')[0], m.split('-')[1]-1, 1).toLocaleString('id-ID', {month:'short', year:'numeric'}));
    const di = sm.map(m => md[m].in), doOut = sm.map(m => md[m].out);
    
    const c1 = document.getElementById('chartTrenBulanan');
    if(c1) { if(window.mc1) window.mc1.destroy(); window.mc1 = new Chart(c1.getContext('2d'), { type:'line', data:{labels:lm.length?lm:['Kosong'], datasets:[{label:'Masuk', data:di.length?di:[0], borderColor:'#005a2b'}, {label:'Keluar', data:doOut.length?doOut:[0], borderColor:'#ef4444'}]}, options:{responsive:true, maintainAspectRatio:false} }); }
    const c2 = document.getElementById('chartArusKas');
    if(c2) { if(window.mc2) window.mc2.destroy(); window.mc2 = new Chart(c2.getContext('2d'), { type:'bar', data:{labels:['Total'], datasets:[{label:'Masuk', data:[tIn], backgroundColor:'#005a2b'}, {label:'Keluar', data:[tOut], backgroundColor:'#ef4444'}]}, options:{responsive:true, maintainAspectRatio:false} }); }
    const c3 = document.getElementById('chartPenyaluran');
    if(c3) { if(window.mc3) window.mc3.destroy(); window.mc3 = new Chart(c3.getContext('2d'), { type:'doughnut', data:{labels:Object.keys(cOut), datasets:[{data:Object.values(cOut), backgroundColor:['#0284c7','#10b981','#f59e0b','#ec4899','#8b5cf6','#005a2b','#d4af37','#ef4444','#64748b']}]}, options:{responsive:true, maintainAspectRatio:false} }); }
}

window.buildReport = function() {
    let fStr = document.getElementById('filter-month')?.value;
    if(!fStr) { fStr = bulanLokal(0); if(document.getElementById('filter-month')) document.getElementById('filter-month').value = fStr; }
    if(document.getElementById('lap-periode')) document.getElementById('lap-periode').innerText = `Bulan Pelaporan: ${formatBulanIndo(fStr)}`;
    if(document.getElementById('lap-masa-khidmat')) document.getElementById('lap-masa-khidmat').innerText = `Masa Khidmat: ${profileSettings.periode || '-'}`;
    const r = hitungPosisiKas(transactions, rentangBulan(fStr));
    const sIn = { ...r.inCode, ...r.tfCode }, sOut = r.outCode, tIn = r.masuk, tOut = r.keluar, sAw = r.saldoAwal, sT = r.tunai, sB = r.bank;
    const cats = getDynamicCategories();
    const tblMasuk = document.getElementById('lap-tbl-masuk'), tblKeluar = document.getElementById('lap-tbl-keluar');
    if(tblMasuk) { const rows = cats.in.filter(c => c.code !== '101').map(c => `<tr><td style="text-align:center;">${c.code||'-'}</td><td>${c.name||'Tanpa Keterangan'}</td><td style="text-align:right;">${formatRp(sIn[c.code]||0)}</td></tr>`); tblMasuk.innerHTML = rows.join(''); }
    if(tblKeluar) { const rows = cats.out.map(c => `<tr><td style="text-align:center;">${c.code||'-'}</td><td>${c.name||'Tanpa Keterangan'}</td><td style="text-align:right;">${formatRp(sOut[c.code]||0)}</td></tr>`); tblKeluar.innerHTML = rows.join(''); }
    if(document.getElementById('lap-saldo-awal')) document.getElementById('lap-saldo-awal').innerText = formatRp(sAw);
    if(document.getElementById('lap-tot-masuk')) document.getElementById('lap-tot-masuk').innerText = formatRp(tIn); 
    if(document.getElementById('lap-tot-keluar')) document.getElementById('lap-tot-keluar').innerText = `(${formatRp(tOut)})`; 
    if(document.getElementById('lap-saldo-tunai')) document.getElementById('lap-saldo-tunai').innerText = formatRp(sT);
    if(document.getElementById('lap-saldo-bank')) document.getElementById('lap-saldo-bank').innerText = formatRp(sB);
    if(document.getElementById('lap-saldo-akhir')) document.getElementById('lap-saldo-akhir').innerText = formatRp(sT+sB);
    const now = new Date();
    if(document.getElementById('lap-tgl-cetak')) document.getElementById('lap-tgl-cetak').innerText = formatTanggalIndo(hariIniISO()) + ' ' + now.toLocaleTimeString('id-ID');
    if(document.getElementById('lap-tgl-ttd')) document.getElementById('lap-tgl-ttd').innerText = formatTanggalIndo(hariIniISO());
    if(document.getElementById('lap-footer-credit')) document.getElementById('lap-footer-credit').innerText = `Sistem Keuangan Terpadu ${profileSettings.lembaga || 'UPZIS'} © ${now.getFullYear()} | Dibuat dan Dikelola oleh Muhamad Efendhi, S. Ak`;
}
function formatBulanIndo(yyyyMm) {
    const [y,m] = yyyyMm.split('-'); const bulan = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
    return `${bulan[parseInt(m)-1]} ${y}`;
}


// SOSIALISASI: KONTEN OTOMATIS 6 JAM + STUDIO VIDEO ANIMASI PROFESIONAL
// Video terdiri dari 5 adegan sinematik (pembuka, judul, dalil, transparansi data nyata, penutup) dengan
// latar pola geometris Islami, partikel cahaya, bingkai emas, kaligrafi Arab, narasi suara (Web Speech),
// dan musik latar ambient bernuansa timur-tengah (dibangkitkan langsung oleh WebAudio, tanpa file luar).
const KONTEN_TEMPLATES = [
    { judul: "Pahala Berlipat", teks: "Perumpamaan orang yang menginfakkan hartanya di jalan Allah seperti sebutir biji... (Al-Baqarah: 261)", arab: "مَثَلُ الَّذِينَ يُنْفِقُونَ أَمْوَالَهُمْ فِي سَبِيلِ اللَّهِ كَمَثَلِ حَبَّةٍ أَنْبَتَتْ سَبْعَ سَنَابِلَ" },
    { judul: "Pembersih Harta", teks: "Ambillah zakat dari sebagian harta mereka, dengan zakat itu kamu membersihkan mereka... (At-Taubah: 103)", arab: "خُذْ مِنْ أَمْوَالِهِمْ صَدَقَةً تُطَهِّرُهُمْ وَتُزَكِّيهِمْ بِهَا" },
    { judul: "Tolak Bala", teks: "Bersegeralah bersedekah, sebab bala bencana tidak pernah bisa mendahului sedekah. (HR. Thabrani)" },
    { judul: "Sedekah Subuh", teks: "Tiada pagi hari melainkan dua malaikat turun untuk mendoakan orang yang bersedekah... (Muttafaqun Alaih)" },
    { judul: "Tidak Mengurangi Harta", teks: "Sedekah tidak akan mengurangi harta. (HR. Muslim)", arab: "مَا نَقَصَتْ صَدَقَةٌ مِنْ مَالٍ" },
    { judul: "Naungan di Hari Kiamat", teks: "Setiap orang berada dalam naungan sedekahnya hingga diputuskan perkara di antara manusia. (HR. Ahmad)" },
    { judul: "Zakat Penyempurna Iman", teks: "Dan dirikanlah salat, tunaikanlah zakat, dan rukuklah beserta orang-orang yang rukuk. (Al-Baqarah: 43)", arab: "وَأَقِيمُوا الصَّلَاةَ وَآتُوا الزَّكَاةَ وَارْكَعُوا مَعَ الرَّاكِعِينَ" },
    { judul: "Delapan Golongan Mustahik", teks: "Sesungguhnya zakat itu untuk fakir miskin, amil, muallaf, riqab, gharim, fisabilillah, dan ibnu sabil. (At-Taubah: 60)", arab: "إِنَّمَا الصَّدَقَاتُ لِلْفُقَرَاءِ وَالْمَسَاكِينِ وَالْعَامِلِينَ عَلَيْهَا وَالْمُؤَلَّفَةِ قُلُوبُهُمْ وَفِي الرِّقَابِ وَالْغَارِمِينَ وَفِي سَبِيلِ اللَّهِ وَابْنِ السَّبِيلِ" },
    { judul: "Tangan di Atas Lebih Baik", teks: "Tangan yang di atas lebih baik daripada tangan yang di bawah. (HR. Bukhari)", arab: "الْيَدُ الْعُلْيَا خَيْرٌ مِنَ الْيَدِ السُّفْلَى" },
    { judul: "Sedekah Sembunyi", teks: "Sedekah yang paling utama adalah sedekah yang dirahasiakan kepada orang fakir. (HR. Ahmad)" },
    { judul: "Amalan Tak Terputus", teks: "Apabila manusia meninggal dunia, terputuslah amalnya kecuali tiga perkara, salah satunya sedekah jariyah. (HR. Muslim)", arab: "إِذَا مَاتَ الْإِنْسَانُ انْقَطَعَ عَنْهُ عَمَلُهُ إِلَّا مِنْ ثَلَاثَةٍ: إِلَّا مِنْ صَدَقَةٍ جَارِيَةٍ" },
    { judul: "Menutup Pintu Keburukan", teks: "Sedekah dapat memadamkan kesalahan sebagaimana air memadamkan api. (HR. Tirmidzi)" },
    { judul: "Balasan Berlipat Ganda", teks: "Barang siapa membawa amal kebaikan, maka baginya sepuluh kali lipat amalnya. (Al-An'am: 160)", arab: "مَنْ جَاءَ بِالْحَسَنَةِ فَلَهُ عَشْرُ أَمْثَالِهَا" },
    { judul: "Infak di Waktu Lapang dan Sempit", teks: "Orang-orang yang menginfakkan hartanya baik di waktu lapang maupun sempit. (Ali Imran: 134)", arab: "الَّذِينَ يُنْفِقُونَ فِي السَّرَّاءِ وَالضَّرَّاءِ" },
    { judul: "Menyambung Silaturahmi", teks: "Sedekah kepada orang miskin bernilai sedekah, dan kepada kerabat bernilai sedekah dan silaturahmi. (HR. Nasa'i & Tirmidzi)" },
    { judul: "Doa Malaikat untuk Dermawan", teks: "Ya Allah, berilah ganti bagi orang yang berinfak. (HR. Bukhari & Muslim)" }
];

// ---------- Utilitas teks & angka ----------
function terbilang(n) {
    n = Math.floor(Math.abs(Number(n) || 0)); if(n === 0) return 'nol';
    const sat = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
    const f = x => {
        if(x < 12) return sat[x]; if(x < 20) return sat[x-10] + ' belas';
        if(x < 100) return sat[Math.floor(x/10)] + ' puluh' + (x%10 ? ' ' + sat[x%10] : '');
        if(x < 200) return 'seratus' + (x-100 ? ' ' + f(x-100) : '');
        if(x < 1000) return sat[Math.floor(x/100)] + ' ratus' + (x%100 ? ' ' + f(x%100) : '');
        if(x < 2000) return 'seribu' + (x-1000 ? ' ' + f(x-1000) : '');
        if(x < 1e6) return f(Math.floor(x/1e3)) + ' ribu' + (x%1e3 ? ' ' + f(x%1e3) : '');
        if(x < 1e9) return f(Math.floor(x/1e6)) + ' juta' + (x%1e6 ? ' ' + f(x%1e6) : '');
        if(x < 1e12) return f(Math.floor(x/1e9)) + ' miliar' + (x%1e9 ? ' ' + f(x%1e9) : '');
        return f(Math.floor(x/1e12)) + ' triliun' + (x%1e12 ? ' ' + f(x%1e12) : '');
    };
    return f(n);
}
function bersihkanUntukSuara(teks) {
    let s = String(teks || '');
    s = s.replace(/\(\s*([A-Za-z'’\- ]+?)\s*:\s*(\d+)\s*\)/g, (m, sur, ay) => `. Surat ${sur}, ayat ${ay}.`);
    s = s.replace(/\(\s*HR\.?\s*([^)]+)\)/gi, (m, rw) => `. Hadits riwayat ${rw.replace(/&/g, 'dan')}.`);
    s = s.replace(/\(([^)]+)\)/g, '. $1.').replace(/&/g, ' dan ').replace(/\.{2,}|…/g, ',').replace(/\s+/g, ' ').replace(/\s+([.,])/g, '$1');
    return s.trim();
}
function pisahRujukan(teks) {
    const m = /\s*\(([^)]+)\)\s*$/.exec(teks || '');
    return m ? { isi: teks.slice(0, m.index).trim(), rujukan: m[1].trim() } : { isi: (teks || '').trim(), rujukan: '' };
}
function ringkasanTransparansi() {
    const cur = bulanLokal(0), r = hitungPosisiKas(transactions, rentangBulan(cur));
    return { bulan: cur, masuk: r.masuk, keluar: r.keluar, saldo: hitungPosisiKas(transactions).saldo };
}
const klem = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = x => 1 - Math.pow(1 - klem(x), 3);
function hexA(hex, a) { const h = hex.replace('#', ''), n = parseInt(h, 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${klem(a)})`; }

// ---------- Konfigurasi studio ----------
const STUDIO_TEMA = {
    nu:    { id:'nu',    bg1:'#012a14', bg2:'#00662f', gold:'#d4af37', goldSoft:'#f3dc8a', text:'#ffffff', muted:'#cfe8d8' },
    royal: { id:'royal', bg1:'#1b1306', bg2:'#4a3208', gold:'#f2c85b', goldSoft:'#ffe6a3', text:'#fff8e6', muted:'#e8d7a8' },
    malam: { id:'malam', bg1:'#050f26', bg2:'#0e3270', gold:'#e8c872', goldSoft:'#fbe7ab', text:'#f1f6ff', muted:'#b9c9ea' }
};
const STUDIO_UKURAN = { '1:1': [800, 800], '9:16': [540, 960], '16:9': [960, 540] };
const FAM_ARAB = '"Amiri", "Noto Naskh Arabic", "Scheherazade New", "Traditional Arabic", serif';
const FAM_JUDUL = '"Cinzel", "Times New Roman", serif';
const FAM_ISI = '"Plus Jakarta Sans", sans-serif';
const STUDIO = {
    ratio: '1:1', tema: 'nu', idx: 0, playing: false, paused: false, recording: false, leaving: false, rekamBatal: false,
    scenes: [], tStart: 0, tLeave: 0, t0: 0, tPause: 0, raf: 0, speechToken: 0, liveNarasi: false, audio: null, recorder: null, chunks: [],
    patternCache: {}, particles: null, logo: null, fontSiap: null, durTotal: 1,
    opsi: { narasi: true, musik: true, transparansi: true, volume: 0.6, rate: 0.85, voiceURI: '' }
};

// ---------- Primitif gambar ----------
function studioFont(size, weight, fam) { return `${weight || '400'} ${Math.round(size)}px ${fam || FAM_ISI}`; }
function bungkusTeks(g, teks, maxW) {
    const kata = String(teks).split(/\s+/).filter(Boolean), baris = []; let cur = '';
    kata.forEach(k => { const uji = cur ? cur + ' ' + k : k; if(g.measureText(uji).width > maxW && cur) { baris.push(cur); cur = k; } else cur = uji; });
    if(cur) baris.push(cur); return baris;
}
function pasKanTeks(g, teks, o) {
    let size = o.size; const min = o.min || 12;
    for(; size >= min; size -= 2) { g.font = studioFont(size, o.weight, o.fam); const b = bungkusTeks(g, teks, o.maxW); if(b.length * size * (o.lh || 1.35) <= o.maxH) return { size, baris: b }; }
    g.font = studioFont(min, o.weight, o.fam); return { size: min, baris: bungkusTeks(g, teks, o.maxW) };
}
function tulis(g, teks, x, y, o) {
    g.save(); g.font = studioFont(o.size, o.weight, o.fam); g.fillStyle = o.color; g.textAlign = o.align || 'center'; g.textBaseline = 'middle';
    g.globalAlpha *= (o.alpha == null ? 1 : klem(o.alpha)); if(o.rtl) g.direction = 'rtl';
    if(o.ls && 'letterSpacing' in g) g.letterSpacing = o.ls + 'px';
    if(o.shadow) { g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = o.shadow; }
    g.fillText(teks, x, y); g.restore();
}
// Tulis blok teks bungkus-otomatis; p = progres munculnya baris (0..1). Mengembalikan y bawah blok.
function tulisBlok(g, teks, cx, yAtas, o) {
    const fit = pasKanTeks(g, teks, o), lh = o.lh || 1.35;
    fit.baris.forEach((b, i) => {
        const a = o.p == null ? 1 : easeOut(o.p * fit.baris.length - i + 0.25);
        tulis(g, b, cx, yAtas + i * fit.size * lh + fit.size * lh / 2 + (1 - a) * 10, { ...o, size: fit.size, alpha: (o.alpha == null ? 1 : o.alpha) * a });
    });
    return yAtas + fit.baris.length * fit.size * lh;
}
function bintangSegi(g, cx, cy, ro, ri, n) {
    g.beginPath();
    for(let i = 0; i < n * 2; i++) { const r = i % 2 ? ri : ro, a = i * Math.PI / n - Math.PI / 2, x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.closePath();
}
function hilalBintang(g, cx, cy, r, th, alpha) {
    g.save(); g.globalAlpha *= klem(alpha); g.fillStyle = th.gold;
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.beginPath(); g.rect(cx - r * 2, cy - r * 2, r * 4, r * 4); g.moveTo(cx + r * 0.42 + r * 0.82, cy - r * 0.05); g.arc(cx + r * 0.42, cy - r * 0.05, r * 0.82, 0, Math.PI * 2); g.clip('evenodd');
    g.fillRect(cx - r, cy - r, r * 2, r * 2); g.restore();
    bintangSegi(g, cx + r * 0.9, cy - r * 0.45, r * 0.3, r * 0.12, 5); g.fill(); g.restore();
}
function pemisah(g, cx, y, lebar, th, S, p) {
    const w = lebar * easeOut(p); if(w <= 0) return;
    g.save(); g.strokeStyle = th.gold; g.lineWidth = 2 * S; g.beginPath(); g.moveTo(cx - w / 2, y); g.lineTo(cx - 14 * S, y); g.moveTo(cx + 14 * S, y); g.lineTo(cx + w / 2, y); g.stroke();
    g.fillStyle = th.gold; g.translate(cx, y); g.rotate(Math.PI / 4); g.fillRect(-6 * S, -6 * S, 12 * S, 12 * S); g.restore();
}
function polaTile(th) {
    if(STUDIO.patternCache[th.id]) return STUDIO.patternCache[th.id];
    const size = 160, c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
    g.strokeStyle = th.gold; g.lineWidth = 1.3; g.globalAlpha = 0.2; const cx = size / 2, cy = size / 2, r = size * 0.34;
    for(let k = 0; k < 2; k++) { g.beginPath(); for(let i = 0; i < 4; i++) { const a = Math.PI / 4 + i * Math.PI / 2 + (k ? Math.PI / 4 : 0), x = cx + r * Math.cos(a), y = cy + r * Math.sin(a); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.stroke(); }
    g.beginPath(); g.arc(cx, cy, r * 0.52, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(cx, cy, r * 0.18, 0, Math.PI * 2); g.stroke();
    [[0, 0], [size, 0], [0, size], [size, size]].forEach(([x, y]) => { g.beginPath(); g.moveTo(x, y - 18); g.lineTo(x + 18, y); g.lineTo(x, y + 18); g.lineTo(x - 18, y); g.closePath(); g.stroke(); });
    return STUDIO.patternCache[th.id] = c;
}
function gambarLatar(g, W, H, t, th) {
    const S = Math.min(W, H) / 720;
    g.globalAlpha = 1; const gr = g.createLinearGradient(0, 0, W * 0.4, H); gr.addColorStop(0, th.bg2); gr.addColorStop(1, th.bg1); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const pat = g.createPattern(polaTile(th), 'repeat');
    if(pat) { g.save(); g.scale(S, S); g.translate(-((t * 0.012) % 160), -((t * 0.007) % 160)); g.fillStyle = pat; g.fillRect(-320, -320, W / S + 640, H / S + 640); g.restore(); }
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.78); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.58)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
    const gl = g.createRadialGradient(W / 2, H * 0.3, 0, W / 2, H * 0.3, H * 0.62); gl.addColorStop(0, hexA(th.gold, 0.2 + 0.05 * Math.sin(t / 1400))); gl.addColorStop(1, hexA(th.gold, 0)); g.fillStyle = gl; g.fillRect(0, 0, W, H);
    if(!STUDIO.particles) { let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; STUDIO.particles = Array.from({ length: 44 }, () => ({ x: rnd(), y: rnd(), r: 1 + rnd() * 2.6, v: 0.012 + rnd() * 0.03, ph: rnd() * 6.28 })); }
    STUDIO.particles.forEach(p => { const x = p.x * W + Math.sin(t / 2200 + p.ph) * 12 * S, y = (((p.y * H - t * p.v * S) % H) + H) % H; g.globalAlpha = 0.25 + 0.35 * Math.abs(Math.sin(t / 900 + p.ph)); g.fillStyle = th.goldSoft; g.beginPath(); g.arc(x, y, p.r * S, 0, Math.PI * 2); g.fill(); });
    g.globalAlpha = 1;
    g.save(); g.strokeStyle = th.gold; g.lineWidth = 3 * S; g.globalAlpha = 0.9; g.strokeRect(24 * S, 24 * S, W - 48 * S, H - 48 * S);
    g.lineWidth = 1 * S; g.globalAlpha = 0.55; g.strokeRect(36 * S, 36 * S, W - 72 * S, H - 72 * S); g.globalAlpha = 1; g.fillStyle = th.gold;
    [[36 * S, 36 * S], [W - 36 * S, 36 * S], [36 * S, H - 36 * S], [W - 36 * S, H - 36 * S]].forEach(([x, y]) => { bintangSegi(g, x, y, 13 * S, 6 * S, 8); g.fill(); });
    g.restore();
}

// ---------- Adegan ----------
function perkirakanDurasi(segs) {
    const huruf = segs.reduce((a, s) => a + (s.arab ? 0 : s.t.length), 0);
    return huruf / (13 * STUDIO.opsi.rate) * 1000 + 1400;
}
function susunScenes() {
    const lembaga = profileSettings.lembaga || 'UPZIS';
    const k = window.activeKontenText || KONTEN_TEMPLATES[0];
    const lembagaSuara = lembaga.replace(/UPZIS/gi, 'U P Z I S');
    const { isi, rujukan } = pisahRujukan(k.teks);
    const bismillahAr = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ';
    const rin = ringkasanTransparansi(), adaData = STUDIO.opsi.transparansi && transactions.length > 0;
    const namaBulan = formatBulanIndo(rin.bulan);
    const sc = [];

    sc.push({ key: 'pembuka', label: 'Pembuka', min: 5600,
        narasi: [{ arab: true, t: bismillahAr }, { t: 'Bismillahirrahmanirrahim.', skipBila: 'arab' }, { t: `Assalamu'alaikum warahmatullahi wabarakatuh. Sahabat dermawan, bersama ${lembagaSuara}.` }],
        draw(g, W, H, p, t, th) {
            const S = Math.min(W, H) / 720, cx = W / 2, r = 92 * S, yL = H * 0.27, a = easeOut(p * 3);
            g.save(); g.globalAlpha *= a; g.translate(cx, yL); const sk = 0.72 + 0.28 * a; g.scale(sk, sk);
            g.beginPath(); g.arc(0, 0, r + 10 * S, 0, Math.PI * 2); g.fillStyle = th.gold; g.fill();
            g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill(); g.clip();
            if(STUDIO.logo && STUDIO.logo.complete && STUDIO.logo.naturalWidth) g.drawImage(STUDIO.logo, -r * 0.94, -r * 0.94, r * 1.88, r * 1.88);
            g.restore();
            tulis(g, bismillahAr, cx, H * 0.505, { size: 54 * S, fam: FAM_ARAB, weight: '700', color: th.goldSoft, rtl: true, alpha: easeOut((p - 0.12) * 3.5), shadow: 10 });
            pemisah(g, cx, H * 0.585, W * 0.5, th, S, (p - 0.2) * 3);
            tulisBlok(g, "Assalamu'alaikum Warahmatullahi Wabarakatuh", cx, H * 0.61, { maxW: W * 0.78, maxH: 90 * S, size: 26 * S, min: 14, fam: FAM_JUDUL, weight: '700', color: th.text, p: (p - 0.3) * 2.2 });
            tulisBlok(g, lembaga.toUpperCase(), cx, H * 0.745, { maxW: W * 0.78, maxH: 90 * S, size: 32 * S, min: 16, fam: FAM_JUDUL, weight: '800', color: th.gold, p: (p - 0.45) * 2.2, shadow: 8 });
            tulis(g, 'ZAKAT  •  INFAK  •  SEDEKAH', cx, H * 0.865, { size: 15 * S, weight: '700', color: th.muted, ls: 4 * S, alpha: easeOut((p - 0.6) * 3) });
        } });

    sc.push({ key: 'judul', label: 'Hikmah', min: 5200,
        narasi: [{ t: k.judul + '.' }, ...(k.arab ? [{ arab: true, t: k.arab }] : [])],
        draw(g, W, H, p, t, th) {
            const S = Math.min(W, H) / 720, cx = W / 2;
            hilalBintang(g, cx, H * 0.2, 46 * S, th, easeOut(p * 2.5));
            tulis(g, 'HIKMAH ZAKAT • INFAK • SEDEKAH', cx, H * 0.33, { size: 14 * S, weight: '700', color: th.muted, ls: 4 * S, alpha: easeOut((p - 0.05) * 3) });
            tulisBlok(g, k.judul.toUpperCase(), cx, H * 0.38, { maxW: W * 0.8, maxH: 190 * S, size: 58 * S, min: 22, fam: FAM_JUDUL, weight: '800', color: th.gold, lh: 1.2, p: (p - 0.1) * 2, shadow: 14 });
            pemisah(g, cx, H * 0.62, W * 0.55, th, S, (p - 0.3) * 3);
            if(k.arab) tulisBlok(g, k.arab, cx, H * 0.655, { maxW: W * 0.78, maxH: 190 * S, size: 44 * S, min: 20, fam: FAM_ARAB, weight: '700', color: th.goldSoft, rtl: true, lh: 1.55, p: (p - 0.35) * 2, alpha: 1 });
        } });

    sc.push({ key: 'dalil', label: 'Dalil', min: Math.max(7000, isi.split(/\s+/).length * 430 + 2500),
        narasi: [{ t: bersihkanUntukSuara(k.teks) }],
        draw(g, W, H, p, t, th) {
            const S = Math.min(W, H) / 720, cx = W / 2, px = W * 0.1, py = H * 0.17, pw = W * 0.8, ph = H * 0.66, a = easeOut(p * 4);
            g.save(); g.globalAlpha *= a; g.fillStyle = 'rgba(0,0,0,0.32)'; g.strokeStyle = th.gold; g.lineWidth = 2 * S;
            g.beginPath(); g.roundRect ? g.roundRect(px, py, pw, ph, 22 * S) : g.rect(px, py, pw, ph); g.fill(); g.stroke(); g.restore();
            tulis(g, 'D A L I L', cx, py + 34 * S, { size: 14 * S, weight: '800', color: th.gold, alpha: a });
            let y = py + 62 * S;
            if(k.arab) y = tulisBlok(g, k.arab, cx, y, { maxW: pw * 0.88, maxH: ph * 0.3, size: 34 * S, min: 18, fam: FAM_ARAB, weight: '700', color: th.goldSoft, rtl: true, lh: 1.5, p: (p - 0.05) * 2.4 }) + 10 * S;
            if(k.arab) pemisah(g, cx, y, pw * 0.5, th, S, (p - 0.25) * 3), y += 18 * S;
            const sisa = py + ph - y - (rujukan ? 64 * S : 30 * S);
            tulisBlok(g, '“' + isi + '”', cx, y, { maxW: pw * 0.84, maxH: Math.max(sisa, 60 * S), size: 32 * S, min: 14, weight: '600', color: th.text, lh: 1.45, p: (p - 0.2) * 1.6 });
            if(rujukan) tulis(g, '— ' + rujukan, cx, py + ph - 32 * S, { size: 18 * S, weight: '800', color: th.gold, alpha: easeOut((p - 0.7) * 3.5) });
        } });

    if(adaData) {
        const kalimat = `Alhamdulillah, pada bulan ${namaBulan}, dana yang diterima sebesar ${terbilang(rin.masuk)} rupiah, dan yang disalurkan sebesar ${terbilang(rin.keluar)} rupiah. Saldo kas saat ini ${terbilang(Math.max(rin.saldo, 0))} rupiah. Seluruhnya kami laporkan secara terbuka dan amanah.`;
        sc.push({ key: 'transparansi', label: 'Transparansi', min: 7500, narasi: [{ t: kalimat }],
            draw(g, W, H, p, t, th) {
                const S = Math.min(W, H) / 720, cx = W / 2, e = easeOut(p * 1.5);
                tulis(g, 'LAPORAN TRANSPARANSI', cx, H * 0.2, { size: 16 * S, weight: '800', color: th.muted, ls: 5 * S, alpha: easeOut(p * 4) });
                tulisBlok(g, namaBulan.toUpperCase(), cx, H * 0.235, { maxW: W * 0.8, maxH: 80 * S, size: 40 * S, min: 18, fam: FAM_JUDUL, weight: '800', color: th.gold, p: p * 3 });
                pemisah(g, cx, H * 0.34, W * 0.5, th, S, (p - 0.1) * 3);
                const baris = [['Penerimaan ZIS', rin.masuk, '#7bd88f'], ['Penyaluran', rin.keluar, '#fb9aa5'], ['Saldo Kas Tersedia', rin.saldo, th.gold]];
                const maks = Math.max(rin.masuk, rin.keluar, Math.abs(rin.saldo), 1), bx = W * 0.14, bw = W * 0.72;
                baris.forEach(([lab, val, warna], i) => {
                    const y = H * (0.42 + i * 0.17), a = easeOut((p - 0.15 - i * 0.12) * 3);
                    g.save(); g.globalAlpha *= a; g.fillStyle = 'rgba(0,0,0,0.32)'; g.strokeStyle = hexA(th.gold, 0.5); g.lineWidth = 1.5 * S;
                    g.beginPath(); g.roundRect ? g.roundRect(bx, y - 36 * S, bw, 78 * S, 14 * S) : g.rect(bx, y - 36 * S, bw, 78 * S); g.fill(); g.stroke(); g.restore();
                    tulis(g, lab, bx + 22 * S, y - 12 * S, { size: 15 * S, weight: '700', color: th.muted, align: 'left', alpha: a });
                    tulis(g, formatRp(Math.round(val * e)), bx + bw - 22 * S, y - 12 * S, { size: 26 * S, weight: '800', color: warna, align: 'right', alpha: a });
                    g.save(); g.globalAlpha *= a; g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(bx + 22 * S, y + 18 * S, bw - 44 * S, 8 * S);
                    g.fillStyle = warna; g.fillRect(bx + 22 * S, y + 18 * S, (bw - 44 * S) * klem(Math.abs(val) / maks) * e, 8 * S); g.restore();
                });
                tulis(g, 'Terbuka  •  Amanah  •  Akuntabel', cx, H * 0.92, { size: 14 * S, weight: '700', color: th.muted, ls: 3 * S, alpha: easeOut((p - 0.7) * 3) });
            } });
    }

    sc.push({ key: 'penutup', label: 'Ajakan', min: 8200,
        narasi: [{ t: `Mari tunaikan zakat, infak, dan sedekah Anda melalui ${lembagaSuara}.` }, { t: "Semoga Allah subhanahu wa ta'ala menerima amal ibadah kita, serta memberkahi harta dan keluarga Anda. Aamiin ya rabbal 'alamin." }, { arab: true, t: 'جَزَاكُمُ اللَّهُ خَيْرًا' }, { t: "Wassalamu'alaikum warahmatullahi wabarakatuh." }],
        draw(g, W, H, p, t, th) {
            const S = Math.min(W, H) / 720, cx = W / 2, r = 40 * S;
            hilalBintang(g, cx, H * 0.17, 34 * S, th, easeOut(p * 3));
            tulisBlok(g, 'MARI BERBAGI KEBAIKAN', cx, H * 0.26, { maxW: W * 0.8, maxH: 130 * S, size: 46 * S, min: 20, fam: FAM_JUDUL, weight: '800', color: th.gold, lh: 1.2, p: p * 3, shadow: 12 });
            tulisBlok(g, 'Tunaikan Zakat, Infak & Sedekah Anda', cx, H * 0.43, { maxW: W * 0.78, maxH: 80 * S, size: 26 * S, min: 14, weight: '700', color: th.text, p: (p - 0.1) * 3 });
            pemisah(g, cx, H * 0.535, W * 0.5, th, S, (p - 0.15) * 3);
            tulis(g, 'جَزَاكُمُ اللَّهُ خَيْرًا', cx, H * 0.62, { size: 46 * S, fam: FAM_ARAB, weight: '700', color: th.goldSoft, rtl: true, alpha: easeOut((p - 0.25) * 3), shadow: 10 });
            g.save(); g.globalAlpha *= easeOut((p - 0.35) * 3); g.translate(cx, H * 0.745); g.beginPath(); g.arc(0, 0, r + 5 * S, 0, Math.PI * 2); g.fillStyle = th.gold; g.fill(); g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.clip();
            if(STUDIO.logo && STUDIO.logo.complete && STUDIO.logo.naturalWidth) g.drawImage(STUDIO.logo, -r * 0.94, -r * 0.94, r * 1.88, r * 1.88); g.restore();
            tulisBlok(g, lembaga.toUpperCase(), cx, H * 0.8, { maxW: W * 0.78, maxH: 70 * S, size: 24 * S, min: 12, fam: FAM_JUDUL, weight: '800', color: th.text, p: (p - 0.4) * 3 });
            tulis(g, "Wassalamu'alaikum Warahmatullahi Wabarakatuh", cx, H * 0.9, { size: 13 * S, weight: '600', color: th.muted, alpha: easeOut((p - 0.6) * 3) });
        } });

    sc.forEach(s => { s.dur = Math.max(s.min, perkirakanDurasi(s.narasi)); });
    STUDIO.durTotal = sc.reduce((a, s) => a + s.dur + 950, 0);
    return sc;
}

// ---------- Suara narasi (Web Speech) ----------
function daftarSuaraSistem() { try { return window.speechSynthesis ? speechSynthesis.getVoices() || [] : []; } catch(e) { return []; } }
function skorSuara(v) { const n = (v.name || '').toLowerCase(); return (/natural|online|neural/.test(n) ? 3 : 0) + (/google/.test(n) ? 2 : 0) + (/ardi|andika|gadis/.test(n) ? 1 : 0); }
function pilihSuara(bhs) {
    const list = daftarSuaraSistem();
    if(bhs === 'ar') return list.find(v => /^ar/i.test(v.lang)) || null;
    if(STUDIO.opsi.voiceURI) { const v = list.find(x => x.voiceURI === STUDIO.opsi.voiceURI); if(v) return v; }
    const cand = list.filter(v => /^id[-_]/i.test(v.lang) || /indonesia/i.test(v.name)).sort((a, b) => skorSuara(b) - skorSuara(a));
    return cand[0] || list.find(v => /^ms[-_]/i.test(v.lang)) || null;
}
function isiDaftarSuara() {
    const sel = document.getElementById('studio-voice'); if(!sel) return;
    const list = daftarSuaraSistem().filter(v => /^(id|ms)[-_]/i.test(v.lang) || /indonesia|malay/i.test(v.name));
    const cur = STUDIO.opsi.voiceURI;
    sel.innerHTML = '<option value="">Otomatis (suara Indonesia terbaik)</option>' + list.map(v => `<option value="${escHtml(v.voiceURI)}">${escHtml(v.name)} (${escHtml(v.lang)})</option>`).join('');
    sel.value = list.some(v => v.voiceURI === cur) ? cur : '';
    const info = document.getElementById('studio-voice-info');
    if(info) info.innerText = !window.speechSynthesis ? 'Browser ini tidak mendukung suara narasi.' : (list.length ? 'Suara tersedia: ' + list.length + ' (bahasa Indonesia/Melayu).' : 'Belum ada suara Indonesia terpasang di perangkat; narasi memakai suara bawaan. Pasang "Google Bahasa Indonesia" / Text-to-speech untuk hasil terbaik.');
}
function ucapkanScene(sc) {
    sc.speechDone = true;
    if(!STUDIO.liveNarasi || !window.speechSynthesis) return;
    const token = ++STUDIO.speechToken, voice = pilihSuara('id'), voiceAr = pilihSuara('ar');
    const segs = sc.narasi.filter(s => !(s.arab && !voiceAr) && !(s.skipBila === 'arab' && voiceAr));
    if(!segs.length) return;
    sc.speechDone = false;
    const next = () => {
        if(token !== STUDIO.speechToken) return;
        const sg = segs.shift(); if(!sg) { sc.speechDone = true; return; }
        const u = new SpeechSynthesisUtterance(sg.t), v = sg.arab ? voiceAr : voice;
        if(v) { u.voice = v; u.lang = v.lang; } else u.lang = sg.arab ? 'ar-SA' : 'id-ID';
        u.rate = sg.arab ? 0.7 : STUDIO.opsi.rate; u.pitch = sg.arab ? 1 : 0.92; u.volume = 1;
        u.onstart = () => { sc._bicara = true; }; u.onend = () => setTimeout(next, 280); u.onerror = () => next();
        speechSynthesis.speak(u);
    };
    try { speechSynthesis.cancel(); speechSynthesis.resume(); } catch(e) {}
    setTimeout(next, 150);
    setTimeout(() => { if(token === STUDIO.speechToken && !sc._bicara) { STUDIO.speechToken++; sc.speechDone = true; } }, 3500); // tidak ada mesin suara -> jangan menunggu
    setTimeout(() => { if(token === STUDIO.speechToken) sc.speechDone = true; }, sc.dur * 1.8 + 3000); // pengaman bila onend tidak terpanggil
}

// ---------- Musik latar ambient (WebAudio, tanpa file luar) ----------
function mulaiMusikLatar(untukRekam) {
    const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return null;
    const ctx = new AC(); if(ctx.state === 'suspended') ctx.resume();
    const master = ctx.createGain(); master.gain.value = 0;
    const recDest = untukRekam && ctx.createMediaStreamDestination ? ctx.createMediaStreamDestination() : null;
    master.connect(ctx.destination); if(recDest) master.connect(recDest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1700; lp.connect(master);
    const dly = ctx.createDelay(1.5); dly.delayTime.value = 0.42; const fb = ctx.createGain(); fb.gain.value = 0.42; const wet = ctx.createGain(); wet.gain.value = 0.55;
    dly.connect(fb); fb.connect(dly); dly.connect(wet); wet.connect(master); lp.connect(dly);
    // Skala Hijaz pada nada dasar D: D Eb F# G A Bb C
    const akor = [[146.83, 185.0, 220.0, 293.66], [98.0, 146.83, 196.0, 233.08], [155.56, 196.0, 233.08, 311.13], [146.83, 185.0, 220.0, 293.66]];
    const bel = [587.33, 622.25, 739.99, 783.99, 880.0, 932.33, 1046.5];
    let nAkor = 0, mati = false; const timers = [];
    const mainkanAkor = () => {
        if(mati) return; const now = ctx.currentTime, a = akor[nAkor++ % akor.length];
        a.forEach(f => [['sine', 0], ['triangle', 6]].forEach(([tipe, cent]) => {
            const o = ctx.createOscillator(), g = ctx.createGain(); o.type = tipe; o.frequency.value = f; o.detune.value = cent;
            g.gain.setValueAtTime(0.0001, now); g.gain.linearRampToValueAtTime(tipe === 'sine' ? 0.16 : 0.05, now + 3); g.gain.setValueAtTime(tipe === 'sine' ? 0.16 : 0.05, now + 7); g.gain.linearRampToValueAtTime(0.0001, now + 10.5);
            o.connect(g); g.connect(lp); o.start(now); o.stop(now + 10.6);
        }));
    };
    const mainkanBel = () => {
        if(mati) return; if(Math.random() < 0.7) {
            const now = ctx.currentTime, f = bel[Math.floor(Math.random() * bel.length)], o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain();
            o.type = 'sine'; o.frequency.value = f; o2.type = 'sine'; o2.frequency.value = f * 2.01;
            g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.07, now + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);
            o.connect(g); o2.connect(g); g.connect(lp); g.connect(dly); o.start(now); o2.start(now); o.stop(now + 3.3); o2.stop(now + 3.3);
        }
    };
    mainkanAkor(); timers.push(setInterval(mainkanAkor, 9000)); timers.push(setInterval(mainkanBel, 2300));
    const eng = {
        ctx, master, recStream: recDest ? recDest.stream : null,
        setVolume(v) { master.gain.setTargetAtTime(klem(v) * 0.9, ctx.currentTime, 0.4); },
        jeda() { try { ctx.suspend(); } catch(e) {} }, lanjut() { try { ctx.resume(); } catch(e) {} },
        berhenti() { mati = true; timers.forEach(clearInterval); try { master.gain.setTargetAtTime(0, ctx.currentTime, 0.25); } catch(e) {} setTimeout(() => { try { ctx.close(); } catch(e) {} }, 1200); }
    };
    eng.setVolume(STUDIO.opsi.volume);
    return eng;
}

// ---------- Perekaman video ----------
function pilihFormatVideo() {
    if(typeof MediaRecorder === 'undefined') return null;
    const opsi = [['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'], ['video/mp4;codecs=avc1,mp4a.40.2', 'mp4'], ['video/mp4', 'mp4'], ['video/webm;codecs=vp9,opus', 'webm'], ['video/webm;codecs=vp8,opus', 'webm'], ['video/webm', 'webm']];
    for(const [m, e] of opsi) { try { if(MediaRecorder.isTypeSupported(m)) return { mime: m, ext: e }; } catch(_) {} }
    return { mime: '', ext: 'webm' };
}
function mulaiRekam() {
    const cvs = document.getElementById('video-canvas'), fmt = pilihFormatVideo();
    if(!cvs || !cvs.captureStream || !fmt) { showToast("Browser tidak mendukung perekaman video.", "error"); return false; }
    try {
        const tracks = [...cvs.captureStream(30).getVideoTracks()];
        if(STUDIO.audio && STUDIO.audio.recStream) STUDIO.audio.recStream.getAudioTracks().forEach(t => tracks.push(t));
        const opt = { videoBitsPerSecond: 2500000 }; if(fmt.mime) opt.mimeType = fmt.mime;
        const rec = new MediaRecorder(new MediaStream(tracks), opt); STUDIO.chunks = []; STUDIO.rekamBatal = false;
        rec.ondataavailable = e => { if(e.data && e.data.size > 0) STUDIO.chunks.push(e.data); };
        rec.onstop = () => {
            if(STUDIO.rekamBatal || !STUDIO.chunks.length) { perbaruiTombolStudio(); return; }
            const blob = new Blob(STUDIO.chunks, { type: fmt.mime ? fmt.mime.split(';')[0] : 'video/webm' });
            const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Konten_Sosialisasi_${Date.now()}.${fmt.ext}`; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 20000);
            showToast(`Video (.${fmt.ext}) berhasil diunduh.`, "success"); catatLog('UNDUH_VIDEO', `Video sosialisasi "${(window.activeKontenText || {}).judul || ''}" diunduh (.${fmt.ext}).`);
            perbaruiTombolStudio();
        };
        rec.start(1000); STUDIO.recorder = rec; return true;
    } catch(err) { console.error(err); showToast("Gagal memulai perekaman video.", "error"); return false; }
}

// ---------- Pemutar ----------
function siapkanFontStudio() {
    if(STUDIO.fontSiap) return STUDIO.fontSiap;
    const muat = f => (document.fonts && document.fonts.load ? document.fonts.load(f, 'Aa بسم').catch(() => {}) : Promise.resolve());
    STUDIO.fontSiap = Promise.all([muat('700 40px "Amiri"'), muat('800 40px "Cinzel"'), muat('700 24px "Plus Jakarta Sans"')]).then(() => {});
    return STUDIO.fontSiap;
}
function muatLogoStudio() {
    const src = profileSettings.logoBase64 || 'icon-192.png';
    if(STUDIO.logo && STUDIO.logo._src === src) return;
    const img = new Image(); img._src = src; img.src = src; STUDIO.logo = img;
}
function aturCanvasStudio() {
    const cvs = document.getElementById('video-canvas'); if(!cvs) return null;
    const [w, h] = STUDIO_UKURAN[STUDIO.ratio] || STUDIO_UKURAN['1:1'];
    if(cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; STUDIO.particles = null; }
    cvs.style.width = '100%'; cvs.style.maxWidth = STUDIO.ratio === '9:16' ? '260px' : (STUDIO.ratio === '16:9' ? '520px' : '340px'); cvs.style.aspectRatio = `${w} / ${h}`; cvs.style.height = 'auto';
    return cvs;
}
function perbaruiTombolStudio() {
    const play = document.getElementById('studio-btn-play'), stop = document.getElementById('studio-btn-stop'), dl = document.getElementById('btn-download-video');
    const fmt = pilihFormatVideo();
    if(play) play.innerHTML = STUDIO.playing && !STUDIO.paused ? '<i class="fa-solid fa-pause"></i> Jeda' : (STUDIO.paused ? '<i class="fa-solid fa-play"></i> Lanjutkan' : '<i class="fa-solid fa-play"></i> Putar Pratinjau');
    if(play) play.disabled = STUDIO.recording;
    if(stop) stop.disabled = !STUDIO.playing;
    if(dl) { dl.disabled = STUDIO.recording; dl.innerHTML = STUDIO.recording ? '<i class="fa-solid fa-circle-notch fa-spin"></i> Merekam video...' : `<i class="fa-solid fa-download"></i> Unduh Video ${fmt ? fmt.ext.toUpperCase() : ''}`; }
}
function gambarDiamStudio() {
    const cvs = aturCanvasStudio(); if(!cvs || STUDIO.playing) return;
    const g = cvs.getContext('2d'), th = STUDIO_TEMA[STUDIO.tema] || STUDIO_TEMA.nu;
    muatLogoStudio();
    const render = () => { if(STUDIO.playing) return; const sc = susunScenes(); gambarLatar(g, cvs.width, cvs.height, 4000, th); g.globalAlpha = 1; sc[1].draw(g, cvs.width, cvs.height, 1, 4000, th); const lb = document.getElementById('studio-label'); if(lb) lb.innerText = `${sc.length} adegan • estimasi ${Math.round(STUDIO.durTotal / 1000)} detik`; };
    render(); siapkanFontStudio().then(render); if(STUDIO.logo && !STUDIO.logo.complete) STUDIO.logo.onload = render;
}
function frameStudio(now) {
    if(!STUDIO.playing || STUDIO.paused) return;
    const cvs = document.getElementById('video-canvas'); if(!cvs) return hentikanStudio(true);
    const g = cvs.getContext('2d'), W = cvs.width, H = cvs.height, th = STUDIO_TEMA[STUDIO.tema] || STUDIO_TEMA.nu;
    let sc = STUDIO.scenes[STUDIO.idx], el = now - STUDIO.tStart;
    if(!STUDIO.leaving && el >= sc.dur && sc.speechDone) { if(!sc.holdUntil) sc.holdUntil = now + 500; if(now >= sc.holdUntil) { STUDIO.leaving = true; STUDIO.tLeave = now; } }
    let alpha = klem(el / 450);
    if(STUDIO.leaving) { const k = (now - STUDIO.tLeave) / 450; alpha *= 1 - klem(k);
        if(k >= 1) { STUDIO.idx++; if(STUDIO.idx >= STUDIO.scenes.length) return selesaiStudio(); STUDIO.tStart = now; STUDIO.leaving = false; sc = STUDIO.scenes[STUDIO.idx]; el = 0; alpha = 0; ucapkanScene(sc); } }
    gambarLatar(g, W, H, now - STUDIO.t0, th);
    g.save(); g.globalAlpha = alpha; sc.draw(g, W, H, klem(el / sc.dur), el, th); g.restore();
    const bar = document.getElementById('studio-progress-bar');
    if(bar) { let sebelum = 0; for(let i = 0; i < STUDIO.idx; i++) sebelum += STUDIO.scenes[i].dur + 950; bar.style.width = (klem((sebelum + el) / STUDIO.durTotal) * 100).toFixed(1) + '%'; }
    const lb = document.getElementById('studio-label'); if(lb) lb.innerText = `Adegan ${STUDIO.idx + 1}/${STUDIO.scenes.length}: ${sc.label}${STUDIO.recording ? ' • merekam' : ''}`;
    STUDIO.raf = requestAnimationFrame(frameStudio);
}
function selesaiStudio() { const rek = STUDIO.recording; hentikanStudio(false, rek); }
function hentikanStudio(batal, selesaiRekam) {
    cancelAnimationFrame(STUDIO.raf); STUDIO.speechToken++;
    try { if(window.speechSynthesis) speechSynthesis.cancel(); } catch(e) {}
    if(STUDIO.audio) { STUDIO.audio.berhenti(); STUDIO.audio = null; }
    const rec = STUDIO.recorder; STUDIO.recorder = null;
    if(rec && rec.state !== 'inactive') { if(batal) STUDIO.rekamBatal = true; setTimeout(() => { try { rec.stop(); } catch(e) {} }, batal ? 0 : 400); }
    const dulu = STUDIO.recording; STUDIO.playing = false; STUDIO.paused = false; STUDIO.leaving = false; STUDIO.recording = false;
    const bar = document.getElementById('studio-progress-bar'); if(bar) bar.style.width = '0%';
    perbaruiTombolStudio(); gambarDiamStudio();
    if(dulu && batal) showToast("Perekaman dibatalkan.", "info");
}
async function mulaiStudio(rekam) {
    if(STUDIO.playing) hentikanStudio(true);
    if(rekam && !pilihFormatVideo()) return showToast("Browser tidak mendukung perekaman video.", "error");
    const cvs = aturCanvasStudio(); if(!cvs) return;
    STUDIO.recording = !!rekam; STUDIO.liveNarasi = STUDIO.opsi.narasi && !rekam && !!window.speechSynthesis;
    // Audio dibuat sinkron pada klik pengguna agar tidak diblokir autoplay browser
    if(STUDIO.opsi.musik) { try { STUDIO.audio = mulaiMusikLatar(!!rekam); } catch(e) { STUDIO.audio = null; } }
    muatLogoStudio(); await siapkanFontStudio();
    if(rekam && !mulaiRekam()) { STUDIO.recording = false; if(STUDIO.audio) { STUDIO.audio.berhenti(); STUDIO.audio = null; } return perbaruiTombolStudio(); }
    STUDIO.scenes = susunScenes(); STUDIO.idx = 0; STUDIO.playing = true; STUDIO.paused = false; STUDIO.leaving = false;
    const now = performance.now(); STUDIO.t0 = now; STUDIO.tStart = now;
    ucapkanScene(STUDIO.scenes[0]); perbaruiTombolStudio();
    if(rekam) showToast("Merekam video... (suara narasi dibaca perangkat dan tidak ikut tersimpan ke file; file berisi visual + musik latar)", "info");
    STUDIO.raf = requestAnimationFrame(frameStudio);
}
window.studioPutar = function() {
    if(STUDIO.playing && !STUDIO.paused) { // jeda
        STUDIO.paused = true; STUDIO.tPause = performance.now(); cancelAnimationFrame(STUDIO.raf);
        try { if(window.speechSynthesis) speechSynthesis.pause(); } catch(e) {} if(STUDIO.audio) STUDIO.audio.jeda(); perbaruiTombolStudio();
    } else if(STUDIO.playing && STUDIO.paused) { // lanjut
        const d = performance.now() - STUDIO.tPause; STUDIO.tStart += d; STUDIO.t0 += d; STUDIO.tLeave += d; const sc = STUDIO.scenes[STUDIO.idx]; if(sc && sc.holdUntil) sc.holdUntil += d;
        STUDIO.paused = false; try { if(window.speechSynthesis) speechSynthesis.resume(); } catch(e) {} if(STUDIO.audio) STUDIO.audio.lanjut();
        perbaruiTombolStudio(); STUDIO.raf = requestAnimationFrame(frameStudio);
    } else mulaiStudio(false);
};
window.studioBerhenti = function() { hentikanStudio(true); };
window.hentikanStudioVideo = function() { if(STUDIO.playing) hentikanStudio(true); };
window.downloadCanvasAsVideo = function() { if(STUDIO.recording) return; mulaiStudio(true); };
window.studioUbah = function(kunci, nilai) {
    if(kunci === 'ratio') STUDIO.ratio = nilai; else if(kunci === 'tema') STUDIO.tema = nilai;
    else if(kunci === 'narasi' || kunci === 'musik' || kunci === 'transparansi') STUDIO.opsi[kunci] = !!nilai;
    else if(kunci === 'rate') { STUDIO.opsi.rate = parseFloat(nilai) || 0.85; const v = document.getElementById('studio-rate-val'); if(v) v.innerText = STUDIO.opsi.rate.toFixed(2) + 'x'; }
    else if(kunci === 'volume') { STUDIO.opsi.volume = parseFloat(nilai) || 0; if(STUDIO.audio) STUDIO.audio.setVolume(STUDIO.opsi.volume); }
    else if(kunci === 'voiceURI') STUDIO.opsi.voiceURI = nilai || '';
    if(['ratio', 'tema', 'transparansi'].includes(kunci) && !STUDIO.playing) gambarDiamStudio();
};

function renderKontenHarian() {
    const c = document.getElementById('konten-harian-container');
    if(!c || c.dataset.siap) { if(c) gambarDiamStudio(); return; }
    c.dataset.siap = '1';
    c.innerHTML = `
    <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap:25px;">
        <div style="background:var(--bg-main); padding:24px; border-radius:16px; border:1px solid var(--border-color);">
            <h4 style="color:var(--nu-green-dark); margin-bottom:15px; font-size:14px;"><i class="fa-solid fa-pen-to-square"></i> Konten Harian (Otomatis Setiap 6 Jam)</h4>
            <p style="font-size:11px; color:var(--text-muted); margin-bottom:10px;">Sumber: kutipan Al-Qur'an &amp; Hadits seputar zakat, infak, dan sedekah. Konten berganti otomatis setiap 6 jam, atau tekan "Acak Konten Baru" untuk melihat variasi lain.</p>
            <div class="form-group"><label>Pratinjau Teks Edukasi Terkini</label><textarea id="teks-kampanye" rows="6"></textarea></div>
            <div style="display:flex; gap:10px;"><button onclick="window.navigator.clipboard.writeText(document.getElementById('teks-kampanye').value).then(()=>showToast('Disalin!','success')).catch(()=>showToast('Gagal menyalin.','error'));" class="btn btn-outline" style="flex:1;">Salin</button><a id="btn-wa-kampanye" href="#" target="_blank" rel="noopener" class="btn btn-primary" style="flex:2; background:#25d366; color:white; border:none;">Bagikan WA</a></div>
            <button onclick="window.updateKampanyePreview(true)" class="btn btn-outline" style="width:100%; margin-top:10px;"><i class="fa-solid fa-shuffle"></i> Acak Konten Baru</button>
        </div>
        <div style="background:var(--bg-main); padding:24px; border-radius:16px; border:1px solid var(--border-color); text-align:center;">
            <h4 style="color:var(--nu-green-dark); margin-bottom:12px; font-size:14px;"><i class="fa-solid fa-film"></i> Studio Video Sosialisasi</h4>
            <canvas id="video-canvas" width="800" height="800" style="width:100%; max-width:340px; border-radius:12px; background:#012a14; margin-bottom:10px; box-shadow:var(--shadow-strong);"></canvas>
            <div class="studio-progress"><div id="studio-progress-bar"></div></div>
            <div id="studio-label" style="font-size:11px; color:var(--text-muted); margin:6px 0 12px;">&nbsp;</div>
            <div style="display:flex; gap:8px; margin-bottom:10px;"><button id="studio-btn-play" onclick="window.studioPutar()" class="btn btn-primary" style="flex:2;"><i class="fa-solid fa-play"></i> Putar Pratinjau</button><button id="studio-btn-stop" onclick="window.studioBerhenti()" class="btn btn-outline" style="flex:1;" disabled><i class="fa-solid fa-stop"></i> Stop</button></div>
            <button id="btn-download-video" onclick="window.downloadCanvasAsVideo()" class="btn btn-outline" style="width:100%; border-color:var(--nu-green); color:var(--nu-green);"><i class="fa-solid fa-download"></i> Unduh Video</button>
            <div class="studio-grid">
                <label>Rasio<select id="studio-rasio" class="studio-ctl"><option value="1:1">Persegi 1:1 (Feed)</option><option value="9:16">Vertikal 9:16 (Story/Reels)</option><option value="16:9">Lanskap 16:9 (YouTube)</option></select></label>
                <label>Tema<select id="studio-tema" class="studio-ctl"><option value="nu">Hijau NU</option><option value="royal">Emas Royal</option><option value="malam">Biru Malam</option></select></label>
                <label style="grid-column:1/-1;">Suara Narasi<select id="studio-voice" class="studio-ctl"><option value="">Otomatis</option></select></label>
                <div id="studio-voice-info" style="grid-column:1/-1; font-size:10px; color:var(--text-muted); text-align:left;"></div>
                <label>Kecepatan baca <b id="studio-rate-val">0.85x</b><input type="range" id="studio-rate" min="0.6" max="1.1" step="0.05" value="0.85"></label>
                <label>Volume musik<input type="range" id="studio-vol" min="0" max="1" step="0.05" value="0.6"></label>
                <label class="studio-chk"><input type="checkbox" id="studio-narasi" checked> Narasi suara</label>
                <label class="studio-chk"><input type="checkbox" id="studio-musik" checked> Musik latar</label>
                <label class="studio-chk" style="grid-column:1/-1;"><input type="checkbox" id="studio-trans" checked> Sertakan ringkasan transparansi bulan ini (data nyata)</label>
            </div>
            <p style="font-size:10px; color:var(--text-muted); text-align:left; margin-top:10px; line-height:1.5;"><i class="fa-solid fa-circle-info"></i> Narasi dibaca langsung oleh suara perangkat saat pratinjau. Karena batasan browser, suara narasi tidak dapat ikut tersimpan ke file; file video berisi visual animasi + musik latar. Untuk video bersuara narasi, putar pratinjau sambil merekam layar perangkat.</p>
        </div>
    </div>`;
    const $ = id => document.getElementById(id);
    $('studio-rasio').value = STUDIO.ratio; $('studio-tema').value = STUDIO.tema;
    $('studio-rasio').addEventListener('change', e => window.studioUbah('ratio', e.target.value));
    $('studio-tema').addEventListener('change', e => window.studioUbah('tema', e.target.value));
    $('studio-voice').addEventListener('change', e => window.studioUbah('voiceURI', e.target.value));
    $('studio-rate').addEventListener('input', e => window.studioUbah('rate', e.target.value));
    $('studio-vol').addEventListener('input', e => window.studioUbah('volume', e.target.value));
    $('studio-narasi').addEventListener('change', e => window.studioUbah('narasi', e.target.checked));
    $('studio-musik').addEventListener('change', e => window.studioUbah('musik', e.target.checked));
    $('studio-trans').addEventListener('change', e => window.studioUbah('transparansi', e.target.checked));
    isiDaftarSuara(); if(window.speechSynthesis) speechSynthesis.onvoiceschanged = isiDaftarSuara;
    window.updateKampanyePreview();
    perbaruiTombolStudio();
    if(window._kontenAutoInterval) clearInterval(window._kontenAutoInterval);
    let segmenTerakhir = Math.floor(new Date().getHours() / 6);
    window._kontenAutoInterval = setInterval(() => {
        const segmenSekarang = Math.floor(new Date().getHours() / 6);
        if(segmenSekarang !== segmenTerakhir) { segmenTerakhir = segmenSekarang; if(!STUDIO.playing) window.updateKampanyePreview(); }
    }, 60000);
}

window.updateKampanyePreview = function(acakBaru) {
    const templates = KONTEN_TEMPLATES;
    if(STUDIO.playing) hentikanStudio(true); // konten berubah -> hentikan pemutaran agar tidak tidak sinkron
    const hourSegment = Math.floor(new Date().getHours() / 6); // 4 segmen: dini hari, pagi, siang, malam
    const index = acakBaru ? Math.floor(Math.random() * templates.length) : (new Date().getDate() * 4 + hourSegment) % templates.length; // Otomatis rotasi 6 Jam, atau acak manual
    window.activeKontenText = templates[index];
    const txt = `*${templates[index].judul}*\n\n"${templates[index].teks}"\n\nMari salurkan ZIS Anda via UPZIS Ranting.`;
    if(document.getElementById('teks-kampanye')) document.getElementById('teks-kampanye').value = txt;
    if(document.getElementById('btn-wa-kampanye')) document.getElementById('btn-wa-kampanye').href = `https://api.whatsapp.com/send?text=${encodeURIComponent(txt)}`;
    gambarDiamStudio();
}

// =====================================================================
// --- 6. LOGIKA 10 FITUR BARU ENTERPRISE (ARSIP DOWNLOAD, GOOGLE AUTH, PENGURUS KOMPLEKS) ---
// =====================================================================

// FITUR BARU: Download Arsip Terpusat
window.loadArsip = async function() {
    const year = document.getElementById('input-arsip-year').value; if(!year) return; showToast(`Mencari arsip ${year}...`, "info");
    try { 
        const snap = await window.fs.getDocs(window.fs.query(getCol(`arsip_${year}_transactions`), window.fs.orderBy("date", "asc"))); 
        let html = ''; snap.forEach(d => { const t = d.data(); html += `<tr><td>${escHtml(t.date)}</td><td>${escHtml(t.source)}</td><td>${escHtml(t.desc)}</td><td>${t.type==='in'?formatRp(t.amount):'-'}</td><td>${t.type==='out'?formatRp(t.amount):'-'}</td></tr>`; }); 
        document.getElementById('table-arsip-body').innerHTML = html || '<tr><td colspan="5">Tidak ada arsip</td></tr>'; 
        if(!snap.empty) document.getElementById('arsip-action-bar').classList.remove('hidden'); // Memunculkan tombol download jika data ada
        window.currentArsipYear = year; window.currentArsipData = snap.docs.map(d => d.data());
        showToast("Arsip dimuat.", "success"); 
    } catch(e) { showToast("Gagal memuat arsip.", "error"); }
}

window.downloadArsip = function(format) {
    if(!window.currentArsipData || window.currentArsipData.length === 0) return;
    if(confirm(`Konfirmasi: Anda yakin ingin mengunduh arsip ${window.currentArsipYear} dalam format ${format.toUpperCase()}?`)) {
        const data = window.currentArsipData;
        if(format === 'csv') {
            const csv = "Tanggal,Sumber,Ket,Debit,Kredit\n" + data.map(t => `${t.date},${t.source},${t.desc},${t.type==='in'?t.amount:0},${t.type==='out'?t.amount:0}`).join("\n");
            const a = document.createElement('a'); a.href = "data:text/csv;charset=utf-8," + encodeURIComponent(csv); a.download = `Arsip_${window.currentArsipYear}.csv`; a.click();
        } else if(format === 'excel' && typeof XLSX !== 'undefined') {
            const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(data), "Arsip"); XLSX.writeFile(wb, `Arsip_${window.currentArsipYear}.xlsx`);
        } else if(format === 'json') {
            const a = document.createElement('a'); a.href = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data)); a.download = `Arsip_${window.currentArsipYear}.json`; a.click();
        }
        showToast(`Arsip ${format.toUpperCase()} berhasil diunduh.`, "success");
    }
}

// FITUR: CRUD Warga & Relawan (Mustahik) - sebelumnya form ini tidak tersambung sama sekali
const formMustahik = document.getElementById('form-mustahik');
const escHtml = v => String(v == null ? '' : v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function togglePendidikanFields() {
    const box = document.getElementById('m-pendidikan-box'), kat = document.getElementById('m-kategori')?.value || '';
    if(box) box.style.display = kat === 'Mustahik Pendidikan' ? 'contents' : 'none';
}
const mKategoriEl = document.getElementById('m-kategori');
if(mKategoriEl) mKategoriEl.addEventListener('change', togglePendidikanFields);
function resetFormMustahik() {
    if(formMustahik) formMustahik.reset();
    const idEl = document.getElementById('m-edit-id'); if(idEl) idEl.value = '';
    const btn = document.getElementById('btn-submit-mustahik'); if(btn) btn.innerHTML = '<i class="fa-solid fa-plus"></i> Tambah Data';
    const bc = document.getElementById('btn-cancel-mustahik'); if(bc) bc.classList.add('hidden');
    togglePendidikanFields();
}
if(formMustahik) formMustahik.addEventListener('submit', async e => {
    e.preventDefault(); if(currentUserRole !== 'bendahara') return;
    const val = id => (document.getElementById(id)?.value || '').trim();
    const nama = val('m-nama'), kategori = val('m-kategori'), editId = val('m-edit-id');
    if(!nama) return;
    const isPend = kategori === 'Mustahik Pendidikan';
    const payload = {
        nama, kategori, alamat: val('m-alamat'), kontak: val('m-kontak'), pekerjaan: val('m-pekerjaan'), keterangan: val('m-keterangan'),
        sekolah: isPend ? val('m-sekolah') : '', jenjang: isPend ? val('m-jenjang') : '', kelas: isPend ? val('m-kelas') : '', tahunAjaran: isPend ? val('m-tahun-ajaran') : ''
    };
    try {
        if(editId) { await window.fs.updateDoc(getFirestoreDoc("mustahik", editId), payload); showToast("Data warga berhasil diperbarui.", "success"); catatLog('MUSTAHIK_UBAH', `${nama} (${kategori})`); }
        else { await window.fs.addDoc(getCol("mustahik"), payload); showToast("Data warga disimpan.", "success"); catatLog('MUSTAHIK_TAMBAH', `${nama} (${kategori})`); }
        resetFormMustahik();
    }
    catch(err) { showToast("Gagal menyimpan data.", "error"); }
});
window.editMustahik = function(id) {
    if(currentUserRole !== 'bendahara') return;
    const m = dbMustahik.find(x => x.idFirebase === id); if(!m) return;
    const set = (el, v) => { const x = document.getElementById(el); if(x) x.value = v || ''; };
    set('m-edit-id', id); set('m-nama', m.nama); set('m-kategori', m.kategori); set('m-alamat', m.alamat); set('m-kontak', m.kontak);
    set('m-pekerjaan', m.pekerjaan); set('m-keterangan', m.keterangan); set('m-sekolah', m.sekolah); set('m-jenjang', m.jenjang); set('m-kelas', m.kelas); set('m-tahun-ajaran', m.tahunAjaran);
    togglePendidikanFields();
    const btn = document.getElementById('btn-submit-mustahik'); if(btn) btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Simpan Perubahan';
    const bc = document.getElementById('btn-cancel-mustahik'); if(bc) bc.classList.remove('hidden');
    formMustahik.scrollIntoView({behavior:'smooth'});
}
window.batalEditMustahik = resetFormMustahik;
function renderTabelMustahik() {
    const tb = document.getElementById('table-mustahik'); if(!tb) return;
    const dash = v => v ? escHtml(v) : '-';
    tb.innerHTML = dbMustahik.map(m => {
        const pend = m.kategori === 'Mustahik Pendidikan' ? `${dash(m.sekolah)}<br><small>${m.jenjang?escHtml(m.jenjang)+' | ':''}Kelas: ${dash(m.kelas)} | TA: ${dash(m.tahunAjaran)}</small>` : '-';
        return `<tr><td><strong>${escHtml(m.nama)}</strong>${m.pekerjaan?`<br><small>${escHtml(m.pekerjaan)}</small>`:''}</td><td><span class="badge" style="background:#f1f5f9; color:black;">${escHtml(m.kategori)}</span></td><td>${dash(m.alamat)}</td><td>${dash(m.kontak)}</td><td>${pend}</td><td>${dash(m.keterangan)}</td><td class="admin-only no-print"><button class="btn-action admin-only" title="Edit" onclick="window.editMustahik('${m.idFirebase}')"><i class="fa-solid fa-pen" style="color:var(--nu-gold-dark);"></i></button><button class="btn-action admin-only" title="Hapus" onclick="window.hapusMustahik('${m.idFirebase}')"><i class="fa-solid fa-trash" style="color:red;"></i></button></td></tr>`;
    }).join('') || '<tr><td colspan="7">Belum ada data.</td></tr>';
    applyRBAC();
}
window.hapusMustahik = async function(id) { if(currentUserRole !== 'bendahara') return; if(confirm("Hapus data warga ini?")) { const m = dbMustahik.find(x => x.idFirebase === id); await window.fs.deleteDoc(getFirestoreDoc("mustahik", id)); showToast("Dihapus", "success"); catatLog('MUSTAHIK_HAPUS', m ? `${m.nama} (${m.kategori})` : id); } }
// FITUR: EKSEKUSI TUTUP BUKU (sebelumnya tombol ada tapi fungsinya tidak pernah dibuat sama sekali)
window.eksekusiTutupBuku = async function() {
    if(currentUserRole !== 'bendahara') return showToast("Hanya Bendahara yang berwenang.", "error");
    const thisYear = new Date().getFullYear();
    const yearInput = prompt(`Masukkan Tahun Buku yang akan DITUTUP (arsipkan & reset):`, thisYear);
    if(!yearInput) return;
    const year = String(parseInt(yearInput));
    if(!/^\d{4}$/.test(year)) return showToast("Tahun tidak valid.", "error");
    const konfirmasi = prompt(`PERINGATAN: Seluruh transaksi tahun ${year} akan diarsipkan dan dihapus dari Buku Besar aktif, lalu saldo akhirnya dibawa sebagai Saldo Awal tahun ${parseInt(year)+1}.\n\nKetik "TUTUP ${year}" untuk konfirmasi:`);
    if(konfirmasi !== `TUTUP ${year}`) return showToast("Tutup buku dibatalkan.", "info");
    if(!bolehUbah()) return;
    if(!navigator.onLine) return showToast("Tutup buku membutuhkan koneksi internet.", "error");
    // Termasuk tahun lama yang belum ditutup, agar saldo tidak terhitung dua kali
    const daftar = transactions.filter(t => (t.date||'') <= `${year}-12-31`);
    if(!daftar.length) return showToast(`Tidak ada transaksi sampai tahun ${year}.`, "error");
    const akhir = hitungPosisiKas(daftar);
    if(akhir.tunai < 0 || akhir.bank < 0) return showToast("Saldo Tunai/Bank minus. Periksa jurnal dahulu.", "error");
    showToast("Memproses tutup buku, jangan tutup halaman...", "info");
    try { // Tahap 1: salin ke arsip (ID sama, aman diulang). Belum ada yang dihapus.
        for(const t of daftar) { const { idFirebase, ...copy } = t; await window.fs.setDoc(getFirestoreDoc(`arsip_${year}_transactions`, idFirebase), copy); }
    } catch(err) { return showToast("Gagal mengarsipkan. Tidak ada data yang dihapus.", "error"); }
    // Tahap 2: tiap paket menghapus data DAN memperbarui saldo awal secara atomik
    const run = Date.now(), nextYear = Number(year) + 1; let selesai = 0;
    try {
        for(let i = 0; i < daftar.length; i += 400) {
            const paket = daftar.slice(i, i + 400), pos = hitungPosisiKas(daftar.slice(0, i + paket.length)), batch = window.fs.writeBatch(window.db);
            paket.forEach(t => batch.delete(getFirestoreDoc("transactions", t.idFirebase)));
            [['tunai','Kas Tunai'], ['bank','Rekening Bank BRI']].forEach(([k, source]) => batch.set(getFirestoreDoc("transactions", `saldoawal_${year}_${run}_${k}`), { type:'in', source, code:'101', date:`${nextYear}-01-01`, amount: pos[k], desc:`Saldo Awal Pindahan Tutup Buku ${year}`, timestamp: run }));
            await batch.commit(); selesai += paket.length;
        }
        await catatLog('TUTUP_BUKU', `Tutup buku tahun ${year}, ${selesai} transaksi diarsipkan.`);
        showToast(`Tutup buku ${year} berhasil. Saldo dibawa ke ${nextYear}.`, "success");
    } catch(err) { showToast(`Terhenti: ${selesai}/${daftar.length} dipindahkan, saldo tetap seimbang. Ulangi tutup buku.`, "error"); catatLog('TUTUP_BUKU_GAGAL', `${year}: ${selesai}/${daftar.length}`); }
}
// FITUR BARU: Cetak Warga Mustahik ke PDF
window.cetakMustahikPDF = function() {
    cetakResmiA4({ el: document.getElementById('mustahik-print-area'), judul: 'DATA WARGA, RELAWAN & MUSTAHIK', periode: `Jumlah data: ${dbMustahik.length} orang`, filename: `Data_Warga_${Date.now()}.pdf`, label: 'Data Warga' });
}

// FITUR BARU: Email Kuitansi
window.kirimKuitansiEmail = function() {
    const nominal = document.getElementById('kui-nominal').innerText, ket = document.getElementById('kui-ket').innerText;
    window.location.href = `mailto:?subject=Bukti Kuitansi UPZIS&body=Telah diterima/disalurkan uang sejumlah ${nominal} untuk ${ket}. Terima kasih.`;
}

// FITUR BARU: Mode Fullscreen
window.toggleFullScreen = function() {
    const fsIcon = document.getElementById('fs-icon');
    if (!document.fullscreenElement) { document.documentElement.requestFullscreen().catch(()=>{}); fsIcon.className = "fa-solid fa-compress"; } 
    else if (document.exitFullscreen) { document.exitFullscreen(); fsIcon.className = "fa-solid fa-expand"; }
}

// FITUR BARU: Hubungkan Google
window.hubungkanGoogle = async function() {
    if(!window.auth.currentUser) return showToast("Silakan login terlebih dahulu sebelum menghubungkan Google.", "error");
    const provider = new window.authServices.GoogleAuthProvider();
    try {
        await window.authServices.linkWithPopup(window.auth.currentUser, provider);
        showToast("Berhasil terhubung ke Akun Google!", "success");
        // Otomatis trigger sinkronisasi Cloud (karena auth listener akan menangkap credential baru)
        loadAllCloudData();
    } catch(e) {
        console.error("Google link error:", e.code, e.message);
        if(e.code === 'auth/credential-already-in-use' || e.code === 'auth/email-already-in-use') {
            showToast("Akun Google ini sudah terdaftar terpisah. Mencoba masuk langsung...", "info");
            try { await window.authServices.signInWithPopup(window.auth, provider); showToast("Berhasil masuk dengan Akun Google!", "success"); loadAllCloudData(); }
            catch(e2) { showToast(`Gagal masuk dengan Google: ${e2.code || e2.message}`, "error"); }
        } else if(e.code === 'auth/popup-blocked') {
            showToast("Popup diblokir browser. Izinkan pop-up untuk situs ini lalu coba lagi.", "error");
        } else if(e.code === 'auth/unauthorized-domain') {
            showToast("Domain ini belum diizinkan di Firebase Console (Authentication > Settings > Authorized domains).", "error");
        } else if(e.code === 'auth/operation-not-allowed') {
            showToast("Metode masuk Google belum diaktifkan di Firebase Console (Authentication > Sign-in method).", "error");
        } else if(e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
            showToast(`Gagal menghubungkan Google: ${e.code || e.message}`, "error");
        }
    }
}

// FITUR BARU: Ganti Sandi Butuh Sandi Lama
const formPass = document.getElementById('form-password');
if(formPass) formPass.addEventListener('submit', async e => {
    e.preventDefault();
    const oldPw = document.getElementById('pw-old').value;
    const newPw = document.getElementById('pw-new').value;
    if(!window.auth.currentUser) return;
    try {
        const cred = window.authServices.EmailAuthProvider.credential(window.auth.currentUser.email, oldPw);
        await window.authServices.reauthenticateWithCredential(window.auth.currentUser, cred);
        await window.authServices.updatePassword(window.auth.currentUser, newPw);
        showToast("Kata Sandi berhasil diperbarui!", "success"); catatLog('SANDI_UBAH', 'Kata sandi akun diperbarui.');
        e.target.reset();
    } catch (error) {
        showToast("Sandi Lama salah atau proses ditolak.", "error");
    }
});

// FITUR BARU: PENGURUS KOMPLEKS (DENGAN UPLOAD GAMBAR)
window.simpanProfil = async function() { 
    if(!bolehUbah()) return; 
    profileSettings.lembaga = document.getElementById('p-lembaga').value; 
    profileSettings.periode = document.getElementById('p-periode').value; 
    const logoInput = document.getElementById('p-logo').files[0];
    if(logoInput) {
        compressImageBase64(logoInput, async (base64) => {
            profileSettings.logoBase64 = base64;
            await window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings);
            showToast("Identitas & Logo disimpan.", "success"); catatLog('PROFIL_SIMPAN', `Identitas lembaga & logo diperbarui: ${profileSettings.lembaga||''}`); applyBranding();
        }, true);
    } else {
        await window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings); 
        showToast("Identitas disimpan.", "success"); catatLog('PROFIL_SIMPAN', `Identitas lembaga diperbarui: ${profileSettings.lembaga||''}`); 
    }
}
window.tambahAnggota = async function() { if(!bolehUbah()) return; 
    const nama = document.getElementById('input-anggota-nama').value.trim(), jabatan = document.getElementById('input-anggota-jabatan').value.trim() || 'Relawan'; 
    const fotoInput = document.getElementById('input-anggota-foto').files[0];
    if(nama) { 
        if(!profileSettings.anggota) profileSettings.anggota = [];
        const saveAnggota = async (fotoB64 = "") => {
            profileSettings.anggota.push({ id: Date.now(), nama: nama, jabatan: jabatan, foto: fotoB64 }); 
            await window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings); 
            document.getElementById('input-anggota-nama').value = ''; document.getElementById('input-anggota-foto').value = '';
            showToast("Anggota ditambahkan.", "success"); catatLog('ANGGOTA_TAMBAH', `${nama} (${jabatan})`); 
        };
        if(fotoInput) { compressImageBase64(fotoInput, saveAnggota); } else { saveAnggota(); }
    } 
}
window.hapusAnggota = async function(id) { if(!bolehUbah()) return; if(confirm("Hapus anggota ini?")) { const ag = (profileSettings.anggota||[]).find(a => a.id === id); catatLog('ANGGOTA_HAPUS', ag ? `${ag.nama} (${ag.jabatan})` : String(id)); profileSettings.anggota = profileSettings.anggota.filter(a => a.id !== id); await window.fs.setDoc(getFirestoreDoc("settings", "profile"), profileSettings); } }
function renderAnggota() { 
    if(!profileSettings.anggota) return;
    document.getElementById('list-anggota').innerHTML = profileSettings.anggota.map((a) => `<div style="display:flex; justify-content:space-between; background:white; padding:10px; border-radius:8px; margin-bottom:5px;"><div><div style="font-size:10px; color:var(--nu-gold-dark);">${escHtml(a.jabatan)}</div><div style="font-weight:800;">${escHtml(a.nama)}</div></div><button class="btn-action admin-only" onclick="window.hapusAnggota(${Number(a.id)})"><i class="fa-solid fa-xmark"></i></button></div>`).join(''); 
    renderBagan(); 
}
function renderBagan() {
    const list = profileSettings.anggota || [];
    const pimpinan = list.filter(a => (a.jabatan || '').toLowerCase().includes('ketua'));
    const bendahara = list.filter(a => (a.jabatan || '').toLowerCase().includes('bendahara'));
    const sekretaris = list.filter(a => (a.jabatan || '').toLowerCase().includes('sekretaris'));
    const relawan = list.filter(a => !(a.jabatan || '').toLowerCase().includes('ketua') && !(a.jabatan || '').toLowerCase().includes('bendahara') && !(a.jabatan || '').toLowerCase().includes('sekretaris'));
    const makeCard = (a, tier) => `<div class="org-card org-tier-${tier}">${a.foto ? `<img src="${escHtml(a.foto)}" class="org-card-photo">` : `<div class="org-card-photo org-card-icon"><i class="fa-solid fa-user-tie"></i></div>`}<div class="org-card-jabatan">${escHtml(a.jabatan)}</div><div class="org-card-nama">${escHtml(a.nama)}</div></div>`;
    const c = document.getElementById('org-chart-container'); if(!c) return;
    if(list.length === 0) { c.innerHTML = '<div style="text-align:center; padding:30px; color:var(--text-muted); font-size:13px;">Belum ada data pengurus. Tambahkan melalui form di atas.</div>'; return; }
    let html = '<div class="org-chart-tree">';
    if(pimpinan.length) html += `<div class="org-level"><div class="org-row">${pimpinan.map(a=>makeCard(a,1)).join('')}</div></div>`;
    if(sekretaris.length || bendahara.length) {
        html += `<div class="org-connector"></div><div class="org-level"><div class="org-row">${sekretaris.map(a=>makeCard(a,2)).join('')}${bendahara.map(a=>makeCard(a,2)).join('')}</div></div>`;
    }
    if(relawan.length) {
        html += `<div class="org-connector"></div><div class="org-level"><div class="org-section-label">Relawan &amp; Kolektor ZIS</div><div class="org-row org-row-wrap">${relawan.map(a=>makeCard(a,3)).join('')}</div></div>`;
    }
    html += '</div>';
    c.innerHTML = html;
}


// FITUR BARU: CRUD Inventaris
const formInv = document.getElementById('form-inventaris');
if(formInv) formInv.addEventListener('submit', async e => {
    e.preventDefault(); if(currentUserRole !== 'bendahara') return;
    const item = { nama: document.getElementById('i-nama').value, qty: document.getElementById('i-qty').value, kondisi: document.getElementById('i-kondisi').value };
    await window.fs.addDoc(getCol("inventaris"), item); e.target.reset(); showToast("Aset Disimpan", "success"); catatLog('INVENTARIS_TAMBAH', `${item.nama} x${item.qty} (${item.kondisi})`);
});
window.hapusInv = async function(id) { if(!bolehUbah()) return; if(confirm("Hapus Aset?")) { const i = dbInventaris.find(x => x.id === id); await window.fs.deleteDoc(getFirestoreDoc("inventaris", id)); showToast("Dihapus", "success"); catatLog('INVENTARIS_HAPUS', i ? i.nama : id); } }
function renderInventaris() {
    const tb = document.getElementById('table-inventaris'); if(!tb) return;
    tb.innerHTML = dbInventaris.map(i => `<tr><td><strong>${escHtml(i.nama)}</strong></td><td>${escHtml(i.qty)}</td><td><span class="badge" style="background:#e2e8f0; color:black;">${escHtml(i.kondisi)}</span></td><td><button class="btn-action admin-only" onclick="window.hapusInv('${escHtml(i.id)}')"><i class="fa-solid fa-trash" style="color:red;"></i></button></td></tr>`).join(''); applyRBAC();
}

// FITUR BARU: CRUD Agenda Rapat
const formAgenda = document.getElementById('form-agenda');
if(formAgenda) formAgenda.addEventListener('submit', async e => {
    e.preventDefault(); if(currentUserRole !== 'bendahara') return;
    const ag = { tgl: document.getElementById('a-tgl').value, judul: document.getElementById('a-judul').value, hasil: document.getElementById('a-hasil').value };
    await window.fs.addDoc(getCol("agenda"), ag); e.target.reset(); showToast("Agenda Dicatat", "success"); catatLog('AGENDA_TAMBAH', ag.judul);
});
window.hapusAgenda = async function(id) { if(!bolehUbah()) return; if(confirm("Hapus Agenda?")) { const a = dbAgenda.find(x => x.id === id); await window.fs.deleteDoc(getFirestoreDoc("agenda", id)); showToast("Dihapus", "success"); catatLog('AGENDA_HAPUS', a ? a.judul : id); } }
function renderAgenda() {
    const tb = document.getElementById('table-agenda'); if(!tb) return;
    tb.innerHTML = dbAgenda.sort((a,b)=>new Date(b.tgl)-new Date(a.tgl)).map(a => `<tr><td>${formatTanggalIndo(a.tgl)}</td><td><strong>${escHtml(a.judul)}</strong></td><td><small>${escHtml(a.hasil)}</small></td><td><button class="btn-action admin-only" onclick="window.hapusAgenda('${escHtml(a.id)}')"><i class="fa-solid fa-trash" style="color:red;"></i></button></td></tr>`).join(''); applyRBAC();
}

// FITUR BARU: ToDo List
const formTodo = document.getElementById('form-todo');
if(formTodo) formTodo.addEventListener('submit', async e => {
    e.preventDefault(); if(!bolehUbah()) return; const task = document.getElementById('td-task').value;
    await window.fs.addDoc(getCol("todos"), { task: task, done: false, time: Date.now() }); e.target.reset();
});
window.toggleTodo = async function(id, state) { if(!bolehUbah()) return; await window.fs.updateDoc(getFirestoreDoc("todos", id), { done: !state }); }
window.hapusTodo = async function(id) { if(!bolehUbah()) return; await window.fs.deleteDoc(getFirestoreDoc("todos", id)); }
function renderTodos() {
    const c = document.getElementById('list-todo'); if(!c) return;
    c.innerHTML = dbTodos.sort((a,b)=>b.time-a.time).map(t => `<div style="display:flex; justify-content:space-between; padding:15px; background:white; border-radius:10px; border:1px solid var(--border-color);"><div style="display:flex; gap:10px;"><input type="checkbox" ${t.done?'checked':''} onchange="window.toggleTodo('${t.id}', ${t.done})"><span style="${t.done?'text-decoration:line-through; color:gray;':''}">${escHtml(t.task)}</span></div><button class="btn-action" onclick="window.hapusTodo('${t.id}')"><i class="fa-solid fa-xmark"></i></button></div>`).join('');
}

// FITUR BARU: Leaderboard Relawan (Otomatis dari Transaksi)
function renderLeaderboard() {
    const c = document.getElementById('table-leaderboard'); if(!c) return;
    const currentM = bulanLokal(0); let stats = {};
    transactions.forEach(t => {
        if((t.date||'').slice(0,7) === currentM && t.type === 'in' && parseInt(t.code) >= 111 && parseInt(t.code) <= 198) {
            stats[t.code] = (stats[t.code] || 0) + Number(t.amount);
        }
    });
    const sorted = Object.keys(stats).sort((a,b) => stats[b] - stats[a]);
    if(sorted.length > 0) {
        const topCode = sorted[0]; const cat = getDynamicCategories().in.find(x => x.code === topCode);
        document.getElementById('leaderboard-top1').innerText = (cat ? cat.name.replace('Setoran Bulanan dari Relawan ','') : 'Relawan') + ` (${formatRp(stats[topCode])})`;
    } else { document.getElementById('leaderboard-top1').innerText = "Belum Ada Data Bulan Ini"; }
    
    c.innerHTML = sorted.map((code, i) => {
        const cat = getDynamicCategories().in.find(x => x.code === code);
        return `<tr><td>#${i+1}</td><td><strong>${cat ? cat.name.replace('Setoran Bulanan dari Relawan ','') : code}</strong></td><td style="color:var(--nu-green); font-weight:bold;">${formatRp(stats[code])}</td></tr>`;
    }).join('');
}


// =====================================================================
// --- 7. WINDOW BINDS UTAMA (TOMBOL KLIK HTML) ---
// =====================================================================
window.toggleSidebar = () => { document.getElementById('app-sidebar').classList.toggle('mobile-open'); document.getElementById('sidebar-overlay').classList.toggle('active'); }
function applyThemeMode(isDark) {
    document.body.classList.toggle('dark-mode', isDark);
    const icon = document.getElementById('theme-icon'), text = document.getElementById('theme-text');
    if(icon) icon.className = isDark ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    if(text) text.innerText = isDark ? 'Light' : 'Dark';
}
window.toggleThemeMode = () => {
    const isDark = !document.body.classList.contains('dark-mode');
    applyThemeMode(isDark);
    try { localStorage.setItem('upzisThemeMode', isDark ? 'dark' : 'light'); } catch(e) {}
}
window.updateCategories = () => { const t = document.getElementById('t-type').value, c = getDynamicCategories(); document.getElementById('t-category').innerHTML = c[t].map(x => `<option value="${x.code}">${x.name}</option>`).join(''); }

// PENGHUBUNG TAB YANG MENJAMIN GRAFIK TAMPIL
window.switchTab = (e, tab) => { 
    document.querySelectorAll('.panel').forEach(p => p.classList.add('hidden')); 
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.getElementById(tab).classList.remove('hidden');
    try { localStorage.setItem('upzisTab', tab); } catch(e) {}
    if(e && e.currentTarget) e.currentTarget.classList.add('active');
    if(window.innerWidth <= 1024) { document.getElementById('app-sidebar').classList.remove('mobile-open'); document.getElementById('sidebar-overlay').classList.remove('active'); }
    
    if(tab !== 'v-konten' && window.hentikanStudioVideo) window.hentikanStudioVideo();
    // RENDER GRAFIS
    if(tab === 'v-dashboard' || tab === 'v-histori') refreshUI();
    if(tab === 'v-laporan') window.buildReport();
    if(tab === 'v-poster') window.buildPoster();
    if(tab === 'v-analitik') renderCharts();
    if(tab === 'v-konten') renderKontenHarian();
    if(tab === 'v-sholat') initJamDigitalDanSholat();
    if(tab === 'v-leaderboard') renderLeaderboard();
    if(tab === 'v-statistik') renderStatistikTahunan();
    if(tab === 'v-rekap-relawan') renderRekapRelawan();
    if(tab === 'v-donatur') renderDonatur();
}
// Navigasi terprogram (dipanggil dari kode, bukan klik langsung) tetap menyorot menu sidebar yang benar
window.goToTab = function(tab) {
    const btn = document.querySelector(`.tab-btn[onclick*="'${tab}'"]`);
    if(btn) btn.click(); else window.switchTab(null, tab);
}

window.exportExcelBukuBesar = () => { if(typeof XLSX === 'undefined') return showToast("Pustaka Excel gagal dimuat. Periksa koneksi internet.", "error"); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(transactions.map(t=>({"Tanggal":t.date,"Akun":t.code,"Sumber":t.source,"Debit":t.type==='in'?t.amount:0,"Kredit":t.type==='out'?t.amount:0,"Ket":t.desc}))), "Buku_Besar"); XLSX.writeFile(wb, `Buku_Besar_${Date.now()}.xlsx`); showToast("Excel berhasil diunduh.", "success"); }
function withExportMode(fn, label) {
    if(typeof html2pdf === 'undefined') { showToast("Gagal memuat pustaka PDF (html2pdf). Periksa koneksi internet Anda, lalu muat ulang halaman.", "error"); return Promise.resolve(); }
    document.body.classList.add('exporting-mode');
    const cleanup = (ok) => { document.body.classList.remove('exporting-mode'); if(ok) { showToast("PDF berhasil diunduh.", "success"); catatLog('CETAK_PDF', label || 'Dokumen PDF'); } else showToast("Gagal membuat PDF. Coba muat ulang halaman.", "error"); };
    try { return Promise.resolve(fn()).then(() => cleanup(true), (err) => { console.error(err); cleanup(false); }); } catch(e) { console.error(e); cleanup(false); }
}
window.downloadJSONBackup = () => { const blob = new Blob([JSON.stringify({profile: profileSettings, transactions, mustahik: dbMustahik, inventaris: dbInventaris, agenda: dbAgenda, todos: dbTodos, donatur: dbDonatur})], {type:'application/json'}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `Backup_Lengkap_${Date.now()}.json`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); catatLog('BACKUP_UNDUH', 'Backup JSON lengkap diunduh.'); }
window.restoreJSONBackup = (e) => {
    const input = e.target, file = input.files[0]; if(!file) return; input.value = '';
    if(!bolehUbah()) return;
    const r = new FileReader(); r.onload = async ev => {
        const bagian = [['transactions','transactions'],['mustahik','mustahik'],['inventaris','inventaris'],['agenda','agenda'],['todos','todos'],['donatur','donatur']];
        let res;
        try {
            res = JSON.parse(ev.target.result);
            const obj = x => x && typeof x === 'object' && !Array.isArray(x);
            if(!obj(res) || !Array.isArray(res.transactions)) throw 0;
            for(const [k] of bagian) if(res[k] !== undefined && !(Array.isArray(res[k]) && res[k].every(x => obj(x) && /^[\w-]*$/.test(x.idFirebase || x.id || '')))) throw 0;
            if(!res.transactions.every(t => (t.type === 'in' || t.type === 'out') && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && Number.isFinite(Number(t.amount)))) throw 0;
        } catch(err) { return showToast("File backup tidak valid. Tidak ada data diubah.", "error"); }
        if(!confirm(`Pulihkan ${res.transactions.length} transaksi beserta data lainnya?\nData dengan ID sama akan DITIMPA (tidak digandakan).\nJangan pulihkan backup yang dibuat sebelum tutup buku: saldo akan terhitung dua kali.`)) return;
        try {
            for(const [k, col] of bagian) for(const item of res[k] || []) {
                const { idFirebase, id, ...copy } = item, key = idFirebase || id;
                if(key) await window.fs.setDoc(getFirestoreDoc(col, key), copy); else await window.fs.addDoc(getCol(col), copy);
            }
            if(res.profile && confirm("Timpa juga identitas, pengurus & pengaturan lembaga?")) { profileSettings = {...profileSettings, ...res.profile}; await window.fs.setDoc(getFirestoreDoc("settings","profile"), profileSettings); }
            showToast("Restore berhasil.", "success"); catatLog('BACKUP_PULIH', 'Data dipulihkan dari file backup JSON.');
        } catch(err) { showToast("Restore terhenti. Aman diulang dengan file yang sama.", "error"); }
    }; r.readAsText(file);
}
window.cetakStrukBluetooth = async () => { try { const device = await navigator.bluetooth.requestDevice({ filters: [{services: ['000018f0-0000-1000-8000-00805f9b34fb']}] }); await device.gatt.connect(); showToast("Terhubung & Mencetak...", "success"); } catch(err) { showToast("Batal koneksi printer", "error"); } }
// FITUR: Sortir cepat Buku Besar per bulan (mengisi rentang tanggal awal/akhir bulan terpilih
// lalu memanggil ulang refreshUI() yang sudah ada, tanpa mengubah logika filter yang lain)
window.applyBulanFilterBB = function() {
    const val = document.getElementById('filter-bulan-bb')?.value; if(!val) return;
    const [y,m] = val.split('-').map(Number);
    const lastDay = new Date(y, m, 0).getDate();
    document.getElementById('filter-start-date').value = `${val}-01`;
    document.getElementById('filter-end-date').value = `${val}-${String(lastDay).padStart(2,'0')}`;
    currentPage = 1; refreshUI();
}
// PERBAIKAN: Cetak Buku Besar PDF sekarang menghasilkan cetakan RESMI sama persis dengan
// format PDF UPZIS (baris Saldo Awal Kas, seluruh transaksi terfilter tanpa terpotong paginasi,
// baris Total Mutasi & Saldo Akhir, blok tanda tangan, dan footer credit line).
window.cetakBukuBesarPDF = () => {
    if(document.getElementById('bb-nama-lembaga')) document.getElementById('bb-nama-lembaga').innerText = profileSettings.lembaga || 'UPZIS';
    if(document.getElementById('bb-masa-khidmat')) document.getElementById('bb-masa-khidmat').innerText = `Masa Khidmat: ${profileSettings.periode || '-'}`;

    const cats = getDynamicCategories(), allCats = [...cats.in, ...cats.out];
    const key = (document.getElementById('search-keyword')?.value||'').toLowerCase();
    const st = document.getElementById('filter-start-date')?.value||'', en = document.getElementById('filter-end-date')?.value||'';
    const ft = document.getElementById('filter-type')?.value||'';
    const minNom = parseFloat(document.getElementById('filter-min')?.value) || 0;
    const maxNom = parseFloat(document.getElementById('filter-max')?.value) || Infinity;

    let globalBalance = 0;
    const allSorted = [...transactions].sort((a,b) => new Date(a.date)-new Date(b.date) || a.timestamp-b.timestamp).map(t => {
        const amt = Number(t.amount || 0);
        if(t.type==='in' && t.code!=='120' && t.code!=='220') globalBalance += amt;
        if(t.type==='out' && t.code!=='120' && t.code!=='220') globalBalance -= amt;
        return { ...t, currentBalance: globalBalance };
    });

    let saldoAwal = 0;
    if(st) { const before = allSorted.filter(t => t.date < st); if(before.length) saldoAwal = before[before.length-1].currentBalance; }

    const filtered = allSorted.filter(t => {
        const catName = allCats.find(c => c.code === t.code)?.name.toLowerCase() || '';
        const matchK = (t.desc||'').toLowerCase().includes(key) || catName.includes(key);
        return matchK && (!st || t.date >= st) && (!en || t.date <= en) && (!ft || t.type === ft) && (t.amount >= minNom && t.amount <= maxNom);
    });

    const tglAwal = st ? formatTanggalIndo(st) : (allSorted[0] ? formatTanggalIndo(allSorted[0].date) : '-');
    if(document.getElementById('bb-periode-print')) document.getElementById('bb-periode-print').innerText = `Periode: Sejak ${tglAwal}`;

    let totalDebit = 0, totalKredit = 0;
    let rowsHtml = `<tr style="background:#f8fafc;"><td colspan="3" style="font-style:italic; padding:6px 8px;">SALDO AWAL KAS (Akumulasi Sebelum ${tglAwal}):</td><td></td><td></td><td style="text-align:right; font-weight:bold; color:#aa8c2c; padding:6px 8px;">${formatRp(saldoAwal)}</td></tr>`;
    filtered.forEach(t => {
        const catName = allCats.find(c => c.code === t.code)?.name || 'Lainnya';
        totalDebit += t.type==='in' ? Number(t.amount||0) : 0;
        totalKredit += t.type==='out' ? Number(t.amount||0) : 0;
        rowsHtml += `<tr><td>${formatTanggalIndo(t.date)}</td><td>${escHtml(t.source)}</td><td><strong>[${t.code}] ${catName}</strong><br><small style="color:#64748b;">${escHtml(t.desc||'')}</small></td><td style="text-align:right; color:green;">${t.type==='in'?formatRp(t.amount):'-'}</td><td style="text-align:right; color:red;">${t.type==='out'?formatRp(t.amount):'-'}</td><td style="text-align:right; font-weight:bold;">${formatRp(t.currentBalance)}</td></tr>`;
    });
    const saldoAkhir = filtered.length ? filtered[filtered.length-1].currentBalance : saldoAwal;
    rowsHtml += `<tr style="background:#f1f5f9; font-weight:bold;"><td colspan="3" style="text-align:right; padding:6px 8px;">TOTAL MUTASI &amp; SALDO AKHIR:</td><td style="text-align:right; color:green; padding:6px 8px;">${formatRp(totalDebit)}</td><td style="text-align:right; color:red; padding:6px 8px;">${formatRp(totalKredit)}</td><td style="text-align:right; color:#aa8c2c; padding:6px 8px;">${formatRp(saldoAkhir)}</td></tr>`;
    if(document.getElementById('table-body-cetak')) document.getElementById('table-body-cetak').innerHTML = rowsHtml;

    const now = new Date();
    if(document.getElementById('bb-tgl-cetak')) document.getElementById('bb-tgl-cetak').innerText = formatTanggalIndo(hariIniISO()) + ' ' + now.toLocaleTimeString('id-ID');
    if(document.getElementById('bb-tgl-ttd')) document.getElementById('bb-tgl-ttd').innerText = formatTanggalIndo(hariIniISO());
    const ketuaBB = (profileSettings.anggota||[]).find(a => (a.jabatan||'').toLowerCase().includes('ketua'));
    const bendaharaBB = (profileSettings.anggota||[]).find(a => (a.jabatan||'').toLowerCase().includes('bendahara'));
    if(document.getElementById('bb-ttd-ketua')) document.getElementById('bb-ttd-ketua').innerText = ketuaBB ? ketuaBB.nama : '...........................';
    if(document.getElementById('bb-ttd-bendahara')) document.getElementById('bb-ttd-bendahara').innerText = bendaharaBB ? bendaharaBB.nama : '...........................';
    if(document.getElementById('bb-footer-credit')) document.getElementById('bb-footer-credit').innerText = `Sistem Keuangan Terpadu ${profileSettings.lembaga||'UPZIS'} © ${now.getFullYear()} | Dibuat dan Dikelola oleh Muhamad Efendhi, S. Ak`;

    cetakResmiA4({ el: document.getElementById('buku-besar-area'), judul: 'BUKU BESAR MUTASI KAS', periode: document.getElementById('bb-periode-print')?.innerText || '', filename: `BukuBesar_${Date.now()}.pdf`, label: 'Buku Besar', footer: false, hapus: ['#table-body'] });
}
window.cetakPDF = () => { window.buildReport(); withExportMode(() => html2pdf().set({ margin:0, filename:`Laporan_Keuangan_${Date.now()}.pdf`, image:{type:'jpeg', quality:0.98}, html2canvas:{scale:2.2, useCORS:true}, jsPDF:{format:'a4', orientation:'portrait', unit:'mm'}, pagebreak:{mode:['css','avoid-all']} }).from(document.getElementById('print-area')).save(), 'Laporan Keuangan'); }
window.openKuitansi = (id) => {
    const t = transactions.find(x => x.idFirebase === id); if(!t) return;
    const cat = getDynamicCategories()[t.type==='in'?'in':'out'].find ? [...getDynamicCategories().in, ...getDynamicCategories().out].find(c => c.code === t.code) : null;
    const bendaharaAnggota = (profileSettings.anggota||[]).find(a => (a.jabatan||'').toLowerCase().includes('bendahara'));
    document.getElementById('kui-lembaga').innerText = profileSettings.lembaga || 'UPZIS';
    document.getElementById('kui-periode').innerText = `Masa Khidmat: ${profileSettings.periode || '-'}`;
    document.getElementById('kui-no').innerText = `No: ${t.type==='in'?'IN':'OUT'}/${(t.date||'').replace(/-/g,'')}/${(t.idFirebase||'').slice(0,5).toUpperCase()}`;
    document.getElementById('kui-tipe').innerText = t.type === 'in' ? `Penerimaan dari: ${t.source}` : `Penyaluran untuk: ${cat ? cat.name : t.code}`;
    document.getElementById('kui-nominal').innerText = formatRp(t.amount);
    document.getElementById('kui-ket').innerText = t.desc || '-';
    document.getElementById('kui-sumber').innerText = `${t.source} ${cat ? '('+cat.name+')' : ''}`;
    document.getElementById('kui-tgl').innerText = formatTanggalIndo(t.date);
    document.getElementById('kui-ttd').innerText = bendaharaAnggota ? bendaharaAnggota.nama : (document.getElementById('badge-username')?.innerText || 'Bendahara');
    window.currentKuitansiId = id;
    document.getElementById('modal-kuitansi').classList.remove('hidden');
}
window.closeKuitansi = () => document.getElementById('modal-kuitansi').classList.add('hidden');
window.kirimKuitansiWA = function() {
    const teks = `*KUITANSI ${document.getElementById('kui-lembaga').innerText}*\n${document.getElementById('kui-no').innerText}\n\n${document.getElementById('kui-tipe').innerText}\nJumlah: ${document.getElementById('kui-nominal').innerText}\nKeterangan: ${document.getElementById('kui-ket').innerText}\nTanggal: ${document.getElementById('kui-tgl').innerText}\n\nTerima kasih atas partisipasi Anda.`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(teks)}`, '_blank');
}
window.cetakKuitansiPDF = function() {
    withExportMode(() => html2pdf().set({ margin:8, filename:`Kuitansi_${Date.now()}.pdf`, jsPDF:{format:'a5', orientation:'landscape'} }).from(document.getElementById('kuitansi-print-area')).save(), 'Kuitansi');
}
window.bukaKalkulatorAmil = () => {
    const currentM = bulanLokal(0); let total = 0;
    transactions.forEach(t => { if(t.date && t.date.slice(0,7) === currentM && t.type === 'in' && t.code !== '120' && t.code !== '220' && t.code !== '101') total += Number(t.amount||0); });
    document.getElementById('amil-total').innerText = formatRp(total);
    document.getElementById('amil-hak').innerText = formatRp(total * 0.125);
    document.getElementById('modal-amil').classList.remove('hidden');
}
window.clearFilters = function() {
    ['search-keyword','filter-type','filter-bulan-bb','filter-start-date','filter-end-date','filter-min','filter-max'].forEach(id => { const el = document.getElementById(id); if(el) el.value=''; });
    currentPage = 1; refreshUI();
}
// PENTING: app.js dimuat sebagai ES module, sehingga fungsi biasa (function/const di atas)
// TIDAK otomatis tersedia untuk atribut inline HTML (onclick/onkeyup/onchange) yang berjalan
// di scope global. Ini akar penyebab Kalkulator Zakat & kolom pencarian/filter tidak berfungsi.
window.formatRp = formatRp;
window.refreshUI = refreshUI;
window.calcFidyah = function() {
    const n = id => window.formatRupiahInput(document.getElementById(id));
    document.getElementById('z-fidyah-hasil').innerText = formatRp(n('f-hari') * n('f-harga'));
};
window.loadAllCloudData = loadAllCloudData;

// =====================================================================
// --- 9. IDENTITAS LEMBAGA (SINKRON KE SEMUA HALAMAN) ---
// =====================================================================
function applyBranding() {
    const logo = profileSettings.logoBase64 || 'icon-192.png';
    const nama = profileSettings.lembaga || 'UPZIS Ranting';
    const periode = profileSettings.periode || '-';
    if(document.getElementById('nav-title')) document.getElementById('nav-title').innerText = nama;
    if(document.getElementById('nav-period')) document.getElementById('nav-period').innerText = periode;
    document.querySelectorAll('.logo-lembaga, .kop-logo').forEach(i => i.src = logo);
    try { localStorage.setItem('upzisLogo', logo); } catch(e) {}
    if(document.getElementById('pdf-nama-lembaga')) document.getElementById('pdf-nama-lembaga').innerText = nama;
    if(document.getElementById('poster-lembaga')) document.getElementById('poster-lembaga').innerText = nama;
    if(document.getElementById('poster-periode-text')) document.getElementById('poster-periode-text').innerText = `Masa Khidmat ${periode}`;
    const ketua = (profileSettings.anggota||[]).find(a => (a.jabatan||'').toLowerCase().includes('ketua'));
    const bendahara = (profileSettings.anggota||[]).find(a => (a.jabatan||'').toLowerCase().includes('bendahara'));
    if(document.getElementById('pdf-ttd-ketua')) document.getElementById('pdf-ttd-ketua').innerText = ketua ? ketua.nama : '...........................';
    if(document.getElementById('pdf-ttd-bendahara')) document.getElementById('pdf-ttd-bendahara').innerText = bendahara ? bendahara.nama : '...........................';
}
function applyUserBadge(email) {
    if(document.getElementById('badge-username')) document.getElementById('badge-username').innerText = (asalRanting || email || 'Bendahara');
    if(document.getElementById('badge-role-text')) document.getElementById('badge-role-text').innerText = currentUserRole === 'bendahara' ? 'Administrator' : 'Anggota';
}

// =====================================================================
// --- 10. PERINGATAN AKHIR TAHUN (REAL, BUKAN STATIS) ---
// =====================================================================
function checkYearEndWarning() {
    const el = document.getElementById('year-end-warning'); if(!el) return;
    const now = new Date(); const endOfYear = new Date(now.getFullYear(), 11, 31);
    const daysLeft = Math.ceil((endOfYear - now) / 86400000);
    if(daysLeft <= 30) {
        el.classList.remove('hidden');
        el.querySelector('span').innerHTML = `PERINGATAN AKHIR TAHUN: Sisa waktu ${daysLeft} hari!`;
    } else { el.classList.add('hidden'); }
}

// =====================================================================
// --- 11. STATUS KONEKSI REAL-TIME (BUKAN HARDCODE) ---
// =====================================================================
function updateConnectionStatus() {
    const led = document.getElementById('firebase-led'), badge = document.getElementById('sync-badge');
    if(!led) return;
    if(navigator.onLine) { led.classList.remove('led-red'); led.classList.add('led-green'); if(badge){ badge.innerText='ONLINE'; badge.className='badge badge-in'; } }
    else { led.classList.remove('led-green'); led.classList.add('led-red'); if(badge){ badge.innerText='OFFLINE'; badge.className='badge badge-off'; } }
}
window.addEventListener('online', () => { updateConnectionStatus(); showToast('Koneksi kembali online.', 'success'); });
window.addEventListener('offline', () => { updateConnectionStatus(); showToast('Koneksi terputus, data lokal tetap aman (cache).', 'error'); });

// =====================================================================
// --- 12. NOTIFIKASI LONCENG (TUGAS BELUM SELESAI + AGENDA DEKAT) ---
// =====================================================================
function renderNotifBadge() {
    const el = document.getElementById('notif-count'); if(!el) return;
    const pendingTodo = dbTodos.filter(t => !t.done).length;
    const soon = dbAgenda.filter(a => { const d = new Date(a.tgl) - new Date(); return d >= 0 && d <= 7*86400000; }).length;
    const count = pendingTodo + soon;
    if(count > 0) { el.innerText = count; el.classList.remove('hidden'); } else { el.classList.add('hidden'); }
}

// =====================================================================
// --- 13. POSTER LAPORAN (TOTAL SESUAI RENTANG TANGGAL, RINCIAN, GRAFIK, TEMA, PDF & PNG) ---
// =====================================================================
const POSTER_TEMA = {
    hijau: { bg:'linear-gradient(160deg,#012a14 0%,#005a2b 100%)', aksen:'#d4af37', pie:['#d4af37','#ffffff','#7bd88f','#f59e0b','#38bdf8','#f472b6','#a78bfa','#fb7185'] },
    emas:  { bg:'linear-gradient(160deg,#1b1306 0%,#4a3208 100%)', aksen:'#f2c85b', pie:['#f2c85b','#fff1c9','#c98f1f','#e8a24a','#9bd0a3','#f08a7a','#b9a0e6','#7cc4e8'] },
    biru:  { bg:'linear-gradient(160deg,#050f26 0%,#0e3270 100%)', aksen:'#e8c872', pie:['#e8c872','#ffffff','#5ec2ff','#7ee0b0','#ffa7a7','#c6a6ff','#ffd27d','#8fb8ff'] }
};
function dataPoster() {
    const st = document.getElementById('poster-start')?.value || '', en = document.getElementById('poster-end')?.value || '';
    const r = hitungPosisiKas(transactions, { dari: st, sampai: en });
    delete r.inCode['101'];
    return { st, en, masuk: r.masuk, keluar: r.keluar, saldo: r.saldo, inCode: r.inCode, outCode: r.outCode };
}
function namaKodePoster(code) {
    const c = getDynamicCategories(), f = [...c.in, ...c.out].find(x => x.code === code);
    return (f ? f.name : 'Kode ' + code).replace('Setoran Bulanan dari Relawan ', '');
}
function barisRincianPoster(dataKode, total, warna) {
    const kunci = Object.keys(dataKode).sort((a, b) => dataKode[b] - dataKode[a]);
    if(!kunci.length) return '<div style="font-size:12px; opacity:0.7;">Belum ada data pada rentang ini.</div>';
    return kunci.map(k => { const pct = total > 0 ? (dataKode[k] / total) * 100 : 0;
        return `<div style="margin-bottom:8px;"><div style="display:flex; justify-content:space-between; gap:8px; font-size:12px;"><span>${escHtml(namaKodePoster(k))}</span><strong>${formatRp(dataKode[k])}</strong></div><div style="height:5px; background:rgba(255,255,255,0.15); border-radius:4px; margin-top:3px;"><div style="height:100%; width:${pct.toFixed(1)}%; background:${warna}; border-radius:4px;"></div></div></div>`; }).join('');
}
window.setPosterBulanIni = function() {
    const m = bulanLokal(0), [y, mo] = m.split('-').map(Number), last = new Date(y, mo, 0).getDate();
    document.getElementById('poster-start').value = `${m}-01`; document.getElementById('poster-end').value = `${m}-${String(last).padStart(2,'0')}`;
    window.buildPoster();
};
window.setPosterSemua = function() { document.getElementById('poster-start').value = ''; document.getElementById('poster-end').value = ''; window.buildPoster(); };
window.buildPoster = function() {
    const elSt = document.getElementById('poster-start'), elEn = document.getElementById('poster-end');
    if(elSt && elEn && !elSt.value && !elEn.value && !window._posterSemuaWaktu && !window._posterInisialisasi) { window._posterInisialisasi = true; const m = bulanLokal(0), [y, mo] = m.split('-').map(Number); elSt.value = `${m}-01`; elEn.value = `${m}-${String(new Date(y, mo, 0).getDate()).padStart(2,'0')}`; }
    const d = dataPoster();
    const set = (id, v) => { const e = document.getElementById(id); if(e) e.innerText = v; };
    set('poster-in', formatRp(d.masuk)); set('poster-out', formatRp(d.keluar)); set('poster-saldo', formatRp(d.saldo));
    set('poster-lembaga', profileSettings.lembaga || 'UPZIS');
    const periodeTxt = (d.st || d.en) ? `Periode: ${d.st ? formatTanggalIndo(d.st) : 'Awal'} s.d. ${d.en ? formatTanggalIndo(d.en) : 'Sekarang'}` : 'Periode: Seluruh Waktu';
    set('poster-periode-text', `${periodeTxt}  •  Masa Khidmat ${profileSettings.periode || '-'}`);
    const bd = document.getElementById('poster-breakdown'); if(bd) bd.innerHTML = barisRincianPoster(d.inCode, d.masuk, 'var(--poster-aksen)');
    const bo = document.getElementById('poster-breakdown-out'); if(bo) bo.innerHTML = barisRincianPoster(d.outCode, d.keluar, '#fb7185');
    const area = document.getElementById('poster-print-area');
    if(area) {
        const tm = POSTER_TEMA[document.getElementById('poster-tema')?.value || 'hijau'] || POSTER_TEMA.hijau;
        area.style.background = tm.bg; area.style.setProperty('--poster-aksen', tm.aksen);
    }
    const ayat = document.getElementById('poster-ayat');
    if(ayat) { const k = KONTEN_TEMPLATES[(new Date((d.en || hariIniISO()) + 'T00:00:00').getMonth() + 3) % KONTEN_TEMPLATES.length]; ayat.innerHTML = `“${escHtml(k.teks)}”`; }
    set('poster-tgl', `Dicetak: ${formatTanggalIndo(hariIniISO())}`);
    set('poster-credit', `Sistem Keuangan Terpadu ${profileSettings.lembaga || 'UPZIS'} © ${new Date().getFullYear()} | Muhamad Efendhi, S. Ak`);
    renderPosterChart(d);
};
function renderPosterChart(d) {
    const canvas = document.getElementById('posterChart'); if(!canvas || typeof Chart === 'undefined') return;
    d = d || dataPoster();
    const tm = POSTER_TEMA[document.getElementById('poster-tema')?.value || 'hijau'] || POSTER_TEMA.hijau;
    const kunci = Object.keys(d.inCode).sort((a, b) => d.inCode[b] - d.inCode[a]);
    const labels = kunci.map(namaKodePoster), values = kunci.map(k => d.inCode[k]);
    if(window.mcPoster) window.mcPoster.destroy();
    window.mcPoster = new Chart(canvas.getContext('2d'), { type:'doughnut',
        data:{ labels: labels.length ? labels : ['Belum ada data'], datasets:[{ data: values.length ? values : [1], backgroundColor: labels.length ? tm.pie : ['rgba(255,255,255,0.25)'], borderColor:'rgba(0,0,0,0.25)', borderWidth:1 }] },
        options:{ responsive:true, maintainAspectRatio:false, animation:false, cutout:'55%', plugins:{ legend:{ position:'bottom', labels:{ color:'#ffffff', boxWidth:10, font:{ size:10 } } } } } });
}
window.cetakPosterPDF = () => {
    window.buildPoster();
    cetakResmiA4({ el: document.getElementById('poster-print-area'), judul: 'POSTER LAPORAN INFAK & SEDEKAH', periode: (document.getElementById('poster-periode-text')?.innerText || '').split('  •  ')[0], filename: `Poster_${Date.now()}.pdf`, label: 'Poster Laporan' });
}
window.unduhPosterPNG = function() {
    if(typeof html2pdf === 'undefined') return showToast("Gagal memuat pustaka gambar. Periksa koneksi internet.", "error");
    window.buildPoster();
    const el = document.getElementById('poster-print-area'); if(!el) return;
    document.body.classList.add('exporting-mode');
    html2pdf().set({ html2canvas:{ scale:2, useCORS:true, backgroundColor:null } }).from(el).toCanvas().get('canvas').then(cv => {
        const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `Poster_${Date.now()}.png`; document.body.appendChild(a); a.click(); a.remove();
        showToast("Poster (PNG) berhasil diunduh.", "success"); catatLog('CETAK_POSTER_PNG', 'Unduh poster laporan sebagai gambar PNG.');
    }).catch(() => showToast("Gagal membuat gambar poster.", "error")).finally(() => document.body.classList.remove('exporting-mode'));
};

// =====================================================================
// --- 14. MENU BARU: STATISTIK PERBANDINGAN TAHUNAN ---
// =====================================================================
function renderStatistikTahunan() {
    const cardsEl = document.getElementById('statistik-summary-cards'), tblEl = document.getElementById('table-statistik'), chartEl = document.getElementById('chartTahunan');
    if(!tblEl) return;
    let byYear = {};
    transactions.forEach(t => {
        if(!t.date || t.code==='101' || t.code==='120' || t.code==='220') return;
        const y = t.date.slice(0,4); if(!byYear[y]) byYear[y] = { in:0, out:0 };
        if(t.type==='in') byYear[y].in += Number(t.amount||0); else byYear[y].out += Number(t.amount||0);
    });
    const years = Object.keys(byYear).sort();
    renderStatistikPerKode(years);
    // Hitung pertumbuhan pemasukan dibanding tahun sebelumnya (kolom terakhir)
    let rowsFixed = years.map((y,i) => {
        const surplus = byYear[y].in - byYear[y].out;
        let growthTxt = '-';
        if(i > 0) { const prevIn = byYear[years[i-1]].in; if(prevIn > 0) { const g = ((byYear[y].in - prevIn) / prevIn) * 100; growthTxt = `${g>=0?'▲':'▼'} ${Math.abs(g).toFixed(1)}%`; } }
        return `<tr><td><strong>${y}</strong></td><td style="color:green;">${formatRp(byYear[y].in)}</td><td style="color:red;">${formatRp(byYear[y].out)}</td><td style="font-weight:bold;">${formatRp(surplus)}</td><td style="font-weight:bold;">${growthTxt}</td></tr>`;
    }).join('');
    tblEl.innerHTML = rowsFixed || '<tr><td colspan="5">Belum ada data transaksi.</td></tr>';
    if(cardsEl) {
        const totalIn = years.reduce((a,y)=>a+byYear[y].in,0), totalOut = years.reduce((a,y)=>a+byYear[y].out,0);
        cardsEl.innerHTML = `<div class="card"><div class="card-icon"><i class="fa-solid fa-calendar"></i></div><h3>Total Tahun Tercatat</h3><p>${years.length}</p></div><div class="card"><div class="card-icon"><i class="fa-solid fa-sack-dollar"></i></div><h3>Total Pemasukan (All Time)</h3><p style="color:#15803d;">${formatRp(totalIn)}</p></div><div class="card"><div class="card-icon"><i class="fa-solid fa-hand-holding-heart"></i></div><h3>Total Penyaluran (All Time)</h3><p style="color:#b91c1c;">${formatRp(totalOut)}</p></div>`;
    }
    if(chartEl && typeof Chart !== 'undefined') {
        if(window.mcTahunan) window.mcTahunan.destroy();
        window.mcTahunan = new Chart(chartEl.getContext('2d'), { type:'bar', data:{ labels: years.length?years:['-'], datasets:[ {label:'Pemasukan', data: years.length?years.map(y=>byYear[y].in):[0], backgroundColor:'#005a2b'}, {label:'Penyaluran', data: years.length?years.map(y=>byYear[y].out):[0], backgroundColor:'#ef4444'} ] }, options:{responsive:true, maintainAspectRatio:false} });
    }
}
function renderStatistikPerKode(years) {
    const sel = document.getElementById('stat-tahun-pilih'), tm = document.getElementById('table-statistik-masuk'), tk = document.getElementById('table-statistik-keluar');
    if(!sel || !tm || !tk) return;
    let pilih = sel.value; if(!years.includes(pilih)) pilih = years[years.length-1] || '';
    sel.innerHTML = years.map(y => `<option value="${y}" ${y===pilih?'selected':''}>${y}</option>`).join('') || '<option value="">-</option>';
    const lbl = document.getElementById('stat-tahun-label'); if(lbl) lbl.innerText = pilih || '-';
    const cats = getDynamicCategories(), names = {}; [...cats.in, ...cats.out].forEach(c => names[c.code] = c.name);
    let sIn = {}, sOut = {};
    transactions.forEach(t => {
        if(!t.date || t.code === '120' || t.code === '220' || t.date.slice(0,4) !== pilih) return;
        const amt = Number(t.amount||0);
        if(t.type === 'in') sIn[t.code] = (sIn[t.code]||0) + amt; else sOut[t.code] = (sOut[t.code]||0) + amt;
    });
    const build = (list, data) => {
        const codes = list.filter(c => c.code !== '120' && c.code !== '220').map(c => c.code);
        Object.keys(data).forEach(k => { if(!codes.includes(k)) codes.push(k); });
        const total = codes.reduce((a,k) => a + (data[k]||0), 0);
        const rows = codes.map(k => `<tr><td style="text-align:center;">${k}</td><td>${names[k]||'Kode '+k+' (tidak terdaftar)'}</td><td style="text-align:right;">${formatRp(data[k]||0)}</td><td style="text-align:right;">${total>0?(((data[k]||0)/total)*100).toFixed(1):'0.0'}%</td></tr>`).join('');
        return rows + `<tr style="font-weight:bold; background:var(--bg-main);"><td colspan="2" style="text-align:right;">TOTAL</td><td style="text-align:right;">${formatRp(total)}</td><td style="text-align:right;">100%</td></tr>`;
    };
    tm.innerHTML = build(cats.in, sIn); tk.innerHTML = build(cats.out, sOut);
}
window.renderStatistikTahunan = renderStatistikTahunan;
window.cetakStatistikPDF = function() { cetakResmiA4({ el: document.getElementById('statistik-print-area'), judul: 'STATISTIK PERBANDINGAN TAHUNAN', periode: 'Seluruh tahun tercatat', filename: `Statistik_Tahunan_${Date.now()}.pdf`, label: 'Statistik Tahunan' }); }

// =====================================================================
// --- 15. MENU BARU: DONATUR TETAP (KOMITMEN BULANAN + TRACKING LUNAS) ---
// =====================================================================
const formDonatur = document.getElementById('form-donatur');
if(formDonatur) formDonatur.addEventListener('submit', async e => {
    e.preventDefault(); if(currentUserRole !== 'bendahara') return;
    const nama = document.getElementById('dn-nama').value.trim(), nominal = parseRupiahInput(document.getElementById('dn-nominal').value), kontak = document.getElementById('dn-kontak').value.trim();
    if(!nama || !(nominal > 0)) return showToast("Nama atau nominal tidak valid.", "error");
    await window.fs.addDoc(getCol("donatur"), { nama, nominal, kontak, paidMonths: [] });
    e.target.reset(); showToast("Donatur tetap terdaftar.", "success"); catatLog('DONATUR_TAMBAH', nama);
});
window.hapusDonatur = async function(id) { if(currentUserRole !== 'bendahara') return; if(confirm("Hapus donatur ini?")) { const d = dbDonatur.find(x => x.idFirebase === id); await window.fs.deleteDoc(getFirestoreDoc("donatur", id)); showToast("Dihapus", "success"); catatLog('DONATUR_HAPUS', d ? d.nama : id); } }
window.toggleBulanDonatur = async function(id, bulanKey) {
    if(currentUserRole !== 'bendahara') return;
    const d = dbDonatur.find(x => x.idFirebase === id); if(!d) return;
    let paid = d.paidMonths || [];
    paid = paid.includes(bulanKey) ? paid.filter(m => m !== bulanKey) : [...paid, bulanKey];
    await window.fs.updateDoc(getFirestoreDoc("donatur", id), { paidMonths: paid });
}
function renderDonatur() {
    const c = document.getElementById('list-donatur'); if(!c) return;
    const year = new Date().getFullYear(); if(document.getElementById('donatur-tahun-aktif')) document.getElementById('donatur-tahun-aktif').innerText = year;
    const monthNames = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
    c.innerHTML = dbDonatur.map(d => {
        const paid = d.paidMonths || []; const paidThisYear = paid.filter(m => m.startsWith(String(year))).length;
        const pct = Math.round((paidThisYear/12)*100);
        const chips = monthNames.map((mn,i) => { const key = `${year}-${String(i+1).padStart(2,'0')}`; const isPaid = paid.includes(key); return `<div class="donatur-month-chip ${isPaid?'paid':''} admin-only" onclick="window.toggleBulanDonatur('${d.idFirebase}','${key}')" title="${mn} ${year}">${mn}</div>`; }).join('');
        return `<div class="donatur-card"><div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:10px;"><div><strong style="font-size:15px;">${escHtml(d.nama)}</strong><div style="font-size:12px; color:var(--text-muted);">Komitmen: ${formatRp(d.nominal)}/bulan ${d.kontak?('• '+escHtml(d.kontak)):''}</div></div><button class="btn-action admin-only" onclick="window.hapusDonatur('${d.idFirebase}')"><i class="fa-solid fa-trash" style="color:red;"></i></button></div><div class="progress-bar-track"><div class="progress-bar-fill" style="width:${pct}%;"></div></div><div style="font-size:11px; color:var(--text-muted); margin-top:4px;">${paidThisYear}/12 bulan lunas tahun ${year} (${pct}%)</div><div class="donatur-months">${chips}</div></div>`;
    }).join('') || '<div style="font-size:13px; color:var(--text-muted); text-align:center; padding:30px 0;">Belum ada donatur tetap terdaftar.</div>';
    applyRBAC();
}

// =====================================================================
// --- 16. EKSPOR & BACKUP DATA LENGKAP (MULTI-SHEET) ---
// =====================================================================
window.exportFullExcel = function() {
    if(typeof XLSX === 'undefined') return showToast("Pustaka Excel gagal dimuat. Periksa koneksi internet.", "error");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(transactions.map(t=>({"Tanggal":t.date,"Akun":t.code,"Sumber":t.source,"Debit":t.type==='in'?t.amount:0,"Kredit":t.type==='out'?t.amount:0,"Ket":t.desc}))), "Buku_Besar");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dbMustahik.map(m=>({"Nama":m.nama,"Kategori":m.kategori,"Alamat":m.alamat||"","Kontak":m.kontak||"","Pekerjaan":m.pekerjaan||"","Sekolah":m.sekolah||"","Jenjang":m.jenjang||"","Kelas":m.kelas||"","Tahun Ajaran":m.tahunAjaran||"","Keterangan":m.keterangan||""}))), "Warga_Relawan");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dbInventaris.map(i=>({"Nama":i.nama,"Jumlah":i.qty,"Kondisi":i.kondisi}))), "Inventaris");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dbAgenda.map(a=>({"Tanggal":a.tgl,"Judul":a.judul,"Hasil":a.hasil}))), "Agenda");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dbDonatur.map(d=>({"Nama":d.nama,"Komitmen":d.nominal,"Bulan_Lunas":(d.paidMonths||[]).join(', ')}))), "Donatur_Tetap");
    XLSX.writeFile(wb, `Data_Lengkap_UPZIS_${Date.now()}.xlsx`);
    showToast("Ekspor multi-sheet berhasil.", "success"); catatLog('EKSPOR_DATA', 'Ekspor seluruh data ke Excel multi-sheet.');
}

// =====================================================================
// --- 17. JAM REAL-TIME, JADWAL SHOLAT & SUARA ADZAN OTOMATIS (VERSI LENGKAP) ---
// =====================================================================
// Fitur: GPS / pilih kota manual, 8 waktu (Imsak, Subuh, Terbit, Dhuha, Dzuhur, Ashar, Maghrib, Isya),
// tanggal Hijriah, arah kiblat, hitung mundur + bilah progres, adzan otomatis per waktu (bisa dimatikan
// satu per satu), tombol hentikan adzan, pengatur volume, notifikasi, cadangan hitung offline bila
// internet/API gagal, dan pengumuman suara bila file adzan tidak dapat diputar.
const KOTA_SHOLAT = [
    { id:'klaten',   n:'Klaten (Karangdowo)', lat:-7.68,  lon:110.69,  tz:'Asia/Jakarta' },
    { id:'solo',     n:'Surakarta (Solo)',    lat:-7.5666, lon:110.8167, tz:'Asia/Jakarta' },
    { id:'yogya',    n:'Yogyakarta',          lat:-7.7956, lon:110.3695, tz:'Asia/Jakarta' },
    { id:'semarang', n:'Semarang',            lat:-6.9667, lon:110.4167, tz:'Asia/Jakarta' },
    { id:'jakarta',  n:'Jakarta',             lat:-6.2088, lon:106.8456, tz:'Asia/Jakarta' },
    { id:'bandung',  n:'Bandung',             lat:-6.9175, lon:107.6191, tz:'Asia/Jakarta' },
    { id:'surabaya', n:'Surabaya',            lat:-7.2575, lon:112.7521, tz:'Asia/Jakarta' },
    { id:'malang',   n:'Malang',              lat:-7.9666, lon:112.6326, tz:'Asia/Jakarta' },
    { id:'medan',    n:'Medan',               lat:3.5952,  lon:98.6722,  tz:'Asia/Jakarta' },
    { id:'padang',   n:'Padang',              lat:-0.9471, lon:100.4172, tz:'Asia/Jakarta' },
    { id:'palembang',n:'Palembang',           lat:-2.9761, lon:104.7754, tz:'Asia/Jakarta' },
    { id:'pontianak',n:'Pontianak',           lat:-0.0263, lon:109.3425, tz:'Asia/Pontianak' },
    { id:'banjarmasin',n:'Banjarmasin',       lat:-3.3194, lon:114.5908, tz:'Asia/Makassar' },
    { id:'denpasar', n:'Denpasar',            lat:-8.6705, lon:115.2126, tz:'Asia/Makassar' },
    { id:'makassar', n:'Makassar',            lat:-5.1477, lon:119.4327, tz:'Asia/Makassar' },
    { id:'manado',   n:'Manado',              lat:1.4748,  lon:124.8421, tz:'Asia/Makassar' },
    { id:'ambon',    n:'Ambon',               lat:-3.6954, lon:128.1814, tz:'Asia/Jayapura' },
    { id:'jayapura', n:'Jayapura',            lat:-2.5916, lon:140.6690, tz:'Asia/Jayapura' }
];
const SHOLAT_PREF_KEY = 'upzisSholatPref', SHOLAT_CACHE_KEY = 'upzisSholatCache', SHOLAT_GPS_KEY = 'upzisSholatGps';
const SHOLAT_WAJIB = [['Subuh','Fajr'], ['Dzuhur','Dhuhr'], ['Ashar','Asr'], ['Maghrib','Maghrib'], ['Isya','Isha']];
const SHOLAT_SEMUA = [['Imsak','Imsak','fa-moon'], ['Subuh','Fajr','fa-cloud-moon'], ['Terbit','Sunrise','fa-sun'], ['Dhuha','Dhuha','fa-cloud-sun'], ['Dzuhur','Dhuhr','fa-sun'], ['Ashar','Asr','fa-cloud-sun'], ['Maghrib','Maghrib','fa-cloud-moon'], ['Isya','Isha','fa-star-and-crescent']];
const BULAN_HIJRI = ['Muharram','Safar',"Rabiul Awal","Rabiul Akhir","Jumadil Awal","Jumadil Akhir",'Rajab',"Sya'ban",'Ramadhan','Syawal',"Dzulqa'dah",'Dzulhijjah'];

let waktuSholatData = null; let waktuSholatTanggal = null; let adzanTerakhirDipicu = null; let adzanEnabled = true;
let sholatHijri = null, sholatLokasi = { lat:-7.68, lon:110.69, nama:'Memuat lokasi...', tz:'Asia/Jakarta', sumber:'' }, sholatSedangMuat = false;
let sholatPref = { lokasi:'gps', adzan:true, notif:false, volume:1, nonaktif:{} };
try { const sp = JSON.parse(localStorage.getItem(SHOLAT_PREF_KEY) || 'null'); if(sp && typeof sp === 'object') sholatPref = { ...sholatPref, ...sp }; } catch(e) {}
adzanEnabled = sholatPref.adzan !== false;
function simpanPrefSholat() { try { localStorage.setItem(SHOLAT_PREF_KEY, JSON.stringify(sholatPref)); } catch(e) {} }
function tzPerangkat() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'; } catch(e) { return 'Asia/Jakarta'; } }

// ---- Waktu pada zona lokasi (bukan zona perangkat) agar hitung mundur & adzan selalu tepat ----
const _dtfSholat = {};
function partsDiZona(tz, d) {
    d = d || new Date(); let f = _dtfSholat[tz];
    if(!f) {
        const opt = { hourCycle:'h23', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit' };
        try { f = new Intl.DateTimeFormat('en-GB', { ...opt, timeZone: tz }); } catch(e) { f = new Intl.DateTimeFormat('en-GB', opt); }
        _dtfSholat[tz] = f;
    }
    const o = {}; f.formatToParts(d).forEach(p => { if(p.type !== 'literal') o[p.type] = parseInt(p.value, 10); });
    const h = o.hour % 24;
    return { y:o.year, mo:o.month, d:o.day, h, mi:o.minute, s:o.second, detik: h*3600 + o.minute*60 + o.second, kunci: `${o.year}-${String(o.month).padStart(2,'0')}-${String(o.day).padStart(2,'0')}` };
}
function offsetJamZona(tz, d) { const p = partsDiZona(tz, d); return (Date.UTC(p.y, p.mo-1, p.d, p.h, p.mi, p.s) - Math.floor(d.getTime()/1000)*1000) / 3600000; }
function keDetik(hhmm) { const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || ''); return m ? parseInt(m[1],10)*3600 + parseInt(m[2],10)*60 : null; }
function hhmmDariDetik(s) { s = ((s % 86400) + 86400) % 86400; return `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}`; }

// ---- Hitung offline (algoritma astronomi baku, sudut Kemenag RI: Subuh 20°, Isya 18°, Ashar mazhab Syafi'i) ----
function hitungJadwalLokal(lat, lon, tz, tanggal) {
    const rad = Math.PI/180, deg = 180/Math.PI;
    const dsin = x => Math.sin(x*rad), dcos = x => Math.cos(x*rad), dtan = x => Math.tan(x*rad);
    const asin = x => Math.asin(x)*deg, acos = x => Math.acos(Math.max(-1, Math.min(1, x)))*deg, atan2 = (y, x) => Math.atan2(y, x)*deg, acot = x => Math.atan(1/x)*deg;
    const fixA = a => a - 360*Math.floor(a/360), fixH = a => a - 24*Math.floor(a/24);
    const p = partsDiZona(tz, tanggal), zona = offsetJamZona(tz, tanggal);
    let y = p.y, m = p.mo; if(m <= 2) { y -= 1; m += 12; }
    const A = Math.floor(y/100), B = 2 - A + Math.floor(A/4);
    const jd = Math.floor(365.25*(y+4716)) + Math.floor(30.6001*(m+1)) + p.d + B - 1524.5 - lon/(15*24);
    const posMatahari = j => {
        const D = j - 2451545.0, g = fixA(357.529 + 0.98560028*D), q = fixA(280.459 + 0.98564736*D);
        const L = fixA(q + 1.915*dsin(g) + 0.020*dsin(2*g)), e = 23.439 - 0.00000036*D;
        const RA = fixH(atan2(dcos(e)*dsin(L), dcos(L))/15);
        return { decl: asin(dsin(e)*dsin(L)), eqt: q/15 - RA };
    };
    const tengahHari = t => fixH(12 - posMatahari(jd + t).eqt);
    const sudutWaktu = (angle, t, ccw) => {
        const decl = posMatahari(jd + t).decl, noon = tengahHari(t);
        const term = (-dsin(angle) - dsin(decl)*dsin(lat)) / (dcos(decl)*dcos(lat));
        return noon + (ccw ? -1 : 1) * acos(term)/15;
    };
    const waktuAshar = (faktor, t) => { const decl = posMatahari(jd + t).decl; return sudutWaktu(-acot(faktor + dtan(Math.abs(lat - decl))), t); };
    let t = { fajr:5, sunrise:6, dhuhr:12, asr:13, maghrib:18, isha:18 };
    for(let i = 0; i < 2; i++) { // dua iterasi agar posisi matahari memakai waktu hasil hitung
        const dp = {}; Object.keys(t).forEach(k => dp[k] = t[k]/24);
        t = { fajr: sudutWaktu(20, dp.fajr, true), sunrise: sudutWaktu(0.833, dp.sunrise, true), dhuhr: tengahHari(dp.dhuhr), asr: waktuAshar(1, dp.asr), maghrib: sudutWaktu(0.833, dp.maghrib), isha: sudutWaktu(18, dp.isha) };
    }
    const lokal = h => fixH(h + zona - lon/15);
    const ihtiyat = 2/60;
    const sec = h => Math.round(lokal(h)*3600);
    const subuh = sec(t.fajr + ihtiyat), terbit = sec(t.sunrise - ihtiyat);
    return { Imsak: hhmmDariDetik(subuh - 600), Fajr: hhmmDariDetik(subuh), Sunrise: hhmmDariDetik(terbit), Dhuhr: hhmmDariDetik(sec(t.dhuhr + ihtiyat)), Asr: hhmmDariDetik(sec(t.asr + ihtiyat)), Maghrib: hhmmDariDetik(sec(t.maghrib + ihtiyat)), Isha: hhmmDariDetik(sec(t.isha + ihtiyat)) };
}
function arahKiblat(lat, lon) {
    const r = Math.PI/180, kLat = 21.4225*r, kLon = 39.8262*r, p1 = lat*r, dL = kLon - lon*r;
    const b = Math.atan2(Math.sin(dL), Math.cos(p1)*Math.tan(kLat) - Math.sin(p1)*Math.cos(dL)) / r;
    return (b + 360) % 360;
}
function namaArah(b) { return ['Utara','Timur Laut','Timur','Tenggara','Selatan','Barat Daya','Barat','Barat Laut'][Math.round(b/45) % 8]; }

// ---- Audio adzan ----
function tampilTombolStopAdzan(tampil) { const b = document.getElementById('btn-stop-adzan'); if(b) b.style.display = tampil ? 'inline-flex' : 'none'; }
window.toggleAdzanOtomatis = (v) => { adzanEnabled = !!v; sholatPref.adzan = adzanEnabled; simpanPrefSholat(); }
window.setVolumeAdzan = (v) => { sholatPref.volume = Math.max(0, Math.min(1, parseFloat(v) || 0)); const a = document.getElementById('audio-adzan'); if(a) a.volume = sholatPref.volume; simpanPrefSholat(); }
window.hentikanAdzan = function() {
    const a = document.getElementById('audio-adzan'); if(a) { a.pause(); a.currentTime = 0; }
    try { if(window.speechSynthesis) speechSynthesis.cancel(); } catch(e) {}
    tampilTombolStopAdzan(false);
}
function bunyiPengumumanSholat(label, uji) {
    // Cadangan bila file adzan tidak bisa dimuat (offline / diblokir): lonceng lembut + pengumuman suara
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if(AC) {
            const ctx = new AC(), now = ctx.currentTime;
            [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
                const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f;
                g.gain.setValueAtTime(0.0001, now + i*0.45); g.gain.exponentialRampToValueAtTime(0.25*sholatPref.volume + 0.0001, now + i*0.45 + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, now + i*0.45 + 1.6);
                o.connect(g); g.connect(ctx.destination); o.start(now + i*0.45); o.stop(now + i*0.45 + 1.7);
            });
            setTimeout(() => ctx.close().catch(()=>{}), 4000);
        }
    } catch(e) {}
    try {
        if(window.speechSynthesis) {
            const u = new SpeechSynthesisUtterance(`${uji ? 'Tes suara. ' : ''}Telah masuk waktu ${label} untuk wilayah ${sholatLokasi.nama} dan sekitarnya. Mari tunaikan sholat.`);
            u.lang = 'id-ID'; u.rate = 0.85; u.pitch = 0.95; u.volume = sholatPref.volume;
            setTimeout(() => speechSynthesis.speak(u), 1800);
        }
    } catch(e) {}
}
function putarAdzan(label, uji) {
    const a = document.getElementById('audio-adzan');
    if(!a) return bunyiPengumumanSholat(label, uji);
    try { a.volume = sholatPref.volume; a.currentTime = 0; } catch(e) {}
    a.onended = () => tampilTombolStopAdzan(false);
    const p = a.play();
    if(p && p.then) p.then(() => { tampilTombolStopAdzan(true); if(uji) showToast("Memutar suara adzan (tes)...", "success"); })
        .catch(() => { bunyiPengumumanSholat(label, uji); if(uji) showToast("File adzan tidak dapat dimuat. Memutar pengumuman suara sebagai cadangan.", "info"); });
}
window.testSuaraAdzan = function() { putarAdzan('Dzuhur', true); }
function kirimNotifSholat(label) {
    if(!sholatPref.notif || !('Notification' in window) || Notification.permission !== 'granted') return;
    const opt = { body: `Waktu ${label} untuk wilayah ${sholatLokasi.nama}.`, icon: 'icon-192.png', tag: 'upzis-adzan' };
    try {
        if(navigator.serviceWorker && navigator.serviceWorker.ready) navigator.serviceWorker.ready.then(r => r.showNotification(`Waktu ${label}`, opt)).catch(() => { try { new Notification(`Waktu ${label}`, opt); } catch(e) {} });
        else new Notification(`Waktu ${label}`, opt);
    } catch(e) {}
}
window.toggleNotifSholat = async function(v) {
    if(!v) { sholatPref.notif = false; simpanPrefSholat(); return; }
    if(!('Notification' in window)) { showToast("Browser ini tidak mendukung notifikasi.", "error"); const c = document.getElementById('chk-notif-sholat'); if(c) c.checked = false; return; }
    let izin = Notification.permission; if(izin !== 'granted') izin = await Notification.requestPermission();
    sholatPref.notif = izin === 'granted'; simpanPrefSholat();
    const c = document.getElementById('chk-notif-sholat'); if(c) c.checked = sholatPref.notif;
    showToast(sholatPref.notif ? "Notifikasi waktu sholat diaktifkan." : "Izin notifikasi ditolak.", sholatPref.notif ? "success" : "error");
}
window.toggleAdzanPerWaktu = function(key, aktif) { if(!sholatPref.nonaktif) sholatPref.nonaktif = {}; if(aktif) delete sholatPref.nonaktif[key]; else sholatPref.nonaktif[key] = true; simpanPrefSholat(); }
// Browser memblokir autoplay audio tanpa interaksi pengguna. Buka "kunci" audio pada interaksi pertama
// agar saat waktu adzan tiba nanti, audio bisa diputar otomatis tanpa perlu klik lagi.
function unlockAdzanAudioOnce() {
    const a = document.getElementById('audio-adzan');
    if(a) { a.muted = true; const p = a.play(); if(p && p.then) p.then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; }); }
    try { if(window.speechSynthesis) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } } catch(e) {}
    document.removeEventListener('click', unlockAdzanAudioOnce);
}
document.addEventListener('click', unlockAdzanAudioOnce, { once: true });

// ---- Lokasi & data jadwal ----
async function ambilJadwalSholat(lat, lon, sumberLokasi, tz, namaLokasi) {
    sholatLokasi = { lat, lon, tz: tz || tzPerangkat(), nama: namaLokasi || sholatLokasi.nama, sumber: sumberLokasi || '' };
    const pz = partsDiZona(sholatLokasi.tz), kunciTgl = pz.kunci;
    const dd = `${String(pz.d).padStart(2,'0')}-${String(pz.mo).padStart(2,'0')}-${pz.y}`;
    const kunciCache = `${lat.toFixed(2)},${lon.toFixed(2)}|${kunciTgl}`;
    let timings = null, hijri = null, offline = false;
    try {
        const ctl = ('AbortController' in window) ? new AbortController() : null; const to = setTimeout(() => ctl && ctl.abort(), 9000);
        const res = await fetch(`https://api.aladhan.com/v1/timings/${dd}?latitude=${lat}&longitude=${lon}&method=20&timezonestring=${encodeURIComponent(sholatLokasi.tz)}`, ctl ? { signal: ctl.signal } : undefined);
        clearTimeout(to);
        const json = await res.json();
        if(json && json.data && json.data.timings) { timings = json.data.timings; hijri = json.data.date && json.data.date.hijri; try { localStorage.setItem(SHOLAT_CACHE_KEY, JSON.stringify({ kunci: kunciCache, timings, hijri })); } catch(e) {} }
    } catch(err) {}
    if(!timings) {
        try { const c = JSON.parse(localStorage.getItem(SHOLAT_CACHE_KEY) || 'null'); if(c && c.kunci === kunciCache) { timings = c.timings; hijri = c.hijri; offline = true; } } catch(e) {}
    }
    if(!timings) { timings = hitungJadwalLokal(lat, lon, sholatLokasi.tz, new Date()); offline = true; sholatLokasi.sumber += ' • Perhitungan offline (±2 menit)'; }
    else if(offline) sholatLokasi.sumber += ' • Data tersimpan';
    const norm = {}; Object.keys(timings).forEach(k => norm[k] = String(timings[k]).slice(0, 5));
    const sr = keDetik(norm.Sunrise); if(sr != null) norm.Dhuha = hhmmDariDetik(sr + 18*60);
    waktuSholatData = norm; waktuSholatTanggal = kunciTgl; sholatHijri = hijri;
    renderWaktuSholat(); renderInfoLokasiSholat();
}
function renderInfoLokasiSholat() {
    const info = document.getElementById('lokasi-sholat-info');
    if(info) info.innerHTML = `<i class="fa-solid fa-location-dot"></i> ${escHtml(sholatLokasi.nama)} <span style="opacity:.75;">(${sholatLokasi.lat.toFixed(3)}, ${sholatLokasi.lon.toFixed(3)})</span><br><span style="opacity:.7; font-size:10px;">${escHtml(sholatLokasi.sumber || '')}</span>`;
    const kb = document.getElementById('sholat-kiblat');
    if(kb) { const b = arahKiblat(sholatLokasi.lat, sholatLokasi.lon); kb.innerHTML = `<i class="fa-solid fa-kaaba"></i> Arah Kiblat: <strong>${b.toFixed(1)}°</strong> dari Utara (${namaArah(b)})`; }
    const sel = document.getElementById('sholat-lokasi-select'); if(sel) sel.value = sholatPref.lokasi;
}
async function namaDariKoordinat(lat, lon) {
    try {
        const ctl = ('AbortController' in window) ? new AbortController() : null; const to = setTimeout(() => ctl && ctl.abort(), 6000);
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=id&lat=${lat}&lon=${lon}`, ctl ? { signal: ctl.signal } : undefined);
        clearTimeout(to); const j = await r.json(); const a = (j && j.address) || {};
        const kota = a.city || a.town || a.county || a.municipality || a.village || a.suburb || '', prov = a.state || '';
        return [kota, prov].filter(Boolean).join(', ') || null;
    } catch(e) { return null; }
}
window.pilihLokasiSholat = function(v) { sholatPref.lokasi = v || 'gps'; simpanPrefSholat(); waktuSholatData = null; siapkanJadwalSholat(true); }
window.perbaruiLokasiSholat = function() { waktuSholatData = null; siapkanJadwalSholat(true); showToast("Memperbarui lokasi & jadwal sholat...", "info"); }
function siapkanJadwalSholat(paksa) {
    // Cache per hari agar tidak memanggil API berulang kali setiap kali tab dibuka
    if(!paksa && waktuSholatData && waktuSholatTanggal === partsDiZona(sholatLokasi.tz).kunci) return renderWaktuSholat();
    if(sholatSedangMuat && !paksa) return; sholatSedangMuat = true;
    const selesai = () => { sholatSedangMuat = false; };
    const info = document.getElementById('lokasi-sholat-info');
    const kota = KOTA_SHOLAT.find(k => k.id === sholatPref.lokasi);
    if(kota) { ambilJadwalSholat(kota.lat, kota.lon, 'Lokasi dipilih manual', kota.tz, kota.n).finally(selesai); return; }
    const fallback = async () => {
        try {
            let g = null; try { g = JSON.parse(localStorage.getItem(SHOLAT_GPS_KEY) || 'null'); } catch(e) {}
            if(g && g.lat != null) await ambilJadwalSholat(g.lat, g.lon, 'Lokasi GPS terakhir (GPS saat ini tidak tersedia)', tzPerangkat(), g.nama);
            else { const d = KOTA_SHOLAT[0]; await ambilJadwalSholat(d.lat, d.lon, 'GPS tidak tersedia, memakai lokasi default', d.tz, d.n); }
        } finally { selesai(); }
    };
    if(navigator.geolocation) {
        if(info) info.innerHTML = '<i class="fa-solid fa-satellite-dish"></i> Mencari lokasi GPS akurasi tinggi...';
        navigator.geolocation.getCurrentPosition(
            async pos => {
                const lat = pos.coords.latitude, lon = pos.coords.longitude;
                let nama = await namaDariKoordinat(lat, lon);
                if(!nama) { try { const g = JSON.parse(localStorage.getItem(SHOLAT_GPS_KEY) || 'null'); if(g && Math.abs(g.lat - lat) < 0.2 && Math.abs(g.lon - lon) < 0.2) nama = g.nama; } catch(e) {} }
                nama = nama || 'Lokasi GPS Anda';
                try { localStorage.setItem(SHOLAT_GPS_KEY, JSON.stringify({ lat, lon, nama })); } catch(e) {}
                try { await ambilJadwalSholat(lat, lon, `GPS Akurat (±${Math.round(pos.coords.accuracy)}m)`, tzPerangkat(), nama); } finally { selesai(); }
            },
            () => fallback(),
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
        );
    } else { fallback(); }
}

// ---- Tampilan ----
function renderPrefSholat() {
    const c = document.getElementById('sholat-pref-list'); if(!c) return;
    c.innerHTML = SHOLAT_WAJIB.map(([label, key]) => `<label class="sholat-chip"><input type="checkbox" ${sholatPref.nonaktif && sholatPref.nonaktif[key] ? '' : 'checked'} onchange="window.toggleAdzanPerWaktu('${key}', this.checked)"> ${label}</label>`).join('');
    const sel = document.getElementById('sholat-lokasi-select');
    if(sel && !sel.dataset.siap) { sel.innerHTML = '<option value="gps">📍 Lokasi GPS (otomatis)</option>' + KOTA_SHOLAT.map(k => `<option value="${k.id}">${k.n}</option>`).join(''); sel.dataset.siap = '1'; }
    if(sel) sel.value = sholatPref.lokasi;
    const chk = document.getElementById('chk-adzan-otomatis'); if(chk) chk.checked = adzanEnabled;
    const nt = document.getElementById('chk-notif-sholat'); if(nt) nt.checked = !!sholatPref.notif && ('Notification' in window) && Notification.permission === 'granted';
    const v = document.getElementById('range-vol-adzan'); if(v) v.value = sholatPref.volume;
}
function renderWaktuSholat() {
    const list = document.getElementById('waktu-sholat-list'); if(!list || !waktuSholatData) return;
    list.innerHTML = SHOLAT_SEMUA.map(([label, key, ikon]) => `<div class="sholat-item" data-sholat="${key}"><i class="fa-solid ${ikon}"></i><div class="sholat-nama">${label}</div><div class="sholat-jam">${escHtml((waktuSholatData[key] || '--:--').slice(0,5))}</div></div>`).join('');
    renderPrefSholat();
    const th = document.getElementById('tanggal-hijri');
    if(th) {
        if(sholatHijri && sholatHijri.day) { const bn = parseInt(sholatHijri.month && sholatHijri.month.number, 10); th.innerText = `${parseInt(sholatHijri.day, 10)} ${BULAN_HIJRI[bn-1] || (sholatHijri.month && sholatHijri.month.en) || ''} ${sholatHijri.year} H`; }
        else th.innerText = '';
    }
}
function cekPemicuAdzan() {
    if(!waktuSholatData) return;
    const z = partsDiZona(sholatLokasi.tz);
    if(waktuSholatTanggal !== z.kunci && !sholatSedangMuat) { siapkanJadwalSholat(true); return; } // pergantian hari
    if(!adzanEnabled) return;
    SHOLAT_WAJIB.forEach(([label, key]) => {
        const t = keDetik(waktuSholatData[key]); if(t == null) return;
        const triggerId = `${z.kunci}_${key}`;
        if(z.detik >= t && z.detik < t + 60 && adzanTerakhirDipicu !== triggerId) {
            adzanTerakhirDipicu = triggerId;
            kirimNotifSholat(label);
            if(!(sholatPref.nonaktif && sholatPref.nonaktif[key])) { putarAdzan(label, false); showToast(`Telah masuk waktu ${label}. Suara adzan diputar otomatis.`, "success"); }
            else showToast(`Telah masuk waktu ${label}.`, "info");
        }
    });
}
function tampilkanCountdownSholat() {
    const el = document.getElementById('sholat-berikutnya'); if(!el || !waktuSholatData) return;
    const z = partsDiZona(sholatLokasi.tz); const now = z.detik;
    const jadwal = SHOLAT_WAJIB.map(([label, key]) => ({ label, key, t: keDetik(waktuSholatData[key]) })).filter(x => x.t != null);
    if(!jadwal.length) return;
    let next = jadwal.find(x => x.t > now), prev = null, selisih;
    if(next) { const idx = jadwal.indexOf(next); prev = idx > 0 ? jadwal[idx-1] : { label:'Isya', key:'Isha', t: jadwal[jadwal.length-1].t - 86400 }; selisih = next.t - now; }
    else { next = { label: jadwal[0].label, key: jadwal[0].key, t: jadwal[0].t + 86400 }; prev = jadwal[jadwal.length-1]; selisih = next.t - now; }
    const hh = String(Math.floor(selisih/3600)).padStart(2,'0'), mm = String(Math.floor((selisih%3600)/60)).padStart(2,'0'), ss = String(selisih%60).padStart(2,'0');
    el.innerHTML = `Menuju waktu <strong>${next.label}</strong>: <span style="font-variant-numeric:tabular-nums;">${hh}:${mm}:${ss}</span>`;
    const bar = document.getElementById('sholat-progress');
    if(bar) { const total = next.t - prev.t, jalan = now - prev.t; bar.style.width = `${Math.max(0, Math.min(100, total > 0 ? (jalan/total)*100 : 0)).toFixed(1)}%`; }
    document.querySelectorAll('#waktu-sholat-list [data-sholat]').forEach(n => {
        const key = n.getAttribute('data-sholat'), t = keDetik(waktuSholatData[key]);
        n.classList.toggle('sholat-next', key === next.key);
        n.classList.toggle('sholat-lewat', t != null && t <= now && key !== next.key);
    });
}
function initJamDigitalDanSholat() {
    if(window._jamDigitalInterval) clearInterval(window._jamDigitalInterval);
    renderPrefSholat(); siapkanJadwalSholat();
    const tick = () => {
        const now = new Date(), z = partsDiZona(sholatLokasi.tz, now);
        const jamEl = document.getElementById('jam-digital'), tglEl = document.getElementById('tanggal-digital');
        if(jamEl) jamEl.innerText = `${String(z.h).padStart(2,'0')}:${String(z.mi).padStart(2,'0')}:${String(z.s).padStart(2,'0')}`;
        if(tglEl) { try { tglEl.innerText = now.toLocaleDateString('id-ID', { weekday:'long', day:'numeric', month:'long', year:'numeric', timeZone: sholatLokasi.tz }); } catch(e) { tglEl.innerText = now.toLocaleDateString('id-ID'); } }
        tampilkanCountdownSholat(); cekPemicuAdzan();
    };
    tick(); window._jamDigitalInterval = setInterval(tick, 1000);
}

// =====================================================================
// --- 18. MENU BARU: REKAP SETORAN RELAWAN (PER BULAN, STATUS LUNAS/BELUM) ---
// =====================================================================
function renderRekapRelawan() {
    const tb = document.getElementById('table-rekap-relawan'); if(!tb) return;
    let bulan = document.getElementById('rekap-relawan-bulan')?.value;
    if(!bulan) { bulan = bulanLokal(0); if(document.getElementById('rekap-relawan-bulan')) document.getElementById('rekap-relawan-bulan').value = bulan; }
    if(document.getElementById('rr-nama-lembaga')) document.getElementById('rr-nama-lembaga').innerText = profileSettings.lembaga || 'UPZIS';
    if(document.getElementById('rr-periode')) document.getElementById('rr-periode').innerText = `Bulan: ${formatBulanIndo(bulan)}`;
    const relawanList = (profileSettings.relawan || []).filter(r => typeof r !== 'string');
    if(relawanList.length === 0) { tb.innerHTML = '<tr><td colspan="5" style="text-align:center;">Belum ada relawan terdaftar. Tambahkan di menu Pengurus.</td></tr>'; return; }
    tb.innerHTML = relawanList.map(r => {
        const trxBulanIni = transactions.filter(t => t.type==='in' && t.code===r.kode && (t.date||'').slice(0,7)===bulan);
        const total = trxBulanIni.reduce((a,t)=>a+Number(t.amount||0), 0);
        const terakhir = trxBulanIni.length ? trxBulanIni.sort((a,b)=>b.date.localeCompare(a.date))[0].date : null;
        const lunas = total > 0;
        return `<tr><td>${escHtml(r.kode)}</td><td><strong>${escHtml(r.nama)}</strong></td><td style="color:${lunas?'#15803d':'#94a3b8'}; font-weight:bold;">${formatRp(total)}</td><td>${terakhir ? formatTanggalIndo(terakhir) : '-'}</td><td><span class="badge" style="background:${lunas?'#dcfce7':'#fee2e2'}; color:${lunas?'#166534':'#991b1b'};">${lunas?'Sudah Setor':'Belum Setor'}</span></td></tr>`;
    }).join('');
}
window.cetakRekapRelawanPDF = function() {
    renderRekapRelawan();
    cetakResmiA4({ el: document.getElementById('rekap-relawan-print-area'), judul: 'REKAP SETORAN RELAWAN', periode: document.getElementById('rr-periode')?.innerText || '', filename: `Rekap_Setoran_Relawan_${Date.now()}.pdf`, label: 'Rekap Setoran Relawan' });
}
window.renderRekapRelawan = renderRekapRelawan;

// =====================================================================
// --- 19. CETAK RESMI SERAGAM (A4 PORTRAIT + KOP SURAT, SAMA DENGAN LAPORAN PDF) ---
// =====================================================================
// Semua cetak (kecuali Kuitansi) memakai satu mesin yang sama: kertas A4 portrait, margin 10 mm,
// lebar isi 190 mm (identik dengan Laporan PDF = 210 mm dengan padding 10 mm), kop surat resmi
// (logo + judul + lembaga + masa khidmat + periode), serta footer "Dicetak pada" & blok tanda tangan.
function hariIniISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function kopResmiHTML(judul, periodeText) {
    return `<div class="kop-surat-resmi"><img src="${escHtml(profileSettings.logoBase64 || 'icon-192.png')}" class="kop-logo" style="width:82px; height:82px;"><div class="kop-text"><h2 class="kop-judul" style="font-size:19px;">${escHtml(judul)}</h2><h3 class="kop-lembaga">${escHtml(profileSettings.lembaga || 'UPZIS')}</h3><p class="kop-khidmat">Masa Khidmat: ${escHtml(profileSettings.periode || '-')}</p>${periodeText ? `<p class="kop-periode">${escHtml(periodeText)}</p>` : ''}</div></div>`;
}
function footerResmiHTML() {
    const now = new Date(), tgl = formatTanggalIndo(hariIniISO());
    const ang = profileSettings.anggota || [];
    const ketua = ang.find(a => (a.jabatan||'').toLowerCase().includes('ketua'));
    const bendahara = ang.find(a => (a.jabatan||'').toLowerCase().includes('bendahara'));
    const kota = asalRanting ? asalRanting.charAt(0).toUpperCase() + asalRanting.slice(1) : 'Karangdowo';
    return `<div class="cetak-footer" style="display:flex; justify-content:space-between; margin-top:14px; font-size:10.5px;"><span>Dicetak pada: ${tgl} ${now.toLocaleTimeString('id-ID')}</span><span>Halaman resmi - Sah tanpa tanda tangan basah jika dikirim elektronik</span></div>`
        + `<div class="cetak-ttd" style="display:flex; justify-content:space-around; margin-top:20px; text-align:center; font-size:13px;"><div>Mengetahui &amp; Mengesahkan,<br>Ketua UPZIS<br><br><br><span style="font-weight:bold; text-decoration:underline;">${escHtml(ketua ? ketua.nama : '...........................')}</span></div><div>${escHtml(kota)}, ${tgl}<br>Bendahara<br><br><br><span style="font-weight:bold; text-decoration:underline;">${escHtml(bendahara ? bendahara.nama : '...........................')}</span></div></div>`
        + `<div style="text-align:center; font-size:9.5px; color:#64748b; margin-top:14px; border-top:1px solid #e2e8f0; padding-top:6px;">Sistem Keuangan Terpadu ${escHtml(profileSettings.lembaga || 'UPZIS')} © ${now.getFullYear()} | Dibuat dan Dikelola oleh Muhamad Efendhi, S. Ak</div>`;
}
// opt: { el, judul, periode, filename, label, footer(default true), hapus:[selector] }
function cetakResmiA4(opt) {
    const src = opt && opt.el;
    if(!src) { showToast("Area cetak tidak ditemukan.", "error"); return Promise.resolve(); }
    return withExportMode(async () => {
        const dark = document.body.classList.contains('dark-mode');
        if(dark) document.body.classList.remove('dark-mode'); // cetak selalu terang (kertas putih)
        const holder = document.createElement('div');
        holder.style.cssText = 'position:fixed; left:-10000px; top:0; width:190mm; z-index:-1;';
        const wrap = document.createElement('div');
        wrap.className = 'cetak-a4';
        wrap.style.cssText = 'width:190mm; background:#fff; color:#000; font-family:"Times New Roman", Times, serif; box-sizing:border-box;';
        const clone = src.cloneNode(true);
        (opt.hapus || []).forEach(sel => clone.querySelectorAll(sel).forEach(n => n.remove()));
        clone.querySelectorAll('.kop-surat-resmi, .no-print').forEach(n => n.remove());
        // kanvas (grafik) tidak ikut tersalin oleh cloneNode -> ubah menjadi gambar statis
        const asli = src.querySelectorAll ? src.querySelectorAll('canvas') : [];
        clone.querySelectorAll('canvas').forEach((cv, i) => {
            try {
                const img = new Image(); img.src = asli[i].toDataURL('image/png');
                img.style.cssText = `display:block; margin:0 auto; width:${asli[i].clientWidth || 600}px; max-width:100%; height:auto;`;
                cv.replaceWith(img);
            } catch(e) {}
        });
        clone.removeAttribute('id'); clone.querySelectorAll('[id]').forEach(n => n.removeAttribute('id'));
        clone.style.width = '100%'; clone.style.overflow = 'visible';
        wrap.innerHTML = kopResmiHTML(opt.judul, opt.periode);
        wrap.appendChild(clone);
        if(opt.footer !== false) wrap.insertAdjacentHTML('beforeend', footerResmiHTML());
        holder.appendChild(wrap); document.body.appendChild(holder);
        try {
            await new Promise(r => setTimeout(r, 120)); // beri waktu gambar/ikon selesai dimuat
            const tinggi = wrap.scrollHeight || 1;
            let skala = 2; if(tinggi * skala > 15000) skala = Math.max(1, 15000 / tinggi); // batas kanvas browser
            if(tinggi > 24000) showToast("Data sangat panjang. Gunakan filter agar hasil PDF lebih optimal.", "info");
            await html2pdf().set({
                margin: [10, 10, 10, 10], filename: opt.filename,
                image: { type:'jpeg', quality:0.98 }, html2canvas: { scale: skala, useCORS: true, backgroundColor: '#ffffff' },
                jsPDF: { unit:'mm', format:'a4', orientation:'portrait' },
                pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.kop-surat-resmi', '.cetak-ttd', '.cetak-footer', 'h4', 'h5'] }
            }).from(wrap).save();
        } finally {
            holder.remove(); if(dark) document.body.classList.add('dark-mode');
        }
    }, opt.label);
}

// =====================================================================
// --- 20. LOG SISTEM LENGKAP (PENCATATAN OTOMATIS, FILTER, EKSPOR) ---
// =====================================================================
function tglLokalISO(iso) {
    const d = new Date(iso); if(isNaN(d)) return '';
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
function waktuLog(iso) {
    const d = new Date(iso); if(isNaN(d)) return '-';
    return d.toLocaleDateString('id-ID', { day:'2-digit', month:'short', year:'numeric' }) + ' ' + d.toLocaleTimeString('id-ID', { hour:'2-digit', minute:'2-digit', second:'2-digit' });
}
function badgeAksiLog(aksi) {
    const a = String(aksi || 'Info'); let bg = '#e2e8f0', fg = '#334155';
    if(/ERROR|HAPUS/i.test(a)) { bg = '#fee2e2'; fg = '#991b1b'; }
    else if(/TAMBAH|SIMPAN|PULIH/i.test(a)) { bg = '#dcfce7'; fg = '#166534'; }
    else if(/UBAH|EDIT/i.test(a)) { bg = '#fef3c7'; fg = '#92400e'; }
    else if(/LOGIN|LOGOUT/i.test(a)) { bg = '#dbeafe'; fg = '#1e40af'; }
    else if(/CETAK|UNDUH|EKSPOR|BACKUP/i.test(a)) { bg = '#ede9fe'; fg = '#5b21b6'; }
    else if(/TUTUP/i.test(a)) { bg = '#ffedd5'; fg = '#9a3412'; }
    return `<span class="badge" style="background:${bg}; color:${fg}; white-space:nowrap;">${escHtml(a)}</span>`;
}
function logTerfilter() {
    const q = (document.getElementById('log-search')?.value || '').toLowerCase().trim();
    const fa = document.getElementById('log-filter-aksi')?.value || '';
    const d1 = document.getElementById('log-tgl-awal')?.value || '', d2 = document.getElementById('log-tgl-akhir')?.value || '';
    return [...logsData].filter(l => {
        const tgl = tglLokalISO(l.time);
        const teks = `${l.user || ''} ${l.action || ''} ${l.detail || ''}`.toLowerCase();
        return (!q || teks.includes(q)) && (!fa || (l.action || 'Info') === fa) && (!d1 || tgl >= d1) && (!d2 || tgl <= d2);
    }).sort((a, b) => new Date(b.time) - new Date(a.time));
}
function renderLogs() {
    const tbody = document.getElementById('table-logs'); if(!tbody) return;
    const sel = document.getElementById('log-filter-aksi');
    if(sel) { // isi pilihan tindakan dari data nyata, pertahankan pilihan yang aktif
        const aksi = [...new Set(logsData.map(l => l.action || 'Info'))].sort(), cur = sel.value;
        sel.innerHTML = '<option value="">Semua Tindakan</option>' + aksi.map(a => `<option value="${escHtml(a)}">${escHtml(a)}</option>`).join('');
        sel.value = aksi.includes(cur) ? cur : '';
    }
    const rows = logTerfilter(), MAX = 300;
    tbody.innerHTML = rows.slice(0, MAX).map(l => `<tr><td style="white-space:nowrap;">${escHtml(waktuLog(l.time))}</td><td><span class="badge" style="background:#e2e8f0; color:#334155;">${escHtml(String(l.user || 'Sistem').toUpperCase())}</span></td><td>${badgeAksiLog(l.action)}</td><td><small>${escHtml(l.detail || '-')}</small></td></tr>`).join('')
        || '<tr><td colspan="4" style="text-align:center; padding:25px; color:var(--text-muted);">Belum ada catatan aktivitas yang sesuai.</td></tr>';
    const info = document.getElementById('log-ringkasan');
    if(info) info.innerText = `Menampilkan ${Math.min(rows.length, MAX)} dari ${rows.length} catatan terfilter (total tersimpan: ${logsData.length}). Catatan terbaru di atas.`;
}
window.renderLogs = renderLogs;
window.resetFilterLog = function() {
    ['log-search', 'log-filter-aksi', 'log-tgl-awal', 'log-tgl-akhir'].forEach(id => { const el = document.getElementById(id); if(el) el.value = ''; });
    renderLogs();
};
window.exportLogExcel = function() {
    if(typeof XLSX === 'undefined') return showToast("Pustaka Excel gagal dimuat. Periksa koneksi internet.", "error");
    const rows = logTerfilter(); if(!rows.length) return showToast("Tidak ada log untuk diekspor.", "error");
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(l => ({ "Waktu": waktuLog(l.time), "Pengguna": l.user || 'Sistem', "Tindakan": l.action || 'Info', "Detail": l.detail || '' }))), "Log_Sistem");
    XLSX.writeFile(wb, `Log_Sistem_${Date.now()}.xlsx`);
    showToast("Log berhasil diekspor ke Excel.", "success"); catatLog('EKSPOR_LOG', `Ekspor ${rows.length} catatan log ke Excel.`);
};
window.cetakLogPDF = function() {
    let rows = logTerfilter(); if(!rows.length) return showToast("Tidak ada log untuk dicetak.", "error");
    if(rows.length > 1000) { rows = rows.slice(0, 1000); showToast("Dicetak 1.000 catatan terbaru (gunakan filter tanggal untuk rentang lain).", "info"); }
    const box = document.createElement('div');
    box.innerHTML = `<table><thead><tr><th style="width:21%;">Waktu</th><th style="width:15%;">Pengguna</th><th style="width:20%;">Tindakan</th><th>Detail</th></tr></thead><tbody>${rows.map(l => `<tr><td>${escHtml(waktuLog(l.time))}</td><td>${escHtml(String(l.user || 'Sistem').toUpperCase())}</td><td>${escHtml(l.action || 'Info')}</td><td>${escHtml(l.detail || '-')}</td></tr>`).join('')}</tbody></table>`;
    cetakResmiA4({ el: box, judul: 'LOG AKTIVITAS SISTEM', periode: `Total ${rows.length} catatan`, filename: `Log_Sistem_${Date.now()}.pdf`, label: 'Log Sistem' });
};

// =====================================================================
// --- 8. STARTUP & SINKRONISASI LOGIN ---
// =====================================================================
let _unsubCloud = [];
async function loadAllCloudData() {
    _unsubCloud.forEach(u => { try { u(); } catch(e) {} }); _unsubCloud = [];
    updateConnectionStatus(); checkYearEndWarning(); initJamDigitalDanSholat();
    _unsubCloud.push(window.fs.onSnapshot(getFirestoreDoc("settings", "profile"), (snap) => { if(snap.exists()) { profileSettings = {...profileSettings, ...snap.data()}; if(document.getElementById('tg-token')) document.getElementById('tg-token').value = profileSettings.teleBotToken||''; if(document.getElementById('p-lembaga')) document.getElementById('p-lembaga').value = profileSettings.lembaga; if(document.getElementById('p-periode')) document.getElementById('p-periode').value = profileSettings.periode; renderAnggota(); applyBranding(); applyUserBadge(); renderListRelawan(); }}));
    _unsubCloud.push(window.fs.onSnapshot(window.fs.query(getCol("transactions"), window.fs.orderBy("date", "asc")), (snap) => { transactions=[]; snap.forEach(d => transactions.push({idFirebase:d.id, ...d.data()})); refreshUI(); const p1=document.getElementById('v-laporan'), p2=document.getElementById('v-poster'), p3=document.getElementById('v-analitik'), p4=document.getElementById('v-statistik'); if(p1&&!p1.classList.contains('hidden'))window.buildReport(); if(p2&&!p2.classList.contains('hidden'))window.buildPoster(); if(p3&&!p3.classList.contains('hidden'))renderCharts(); if(p4&&!p4.classList.contains('hidden'))renderStatistikTahunan(); if(document.getElementById('v-leaderboard')&&!document.getElementById('v-leaderboard').classList.contains('hidden')) renderLeaderboard(); if(!document.getElementById('v-rekap-relawan').classList.contains('hidden')) renderRekapRelawan(); }));
    _unsubCloud.push(window.fs.onSnapshot(getCol("inventaris"), (snap) => { dbInventaris=[]; snap.forEach(d => dbInventaris.push({id:d.id, ...d.data()})); renderInventaris(); }));
    _unsubCloud.push(window.fs.onSnapshot(getCol("agenda"), (snap) => { dbAgenda=[]; snap.forEach(d => dbAgenda.push({id:d.id, ...d.data()})); renderAgenda(); renderNotifBadge(); }));
    _unsubCloud.push(window.fs.onSnapshot(getCol("todos"), (snap) => { dbTodos=[]; snap.forEach(d => dbTodos.push({id:d.id, ...d.data()})); renderTodos(); renderNotifBadge(); }));
    _unsubCloud.push(window.fs.onSnapshot(getCol("mustahik"), (snap) => { dbMustahik=[]; snap.forEach(d => dbMustahik.push({idFirebase:d.id, ...d.data()})); renderTabelMustahik(); }));
    _unsubCloud.push(window.fs.onSnapshot(getCol("donatur"), (snap) => { dbDonatur=[]; snap.forEach(d => dbDonatur.push({idFirebase:d.id, ...d.data()})); renderDonatur(); }));
    _unsubCloud.push(window.fs.onSnapshot(window.fs.query(getCol("logs"), window.fs.orderBy("time", "asc")), (snap) => { logsData=[]; snap.forEach(d => logsData.push(d.data())); renderLogs(); }));
}

window.togglePasswordVisibility = () => { const p=document.getElementById('l-pass'), i=document.getElementById('eye-icon'); if(p.type==='password'){p.type='text'; i.className='fa-solid fa-eye-slash';}else{p.type='password'; i.className='fa-solid fa-eye';} };
window.toggleModeAuth = (e) => { e.preventDefault(); isRegisterMode = !isRegisterMode; document.getElementById('group-ranting').style.display = isRegisterMode ? 'block' : 'none'; document.getElementById('l-ranting').required = isRegisterMode; document.getElementById('btn-auth-submit').innerHTML = isRegisterMode ? '<i class="fa-solid fa-user-plus"></i> Daftar Baru' : '<i class="fa-solid fa-right-to-bracket"></i> Akses Sistem Terpadu'; document.getElementById('link-toggle-auth').innerText = isRegisterMode ? 'Sudah punya akun? Masuk' : 'Belum punya akun Ranting? Daftar di sini'; };
window.recoverPasswordEmail = async () => { let em = document.getElementById('l-user').value; if(!em) em = prompt("Masukkan Email Anda:"); if(!em) return; try{ await window.authServices.sendPasswordResetEmail(window.auth, em); showToast("Link pemulihan dikirim!", "success"); }catch(e){ showToast("Gagal kirim pemulihan", "error"); } };
window.logout = async () => {
    try { await Promise.race([catatLog('LOGOUT', 'Keluar dari sistem.'), new Promise(r => setTimeout(r, 1500))]); sessionStorage.removeItem('upzisLoginLogged'); localStorage.removeItem('upzisTab'); } catch(e) {}
    _unsubCloud.forEach(u => { try { u(); } catch(e) {} }); _unsubCloud = [];
    try { await window.authServices.signOut(window.auth); } finally { location.reload(); }
}

document.addEventListener("DOMContentLoaded", () => {
    try { if(localStorage.getItem('upzisThemeMode') === 'dark') applyThemeMode(true); const l = localStorage.getItem('upzisLogo'); if(l) document.querySelectorAll('.logo-lembaga, .kop-logo').forEach(i => i.src = l); } catch(e) {}
    window.updateCategories();

    async function prosesLogin() {
        const email = document.getElementById('l-user').value.trim();
        const pass = document.getElementById('l-pass').value;
        const rantingName = document.getElementById('l-ranting') ? document.getElementById('l-ranting').value.trim() : "";
        const remember = document.getElementById('remember-me') ? document.getElementById('remember-me').checked : false;
        const btnSubmit = document.getElementById('btn-auth-submit');

        if(!email || !pass) return showToast("Harap isi Email dan Sandi!", "error");
        if(btnSubmit) btnSubmit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Memproses...';
        
        try {
            const persistenceType = remember ? window.authServices.browserLocalPersistence : window.authServices.browserSessionPersistence;
            await window.authServices.setPersistence(window.auth, persistenceType);

            if (isRegisterMode) {
                const userCredential = await window.authServices.createUserWithEmailAndPassword(window.auth, email, pass);
                await window.fs.setDoc(window.fs.doc(window.db, "users", userCredential.user.uid), { email: email, ranting: rantingName, role: 'bendahara' });
                showToast("Pendaftaran Berhasil!", "success");
            } else {
                await window.authServices.signInWithEmailAndPassword(window.auth, email, pass);
            }
        } catch (error) {
            showToast("Sandi Salah / Periksa Koneksi", "error");
        } finally {
            if(btnSubmit) btnSubmit.innerHTML = isRegisterMode ? '<i class="fa-solid fa-user-plus"></i> Daftar Baru' : '<i class="fa-solid fa-right-to-bracket"></i> Akses Sistem Terpadu';
        }
    }

    const formLogin = document.getElementById('form-login');
    if(formLogin) { formLogin.addEventListener('submit', async e => { e.preventDefault(); await prosesLogin(); }); }

    window.authServices.onAuthStateChanged(window.auth, async user => {
        if(user) {
            const kunci = 'upzisUser_' + user.uid;
            const pakai = u => { asalRanting = u.ranting || ""; currentUserRole = u.role || "bendahara"; };
            const ambil = window.fs.getDoc(window.fs.doc(window.db, "users", user.uid)).then(d => { if(!d.exists()) return false; const u = d.data(), lama = localStorage.getItem(kunci), baru = JSON.stringify({ ranting: u.ranting, role: u.role }); localStorage.setItem(kunci, baru); pakai(u); return !!lama && lama !== baru; }).catch(() => false);
            let cache = null; try { cache = JSON.parse(localStorage.getItem(kunci)); } catch(e) {}
            if(cache) { pakai(cache); ambil.then(berubah => { if(berubah) location.reload(); }); } else await ambil;
            document.getElementById('auth-screen').classList.add('hidden'); 
            document.getElementById('app-screen').classList.remove('hidden');
            applyUserBadge(user.email); loadAllCloudData(); applyRBAC();
            const tab = localStorage.getItem('upzisTab');
            if(tab && document.getElementById(tab) && (tab !== 'v-tutup-buku' || currentUserRole === 'bendahara')) window.goToTab(tab);
            try { if(!sessionStorage.getItem('upzisLoginLogged')) { sessionStorage.setItem('upzisLoginLogged', '1'); catatLog('LOGIN', `Masuk ke sistem (${user.email}).`); } } catch(e) {}
        }
    });
});
