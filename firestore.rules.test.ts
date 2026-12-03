/**
 * Security Rules Verification Spec — Pukllay Sport
 * Verifica las 12 pruebas de ataque ("Dirty Dozen") descritas en security_spec.md.
 */

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: '1. Self-Admin Escalation on /users/{uid}',
    collection: 'users',
    operation: 'create',
    payload: {
      uid: 'user_attacker',
      nombre: 'Atacante',
      email: 'attacker@example.com',
      telefono: '999888777',
      ciudad: 'Ayacucho',
      rol: 'admin',
      estado: 'activo',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Role Tampering on /users/{uid} update',
    collection: 'users',
    operation: 'update',
    payload: { rol: 'dueno' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '3. PII Snooping on another user document',
    collection: 'users',
    operation: 'get',
    targetId: 'other_user_uid',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. Unverified Email User Write',
    collection: 'canchas',
    operation: 'create',
    auth: { uid: 'u1', token: { email_verified: false } },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '5. Owner Spoofing on Cancha',
    collection: 'canchas',
    operation: 'create',
    payload: { duenoUid: 'victim_owner_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '6. Ghost Field Injection on Cancha',
    collection: 'canchas',
    operation: 'create',
    payload: { isFeatured: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '7. Orphan Schedule without existing parent Cancha',
    collection: 'horarios',
    operation: 'create',
    payload: { canchaId: 'non_existent_cancha' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '8. Schedule Hijack on another owner field',
    collection: 'horarios',
    operation: 'create',
    payload: { canchaId: 'other_owner_cancha', duenoUid: 'attacker_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '9. Reservation Without Atomic SlotLock',
    collection: 'reservas',
    operation: 'create',
    withoutBatchSlotLock: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '10. Double Booking Active SlotLock',
    collection: 'slotLocks',
    operation: 'update',
    existing: { activo: true },
    payload: { activo: true, clienteUid: 'attacker_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '11. Terminal State Bypass on Cancelled Reservation',
    collection: 'reservas',
    operation: 'update',
    existing: { estado: 'cancelada' },
    payload: { estado: 'confirmada' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Timestamp Forgery & Oversized ID Poisoning',
    collection: 'reservas',
    operation: 'create',
    docIdLength: 200,
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
