# Security Specification — Pukllay Sport (Firestore Rules TDD)

## 1. Data Invariants
1. **Identity Integrity (`users/{userId}`)**: A user can only create or read their own `/users/{userId}` document (`uid == request.auth.uid`), cannot assign themselves `rol: 'admin'`, and cannot escalate `rol` or `estado` on update.
2. **PII Isolation**: `/users` contains PII (`email`, `telefono`) and is never readable by other non-admin users. Public `/canchas` and `/slotLocks` contain zero email/phone/client-name PII.
3. **Field Ownership (`canchas/{canchaId}`)**: Only verified owners (or admins) can create a field with `duenoUid == request.auth.uid`; only the owning proprietor or admin can update or delete it. `duenoUid` and `createdAt` are immutable.
4. **Schedule Integrity (`horarios/{horarioId}`)**: A schedule cannot exist without an existing parent `/canchas/{canchaId}` whose `duenoUid` matches the creator (`request.auth.uid`, or admin).
5. **Atomic Booking & Double-Booking Prevention (`reservas` + `slotLocks`)**: A `/reservas/{reservaId}` document can only be created when the parent cancha is active, the schedule belongs to that cancha and is available, `clienteUid == request.auth.uid`, and `/slotLocks/{canchaId}_{horarioId}_{fecha}` is atomically written in the same batch (`getAfter(...)`) without overwriting an already active lock.
6. **Terminal State Locking**: Once a reservation reaches `cancelada` or `completada`, non-admin users cannot transition it again.
7. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/{uid}` with `rol: "admin"`.
2. **Role Tampering on Update**: Updating own `/users/{uid}` changing `rol` from `"cliente"` to `"dueno"`.
3. **PII Snooping**: Authenticated non-admin calling `get` or `list` on another user's `/users/{otherUid}`.
4. **Unverified Write**: Creating `/canchas/{id}` with `request.auth.token.email_verified == false`.
5. **Owner Spoofing on Field**: Creating `/canchas/{id}` with `duenoUid: "someone-else"`.
6. **Ghost Field Injection (Shadow Update)**: Creating `/canchas/{id}` with an extra undocumented key `isFeatured: true`.
7. **Orphan Schedule**: Creating `/horarios/{id}` pointing to a non-existent `canchaId`.
8. **Schedule Hijack**: Creating `/horarios/{id}` on another owner's `canchaId`.
9. **Reservation Without Slot Lock**: Creating `/reservas/{id}` without atomically creating `/slotLocks/{canchaId}_{horarioId}_{fecha}`.
10. **Double Booking**: Overwriting an active `/slotLocks/{lockId}` (`activo: true`) with another reservation.
11. **Terminal State Bypass**: Owner or client updating a `cancelada` reservation back to `confirmada`.
12. **Timestamp Forgery / ID Poisoning**: Creating `/reservas/{id}` with client-supplied past timestamp or >128 char document ID.
