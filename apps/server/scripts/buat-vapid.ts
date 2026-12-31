import { generateVapidKeys } from '../src/lib/server/push/web-push';

// Membuat pasangan kunci VAPID baru. Simpan private key hanya di .env server;
// mengganti kunci membatalkan semua subscription push yang sudah terdaftar.
const keys = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log('VAPID_SUBJECT=mailto:admin@contoh.id');
