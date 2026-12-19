# Security

- Passwords are Argon2/bcrypt hashes; plaintext passwords are never stored.
- Session cookies are HttpOnly, SameSite=Lax and Secure in production.
- CORS is allowlisted through `FRONTEND_ORIGIN`.
- Helmet and a 100 KB JSON body limit are enabled.
- Device credentials are generated once and stored as bcrypt hashes; the
  backend checks credentials on telemetry, state, and availability messages.
- All resource queries include user ownership checks.
- Commands expire after 30 seconds and require acknowledgment.
- The development broker is anonymous and unencrypted. Do not expose it beyond
  localhost; production requires TLS, broker-level per-device authentication,
  and topic ACLs. Payload credential checks do not replace broker ACLs.
- MQTT credentials and TLS secrets belong in environment variables or a secret manager.
- Browser and Socket.IO clients never receive MQTT credentials.
