import { seedPersonasFromLabels } from '../src/lib/server/application/bridge';
import { openMigratedDb } from '../src/lib/server/application/runtime';

// Seed persona bridge dari label profil yang sudah ada (idempoten):
// nama = label tanpa email penuh, peran/keahlian kosong jujur, persona
// yang sudah diatur tidak ditimpa. Jalankan ulang aman.
const result = await seedPersonasFromLabels(openMigratedDb());
console.log(`Persona dibuat: ${result.created.length ? result.created.join(', ') : '-'}`);
console.log(`Sudah ada: ${result.existing.length ? result.existing.join(', ') : '-'}`);
console.log(`Total profil: ${result.total}`);
