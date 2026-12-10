# Fase 2 — Profil agen dan listing

Profil agen disimpan terpisah di localStorage dengan kunci versi `sm_agent_profiles_v1`. Setiap profil memiliki `id` stabil, `name`, `whatsapp`, dan `active`. Deaktivasi tidak menghapus profil. Tidak ada perubahan skema SQLite, migrasi destruktif, atau dependensi baru.

Kontrak fase berikutnya: listing menyimpan `agentProfileId` opsional. Gunakan `SMAgentProfiles.getById(id)` untuk membaca profil lengkap, termasuk yang nonaktif; hasil `null` berarti profil tidak ditemukan. Bedakan profil nonaktif, ID yang tidak ditemukan, dan listing tanpa ID. Jangan menebak profil dari akun, grup Facebook, atau data Excel. Nomor WhatsApp adalah data kontak lokal, bukan kredensial atau integrasi WhatsApp.

Editor meminta pilihan eksplisit untuk listing manual baru. Listing lama tanpa agen tetap bisa disimpan tanpa agen. Saat relasi diganti, tujuan harus aktif. Relasi yang sudah tersimpan dapat dipertahankan meskipun profil nonaktif atau tidak ditemukan. Akun posting tetap independen. Format Excel dan data posting tidak berubah.

Cadangan JSON v1 mempertahankan ID referensi pada listing, tetapi tidak mengekspor koleksi profil atau nomor WhatsApp. Restore tidak menimpa profil lokal. Pada instalasi lain, ID tanpa profil lokal tetap tersimpan dan editor menandainya sebagai profil tidak ditemukan. Cadangan profil lintas instalasi belum didukung.

QA Electron masih diperlukan: buka dialog dari editor, uji keyboard dan ukuran jendela, buat profil, pilih secara eksplisit, simpan, buka ulang setelah restart, lalu nonaktifkan profil dan periksa atribusi. Jangan gunakan akun atau data produksi.
