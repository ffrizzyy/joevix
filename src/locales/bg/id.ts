import type { BgMessageKey } from './en';

/** Bahasa Indonesia for the subset of UI messages the service worker returns. */
export const bgId: Record<BgMessageKey, string> = {
  cannotEditNow: 'Halaman ini tidak dapat diedit saat ini.',
  cannotSavePage: 'Halaman ini tidak dapat disimpan.',
  enableFirst: 'Aktifkan Joevix untuk situs ini terlebih dahulu.',
  errorGeneric: 'Terjadi kesalahan. Tidak ada yang diubah.',
  importInvalidBackup: 'Berkas ini bukan cadangan Joevix yang valid. Tidak ada yang diubah.',
  importInvalidJson: 'Berkas ini bukan JSON yang valid.',
  importNewerVersion:
    'Cadangan ini dibuat oleh versi Joevix yang lebih baru. Perbarui Joevix terlebih dahulu.',
  importTooLarge: 'Berkas ini lebih besar dari 256 KB.',
  importTooManySites: 'Cadangan dapat memuat paling banyak 500 situs.',
  loadSettingsFailed: 'Pengaturan tidak dapat dimuat.',
  malformedCommand: 'Perintah tidak valid.',
  needsAccess: 'Joevix memerlukan akses ke situs ini untuk mengubah tampilannya.',
  noAdapter: 'Halaman ini tidak memiliki adaptor tata letak.',
  notAPage: 'Bukan halaman.',
  openPageFirst: 'Buka halaman terlebih dahulu.',
  pageCannotBeThemed: 'Halaman ini tidak dapat diubah tampilannya.',
  pageChanged: 'Halaman berubah. Buka kembali Joevix di halaman yang ingin diubah.',
  storageFull:
    'Penyimpanan browser Anda penuh. Ekspor cadangan, lalu hapus tema yang tidak lagi digunakan.',
  themeNoLongerExists: 'Tema itu tidak ada lagi.',
  unknownCommand: 'Perintah tidak dikenal.',
};
